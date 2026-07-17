"""Qdrant adapter for the `players` collection — CONTRACTS.md §2.

Exposes exactly the contract functions:

    search_players(nation, pos_group, query_vector_name, vector, limit) -> list[Player]
    get_player(player_id) -> Player
    find_replacements(player_id, limit=3) -> list[Player]   # Qdrant Recommend API on 'style'
    list_players(nation) -> list[Player]

Player == the payload dict (full player object, CONTRACTS.md §1).

Modes (env `QDRANT_MODE`):
  * local (default): embedded Qdrant at `backend/qdrant_local/` — zero keys, zero network.
  * cloud: `QDRANT_URL` + `QDRANT_API_KEY`.

Everything degrades gracefully: if the collection does not exist yet (data agent's
ingest hasn't run), or the embedded storage is locked by a concurrent ingest, list
functions return [] and lookups return None instead of raising.
"""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Optional

from app import config, telemetry

logger = logging.getLogger("the26.vectorstore")

Player = dict[str, Any]

_client = None
_client_lock = threading.Lock()


def _get_client():
    """Lazily create (and cache) the Qdrant client.

    Failures are NOT cached, so a locked/absent local store can recover once the
    data agent's ingest completes.
    """
    global _client
    if _client is not None:
        return _client
    with _client_lock:
        if _client is not None:
            return _client
        from qdrant_client import QdrantClient

        if config.QDRANT_MODE == "cloud":
            if not config.QDRANT_URL:
                raise RuntimeError(
                    "QDRANT_MODE=cloud but QDRANT_URL is unset. "
                    "Set QDRANT_URL/QDRANT_API_KEY or use QDRANT_MODE=local."
                )
            _client = QdrantClient(
                url=config.QDRANT_URL, api_key=config.QDRANT_API_KEY or None
            )
        else:
            config.QDRANT_LOCAL_PATH.mkdir(parents=True, exist_ok=True)
            _client = QdrantClient(path=str(config.QDRANT_LOCAL_PATH))
        return _client


def _collection_ready(client) -> bool:
    try:
        return client.collection_exists(config.QDRANT_COLLECTION)
    except Exception:  # pragma: no cover - very old client versions
        try:
            client.get_collection(config.QDRANT_COLLECTION)
            return True
        except Exception:
            return False


def _payloads(points) -> list[Player]:
    out: list[Player] = []
    for p in points:
        payload = getattr(p, "payload", None)
        if payload:
            out.append(payload)
    return out


def _nation_filter(nation: str, pos_group: Optional[str] = None,
                   exclude_player_id: Optional[str] = None):
    from qdrant_client import models

    must = [models.FieldCondition(key="nation", match=models.MatchValue(value=nation))]
    if pos_group:
        must.append(
            models.FieldCondition(key="pos_group", match=models.MatchValue(value=pos_group))
        )
    must_not = []
    if exclude_player_id:
        must_not.append(
            models.FieldCondition(
                key="player_id", match=models.MatchValue(value=exclude_player_id)
            )
        )
    return models.Filter(must=must, must_not=must_not or None)


def _flex_filter(
    nation: Optional[str] = None,
    pos_group: Optional[str] = None,
    min_age: Optional[int] = None,
    max_age: Optional[int] = None,
    exclude_player_id: Optional[str] = None,
):
    """Filter builder where EVERY condition is optional (scout/explorer needs)."""
    from qdrant_client import models

    must = []
    if nation:
        must.append(models.FieldCondition(key="nation", match=models.MatchValue(value=nation)))
    if pos_group:
        must.append(models.FieldCondition(key="pos_group", match=models.MatchValue(value=pos_group)))
    if min_age is not None or max_age is not None:
        must.append(
            models.FieldCondition(key="age", range=models.Range(gte=min_age, lte=max_age))
        )
    must_not = []
    if exclude_player_id:
        must_not.append(
            models.FieldCondition(key="player_id", match=models.MatchValue(value=exclude_player_id))
        )
    if not must and not must_not:
        return None
    return models.Filter(must=must or None, must_not=must_not or None)


# ---------------------------------------------------------------------------
# Contract API
# ---------------------------------------------------------------------------

def search_players(
    nation: str,
    pos_group: Optional[str],
    query_vector_name: str,
    vector: list[float],
    limit: int,
) -> list[Player]:
    """Vector search over a named vector ('style'|'form'|'durability') with filters."""
    try:
        client = _get_client()
        if not _collection_ready(client):
            return []
        started = time.perf_counter()
        res = client.query_points(
            collection_name=config.QDRANT_COLLECTION,
            query=vector,
            using=query_vector_name,
            query_filter=_nation_filter(nation, pos_group),
            limit=limit,
            with_payload=True,
        )
        telemetry.record_qdrant_search((time.perf_counter() - started) * 1000.0)
        return _payloads(res.points)
    except Exception as exc:
        logger.warning("search_players failed (degrading to []): %s", exc)
        return []


def scout_search(
    vector: list[float],
    nation: Optional[str] = None,
    pos_group: Optional[str] = None,
    min_age: Optional[int] = None,
    max_age: Optional[int] = None,
    limit: int = 6,
) -> list[Player]:
    """Free-form scout query on the 'style' named vector.

    Unlike `search_players`, every payload filter (nation / pos_group / age
    range) is optional — the scout endpoint searches the whole World Cup pool
    unless the parsed intent narrows it.
    """
    try:
        client = _get_client()
        if not _collection_ready(client):
            return []
        started = time.perf_counter()
        res = client.query_points(
            collection_name=config.QDRANT_COLLECTION,
            query=vector,
            using="style",
            query_filter=_flex_filter(nation, pos_group, min_age, max_age),
            limit=limit,
            with_payload=True,
        )
        telemetry.record_qdrant_search((time.perf_counter() - started) * 1000.0)
        return _payloads(res.points)
    except Exception as exc:
        logger.warning("scout_search failed (degrading to []): %s", exc)
        return []


