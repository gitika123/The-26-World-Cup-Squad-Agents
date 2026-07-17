"""verify.py — smoke-test the generated dataset + local Qdrant ingest.

Run AFTER `python generate_dataset.py` and `python ingest.py`:
    python verify.py

Checks (keyless, embedded local Qdrant):
  1. players.json schema sanity + counts (~70 USA, ~70 England).
  2. Qdrant point count (expects ~140).
  3. Filtered vector search: nation=USA & pos_group=FWD on the `style` vector.
  4. recommend() replacement search on `style` (the injury what-if primitive).
Exits non-zero on any failure.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from qdrant_client import QdrantClient, models

from ingest import COLLECTION, LOCAL_QDRANT_PATH, point_id_for
from vectors import VECTOR_SIZES, build_all_vectors

HERE = Path(__file__).resolve().parent
FAILURES: list[str] = []


def check(ok: bool, label: str) -> None:
    print(("  [PASS] " if ok else "  [FAIL] ") + label)
    if not ok:
        FAILURES.append(label)


def main() -> None:
    # ---- 1. dataset sanity -------------------------------------------------
    players = json.loads((HERE / "players.json").read_text(encoding="utf-8"))
    usa = [p for p in players if p["nation"] == "USA"]
    eng = [p for p in players if p["nation"] == "England"]
    print(f"players.json: {len(players)} total ({len(usa)} USA, {len(eng)} England)")
    check(65 <= len(usa) <= 75 and 65 <= len(eng) <= 75, "~70 players per nation")

    required = {"player_id", "name", "nation", "club", "league", "position", "pos_group",
                "age", "minutes", "stats", "per90", "percentiles", "history",
                "availability", "profile_text"}
    check(all(required <= set(p) for p in players), "all schema fields present")
    check(all(p["availability"]["status"] in ("fit", "doubt", "out") for p in players),
          "availability statuses valid")
    check(all(len(p["history"]) == 2 for p in players), "2 history seasons per player")
    check(all(0 <= v <= 100 for p in players for v in p["percentiles"].values()),
          "percentiles within 0-100")
    for p in players:
        vecs = build_all_vectors(p)
        assert all(len(vecs[n]) == s for n, s in VECTOR_SIZES.items())
        assert all(0.0 <= x <= 1.0 for v in vecs.values() for x in v), p["player_id"]
    check(True, "vectors: correct dims, all values in [0,1]")

    # ---- 2. Qdrant count ---------------------------------------------------
    client = QdrantClient(path=str(LOCAL_QDRANT_PATH))
    try:
        count = client.count(COLLECTION, exact=True).count
        print(f"Qdrant '{COLLECTION}': {count} points")
        check(count == len(players), f"point count == dataset size ({len(players)})")

        # ---- 3. filtered search: USA forwards, style-similar to Pulisic ----
        pulisic = next(p for p in usa if p["name"] == "Christian Pulisic")
        flt = models.Filter(must=[
            models.FieldCondition(key="nation", match=models.MatchValue(value="USA")),
            models.FieldCondition(key="pos_group", match=models.MatchValue(value="FWD")),
        ])
        hits = client.query_points(
            COLLECTION, query=build_all_vectors(pulisic)["style"], using="style",
            query_filter=flt, limit=5, with_payload=True,
        ).points
        print("Filtered search (nation=USA, pos_group=FWD, style ~ Pulisic):")
        for h in hits:
            pl = h.payload
            print(f"    {h.score:.3f}  {pl['name']:22s} {pl['position']:3s} {pl['club']}")
        check(len(hits) == 5, "filtered search returned 5 hits")
        check(all(h.payload["nation"] == "USA" and h.payload["pos_group"] == "FWD" for h in hits),
              "all hits respect nation/pos_group filter")
        check(hits[0].payload["player_id"] == pulisic["player_id"],
              "self is top style match (sanity)")

        # ---- 4. recommend(): replacements for an injured player ------------
        rec = client.query_points(
            COLLECTION,
            query=models.RecommendQuery(recommend=models.RecommendInput(
                positive=[point_id_for(pulisic["player_id"])])),
            using="style",
            query_filter=models.Filter(must=[
                models.FieldCondition(key="nation", match=models.MatchValue(value="USA")),
                models.FieldCondition(key="pos_group", match=models.MatchValue(value="FWD")),
            ]),
            limit=3, with_payload=True,
        ).points
        print(f"recommend() replacements for {pulisic['name']} (style vector):")
        for h in rec:
            pl = h.payload
            print(f"    {h.score:.3f}  {pl['name']:22s} {pl['position']:3s} "
                  f"{pl['club']} [{pl['availability']['status']}]")
        check(len(rec) == 3, "recommend returned 3 replacement candidates")
        check(all(h.payload["player_id"] != pulisic["player_id"] for h in rec),
              "recommend excludes the injured player himself")
    finally:
        client.close()

    if FAILURES:
        print(f"\nVERIFY FAILED ({len(FAILURES)} checks): {FAILURES}")
        sys.exit(1)
    print("\nVERIFY OK — dataset + Qdrant ingest all good.")


if __name__ == "__main__":
    main()
