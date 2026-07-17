"""Explorer service — nation-first World Cup pool browsing (BACKEND agent).

JSON endpoints (no SSE):
  * pool(nation, ...)      — a nation's World Cup pool, sorted player summaries
  * player_detail(id)      — full payload incl. season history
  * similar(id, ...)       — Qdrant Recommend API on the 'style' vector
  * facets()               — nation + pos_group counts for the pickers

Backed by one full Qdrant scroll cached in-memory for 60s (server-side sorting
and pagination happen in Python — pools are tiny, ~70 players per nation).
Nation-first product framing: club/league are surfaced as metadata only.
"""

from __future__ import annotations

import threading
import time
from collections import Counter
from typing import Any, Dict, List, Optional

from app.services import vectorstore

Player = Dict[str, Any]

PER90_SORT_KEYS = [
    "goals", "assists", "xg", "xa", "key_passes",
    "prog_carries", "tackles", "press_regains",
]
SORT_KEYS = PER90_SORT_KEYS + ["age", "minutes"]

_CACHE_TTL_S = 60.0
_cache_lock = threading.Lock()
_cache: dict[str, Any] = {"ts": 0.0, "players": None}


def _all_players() -> List[Player]:
    """All payloads via Qdrant scroll, cached for 60s (thread-safe)."""
    now = time.monotonic()
    with _cache_lock:
        if _cache["players"] is not None and now - _cache["ts"] < _CACHE_TTL_S:
            return _cache["players"]
    players = vectorstore.list_all_players()
    with _cache_lock:
        if players:  # never cache a degraded empty read over good data
            _cache["players"] = players
            _cache["ts"] = now
        elif _cache["players"] is not None:
            return _cache["players"]
    return players


def summary(p: Player) -> Dict[str, Any]:
    """Compact, nation-first row for pool/similar lists."""
    percentiles = p.get("percentiles") or {}
    top3 = dict(sorted(percentiles.items(), key=lambda kv: -(kv[1] or 0))[:3])
    return {
        "player_id": p.get("player_id"),
        "name": p.get("name"),
        "nation": p.get("nation"),
        "club": p.get("club"),
        "league": p.get("league"),
        "age": p.get("age"),
        "position": p.get("position"),
        "pos_group": p.get("pos_group"),
        "minutes": p.get("minutes"),
        "per90": p.get("per90") or {},
        # full percentiles included — the frontend PoolCard sparkline reads
        # player.percentiles[key] directly and crashes if absent
        "percentiles": percentiles,
        "top_percentiles": top3,
        "availability": p.get("availability") or {},
    }


def _sort_key(p: Player, sort: str):
    if sort == "age":
        return p.get("age") or 0
    if sort == "minutes":
        return p.get("minutes") or 0
    return (p.get("per90") or {}).get(sort) or 0.0


def pool(
    nation: str,
    pos_group: Optional[str] = None,
    sort: str = "minutes",
    limit: int = 30,
    offset: int = 0,
) -> Dict[str, Any]:
    """A nation's World Cup pool — sorted summaries + paging metadata."""
    players = [p for p in _all_players() if p.get("nation") == nation]
    if pos_group:
        players = [p for p in players if p.get("pos_group") == pos_group]
    reverse = sort != "age"  # per90 stats & minutes: best first; age: youngest first
    players.sort(key=lambda p: _sort_key(p, sort), reverse=reverse)
    total = len(players)
    page = players[offset:offset + limit]
    return {
        "nation": nation,
        "pos_group": pos_group,
        "sort": sort,
        "total": total,
        "offset": offset,
        "limit": limit,
        "players": [summary(p) for p in page],
    }


def player_detail(player_id: str) -> Optional[Player]:
    """Full payload (stats, per90, percentiles, history, availability, profile)."""
    for p in _all_players():  # cache hit path — avoids a Qdrant roundtrip
        if p.get("player_id") == player_id:
            return p
    return vectorstore.get_player(player_id)


def similar(player_id: str, limit: int = 8, same_nation: bool = False) -> Optional[Dict[str, Any]]:
    """Stylistic neighbours via the Qdrant Recommend API on 'style'."""
    anchor = player_detail(player_id)
    if anchor is None:
        return None
    neighbours = vectorstore.find_replacements(player_id, limit=limit, same_nation=same_nation)
    return {
        "player": summary(anchor),
        "same_nation": same_nation,
        "limit": limit,
        "similar": [summary(p) for p in neighbours],
    }


def facets() -> Dict[str, Any]:
    """Nation counts (desc) with per-nation pos_group breakdowns, for pickers."""
    players = _all_players()
    nation_counts: Counter = Counter(p.get("nation", "?") for p in players)
    pos_counts: Counter = Counter(p.get("pos_group", "?") for p in players)
    per_nation_pos: dict[str, Counter] = {}
    for p in players:
        per_nation_pos.setdefault(p.get("nation", "?"), Counter())[p.get("pos_group", "?")] += 1
    return {
        "total_players": len(players),
        "nations": [
            {"nation": nation, "count": count, "pos_groups": dict(per_nation_pos.get(nation, {}))}
            for nation, count in nation_counts.most_common()
        ],
        "pos_groups": dict(pos_counts),
    }