def get_player(player_id: str) -> Optional[Player]:
    """Fetch a single player's full payload by its `player_id` payload field."""
    point = _get_point(player_id)
    return point.payload if point is not None else None


def find_replacements(player_id: str, limit: int = 3, same_nation: bool = True) -> list[Player]:
    """Closest stylistic replacements via the Qdrant Recommend API on the
    'style' named vector. Excludes the player themself; prefers the same
    nation + pos_group (falls back to nation-only if the position filter
    yields fewer than `limit` candidates).

    `same_nation=True` (default, committee behavior) restricts to the player's
    nation. `same_nation=False` (explorer "similar players") searches the whole
    collection, still preferring the same pos_group first.
    """
    try:
        client = _get_client()
        if not _collection_ready(client):
            return []
        point = _get_point(player_id)
        if point is None:
            return []
        payload = point.payload or {}
        nation = payload.get("nation", "")
        pos_group = payload.get("pos_group")

        from qdrant_client import models

        def _recommend(flt) -> list[Player]:
            # Qdrant Recommend API (query_points + RecommendQuery — the
            # `client.recommend` shorthand was removed in qdrant-client 1.18).
            started = time.perf_counter()
            res = client.query_points(
                collection_name=config.QDRANT_COLLECTION,
                query=models.RecommendQuery(
                    recommend=models.RecommendInput(positive=[point.id])
                ),
                using="style",
                query_filter=flt,
                limit=limit,
                with_payload=True,
            )
            telemetry.record_qdrant_recommend((time.perf_counter() - started) * 1000.0)
            return _payloads(res.points)

        nation_scope = nation if same_nation else None
        results = _recommend(
            _flex_filter(nation_scope, pos_group, exclude_player_id=player_id)
        )
        if len(results) < limit:
            # Relax: same scope, any position group (still never the same player).
            extra = _recommend(_flex_filter(nation_scope, None, exclude_player_id=player_id))
            seen = {r.get("player_id") for r in results}
            for r in extra:
                if r.get("player_id") not in seen:
                    results.append(r)
                    seen.add(r.get("player_id"))
                if len(results) >= limit:
                    break
        return results[:limit]
    except Exception as exc:
        logger.warning("find_replacements(%s) failed (degrading to []): %s", player_id, exc)
        return []


def list_players(nation: str) -> list[Player]:
    """All players in a nation's pool (payloads only), ordered GK/DEF/MID/FWD then id."""
    try:
        client = _get_client()
        if not _collection_ready(client):
            return []
        players: list[Player] = []
        offset = None
        while True:
            points, offset = client.scroll(
                collection_name=config.QDRANT_COLLECTION,
                scroll_filter=_nation_filter(nation),
                limit=256,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            players.extend(_payloads(points))
            if offset is None:
                break
        order = {"GK": 0, "DEF": 1, "MID": 2, "FWD": 3}
        players.sort(
            key=lambda p: (order.get(p.get("pos_group", ""), 9), p.get("player_id", ""))
        )
        return players
    except Exception as exc:
        logger.warning("list_players(%s) failed (degrading to []): %s", nation, exc)
        return []


def list_all_players() -> list[Player]:
    """Every player payload in the collection (explorer facets / pool cache).

    One full scroll — callers are expected to cache the result (the explorer
    service keeps a 60s TTL cache so this doesn't hammer Qdrant Cloud).
    """
    try:
        client = _get_client()
        if not _collection_ready(client):
            return []
        players: list[Player] = []
        offset = None
        while True:
            points, offset = client.scroll(
                collection_name=config.QDRANT_COLLECTION,
                limit=256,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            players.extend(_payloads(points))
            if offset is None:
                break
        players.sort(key=lambda p: p.get("player_id", ""))
        return players
    except Exception as exc:
        logger.warning("list_all_players failed (degrading to []): %s", exc)
        return []


# ---------------------------------------------------------------------------
# Internals
# ---------------------------------------------------------------------------

def _get_point(player_id: str):
    """Locate the Qdrant point whose payload `player_id` matches (point ids are
    numeric/UUID in Qdrant so we look up via a payload filter)."""
    try:
        client = _get_client()
        if not _collection_ready(client):
            return None
        from qdrant_client import models

        points, _ = client.scroll(
            collection_name=config.QDRANT_COLLECTION,
            scroll_filter=models.Filter(
                must=[
                    models.FieldCondition(
                        key="player_id", match=models.MatchValue(value=player_id)
                    )
                ]
            ),
            limit=1,
            with_payload=True,
            with_vectors=False,
        )
        return points[0] if points else None
    except Exception as exc:
        logger.warning("_get_point(%s) failed: %s", player_id, exc)
        return None


class VectorStore:
    """Object wrapper satisfying the CommitteeEngine's VectorStoreProtocol
    (thin delegation to the module-level contract functions)."""

    def search_players(self, nation, pos_group, query_vector_name, vector, limit):
        return search_players(nation, pos_group, query_vector_name, vector, limit)

    def get_player(self, player_id):
        return get_player(player_id)

    def find_replacements(self, player_id, limit=3):
        return find_replacements(player_id, limit)

    def list_players(self, nation):
        return list_players(nation)


def get_store() -> VectorStore:
    return VectorStore()
