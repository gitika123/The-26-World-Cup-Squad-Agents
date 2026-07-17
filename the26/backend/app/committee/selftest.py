"""End-to-end self-test for the committee engine (no network, no keys).

Run from `the26/backend/`:

    python -m app.committee.selftest

Builds an inline fake vector store from ~10 hand-crafted player archetypes
(expanded deterministically into a 33-player pool so all 26 slots can be
filled AND every position group has genuine snubs to debate), a fake
guardrails provider that REALLY parses [[cite:...]] markers against the
source rows, and a MockLLM that returns "" (template path).

Asserts, per the CONTRACTS.md §5 schema:
  * every event type/shape is valid;
  * run_selection emits exactly 26 player events (23 auto + 3 debated);
  * exactly 3 picks, each with dissent_recorded and a matching dissent;
  * step_start/step_done ids pair up;
  * every cite marker parses and its value matches the actual data;
  * run_whatif rules a player out, streams 3 slotless candidates, a
    mini-debate, a re-pick and an epilogue.
"""

from __future__ import annotations

import asyncio
import os
import re
import sys
from typing import Any, Dict, List, Optional

os.environ.setdefault("THE26_PACE_SCALE", "0")  # instant pacing for tests

if __package__ in (None, ""):  # allow `python selftest.py` too
    sys.path.insert(
        0,
        os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))),
    )

from app.committee.engine import VALID_EVENT_TYPES, CommitteeEngine  # noqa: E402
from app.committee.selection import POS_ORDER, POS_QUOTAS  # noqa: E402

NATION = "TST"

CITE_RE = re.compile(r"\[\[cite:([A-Za-z0-9_\-]+)\.([A-Za-z0-9_.\-]+)=([^\]]+)\]\]")


# ---------------------------------------------------------------------------
# Fake player pool — 10 archetypes expanded into a 33-player pool
# ---------------------------------------------------------------------------

# (pos_group, position, base_quality) archetypes covering every group.
ARCHETYPES = [
    ("GK", "GK", 90), ("DEF", "CB", 91), ("DEF", "RB", 86), ("DEF", "LB", 82),
    ("MID", "DM", 92), ("MID", "CM", 87), ("MID", "AM", 83),
    ("FWD", "ST", 93), ("FWD", "LW", 88), ("FWD", "RW", 84),
]

GROUP_COUNTS = {"GK": 4, "DEF": 11, "MID": 10, "FWD": 8}  # quota + snubs

FIRST = ["Alex", "Ben", "Cole", "Dane", "Eli", "Finn", "Gray", "Hugh", "Ivan",
         "Jude", "Kai", "Liam", "Marc", "Nate", "Owen", "Pete", "Quin", "Ross",
         "Seth", "Theo", "Umar", "Vic", "Wade", "Xavi", "Yann", "Zane",
         "Ari", "Bo", "Cy", "Dax", "Eno", "Fox", "Gus"]
LAST = ["Stone", "Rivers", "Blake", "Marsh", "Cross", "Vale", "Hart", "Wolfe",
        "Frost", "Reed", "Kane", "Boone", "Cliff", "Drake", "Ellis", "Ford",
        "Gale", "Hale", "Iles", "Jett", "Knox", "Lane", "Moss", "Nash",
        "Orr", "Pike", "Quill", "Rhys", "Sharp", "Thorn", "Usher", "Voss", "West"]


def build_pool() -> List[Dict[str, Any]]:
    """Deterministic synthetic pool matching CONTRACTS.md §1 exactly."""
    import random

    rng = random.Random(2026)
    players: List[Dict[str, Any]] = []
    seq = 0
    pct_keys = ["goals", "assists", "xg", "xa", "key_passes",
                "prog_carries", "tackles", "press_regains"]
    # per-90 scale of each stat at the 100th percentile, per group.
    scales = {
        "FWD": {"goals": 0.8, "assists": 0.5, "xg": 0.75, "xa": 0.45,
                "key_passes": 2.8, "prog_carries": 5.0, "tackles": 1.2,
                "press_regains": 2.5},
        "MID": {"goals": 0.45, "assists": 0.45, "xg": 0.4, "xa": 0.4,
                "key_passes": 3.0, "prog_carries": 4.0, "tackles": 2.8,
                "press_regains": 4.5},
        "DEF": {"goals": 0.15, "assists": 0.2, "xg": 0.12, "xa": 0.15,
                "key_passes": 1.2, "prog_carries": 3.0, "tackles": 3.5,
                "press_regains": 5.0},
        "GK": {"goals": 0.02, "assists": 0.02, "xg": 0.02, "xa": 0.02,
               "key_passes": 0.1, "prog_carries": 0.3, "tackles": 0.1,
               "press_regains": 0.2},
    }

    for group in POS_ORDER:
        group_arch = [a for a in ARCHETYPES if a[0] == group]
        for idx in range(GROUP_COUNTS[group]):
            seq += 1
            _, position, base_q = group_arch[idx % len(group_arch)]
            quality = max(8.0, min(99.0, base_q - idx * 5 + rng.uniform(-2, 2)))
            minutes = rng.randint(1500, 3200)
            per90: Dict[str, float] = {}
            stats: Dict[str, Any] = {}
            percentiles: Dict[str, int] = {}
            for key in pct_keys:
                pct = int(max(2, min(99, quality + rng.uniform(-12, 12)))) 
                percentiles[key] = pct
                p90 = round(scales[group][key] * pct / 100.0, 2)
                per90[key] = p90
                stats[key] = int(round(p90 * minutes / 90.0))
            stats["saves"] = int(70 + quality) if group == "GK" else 0
            stats["clean_sheets"] = int(quality // 8) if group == "GK" else 0
            history = {
                "2024-25": {"minutes": rng.randint(1200, 3000),
                            "goals": max(0, stats["goals"] - rng.randint(0, 4)),
                            "assists": max(0, stats["assists"] - rng.randint(0, 3)),
                            "xg": round(per90["xg"] * 26, 1),
                            "xa": round(per90["xa"] * 26, 1)},
                "2023-24": {"minutes": rng.randint(900, 3100),
                            "goals": max(0, stats["goals"] - rng.randint(0, 6)),
                            "assists": max(0, stats["assists"] - rng.randint(0, 4)),
                            "xg": round(per90["xg"] * 22, 1),
                            "xa": round(per90["xa"] * 22, 1)},
            }
            players.append({
                "player_id": f"tst-{seq:04d}",
                "name": f"{FIRST[seq % len(FIRST)]} {LAST[(seq * 7) % len(LAST)]}",
                "nation": NATION,
                "club": f"FC Test {seq % 9 + 1}",
                "league": "Testliga",
                "position": position,
                "pos_group": group,
                "age": rng.randint(20, 33),
                "minutes": minutes,
                "stats": stats,
                "per90": per90,
                "percentiles": percentiles,
                "history": history,
                "availability": {"status": "fit", "note": ""},
                "profile_text": f"Synthetic {position} archetype for engine self-test.",
            })

    # availability wrinkles: one out (DEF starter-ish), two doubts.
    defs = [p for p in players if p["pos_group"] == "DEF"]
    mids = [p for p in players if p["pos_group"] == "MID"]
    fwds = [p for p in players if p["pos_group"] == "FWD"]
    defs[2]["availability"] = {"status": "out", "note": "ACL rupture, season over"}
    mids[4]["availability"] = {"status": "doubt", "note": "hamstring tightness"}
    fwds[3]["availability"] = {"status": "doubt", "note": "ankle knock, 50/50"}
    return players


# ---------------------------------------------------------------------------
# Fake providers (duck-typed to protocols.py)
# ---------------------------------------------------------------------------

def get_path(row: Dict[str, Any], path: str) -> Any:
    node: Any = row
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            raise KeyError(path)
        node = node[part]
    return node


class FakeStore:
    def __init__(self, players: List[Dict[str, Any]]):
        self.players = players

    def list_players(self, nation: str) -> List[Dict[str, Any]]:
        return [p for p in self.players if p["nation"] == nation]

    def get_player(self, player_id: str) -> Optional[Dict[str, Any]]:
        return next((p for p in self.players if p["player_id"] == player_id), None)

    def search_players(self, nation, pos_group, query_vector_name, vector, limit):
        pool = [p for p in self.players
                if p["nation"] == nation
                and (pos_group is None or p["pos_group"] == pos_group)]
        return sorted(pool, key=lambda p: -p["minutes"])[:limit]

    def find_replacements(self, player_id: str, limit: int = 3):
        me = self.get_player(player_id)
        if not me:
            return []
        pool = [p for p in self.players
                if p["player_id"] != player_id
                and p["pos_group"] == me["pos_group"]
                and p["availability"]["status"] != "out"]
        pool.sort(key=lambda p: -sum(p["percentiles"].values()))
        return pool[:limit]


class FakeGuardrails:
    """Really verifies [[cite:pid.path=value]] markers against source rows."""

    async def check_input(self, text: str) -> Dict[str, Any]:
        return {"allowed": True, "reason": ""}

    async def verify_output(self, text, source_rows):
        rows = {r["player_id"]: r for r in source_rows}
        verdicts = []
        for pid, path, value in CITE_RE.findall(text):
            verified = False
            row = rows.get(pid)
            if row is not None:
                try:
                    actual = get_path(row, path)
                    try:
                        verified = abs(float(actual) - float(value)) < 1e-6
                    except (TypeError, ValueError):
                        verified = str(actual) == value
                except KeyError:
                    verified = False
            verdicts.append({"claim": f"{pid}.{path}", "cite": f"{pid}.{path}={value}",
                             "verified": verified})
        return verdicts


class MockLLM:
    async def generate(self, persona: str, prompt: str) -> str:
        return ""  # engine falls back to templates


# ---------------------------------------------------------------------------
# Schema validation helpers
# ---------------------------------------------------------------------------

REQUIRED_KEYS = {
    "phase": {"phase", "label"},
    "step_start": {"id", "tool", "detail"},
    "step_done": {"id", "result_summary", "raw"},
    "player": {"player", "slot", "auto"},
    "argument": {"agent", "spot", "player_id", "text", "claims"},
    "dissent": {"agent", "spot", "for_player_id", "text"},
    "pick": {"spot", "player_id", "rationale", "dissent_recorded"},
    "text": {"chunk"},
    "done": set(),
    "error": {"message"},
}
VALID_AGENTS = {"tactical", "analyst", "durability", "advocate", "gaffer"}
VALID_TOOLS = {"qdrant.search", "qdrant.recommend", "guardrails.verify", "lyzr.run"}


def validate_events(events: List[Dict[str, Any]], label: str) -> None:
    assert events, f"[{label}] no events emitted"
    for i, ev in enumerate(events):
        etype = ev.get("type")
        assert etype in VALID_EVENT_TYPES, f"[{label}] event {i} bad type: {etype}"
        missing = REQUIRED_KEYS[etype] - set(ev.keys())
        assert not missing, f"[{label}] event {i} ({etype}) missing keys: {missing}"
        if etype in ("argument", "dissent"):
            assert ev["agent"] in VALID_AGENTS, f"[{label}] bad agent {ev['agent']}"
        if etype == "step_start":
            assert ev["tool"] in VALID_TOOLS, f"[{label}] bad tool {ev['tool']}"
    assert events[-1]["type"] == "done", f"[{label}] stream must end with done"
    errors = [e for e in events if e["type"] == "error"]
    assert not errors, f"[{label}] error events: {errors}"
    # step pairing
    starts = [e["id"] for e in events if e["type"] == "step_start"]
    dones = [e["id"] for e in events if e["type"] == "step_done"]
    assert starts == dones and len(set(starts)) == len(starts), \
        f"[{label}] step_start/step_done ids don't pair: {starts} vs {dones}"


def verify_all_cites(events: List[Dict[str, Any]], store: FakeStore, label: str) -> int:
    """Independently re-verify every marker in every text field vs the data."""
    checked = 0
    for ev in events:
        for field in ("text", "rationale", "chunk"):
            for pid, path, value in CITE_RE.findall(str(ev.get(field, ""))):
                row = store.get_player(pid)
                assert row is not None, f"[{label}] cite for unknown player {pid}"
                actual = get_path(row, path)
                try:
                    ok = abs(float(actual) - float(value)) < 1e-6
                except (TypeError, ValueError):
                    ok = str(actual) == value
                assert ok, f"[{label}] cite mismatch {pid}.{path}={value} vs {actual}"
                checked += 1
    return checked


# ---------------------------------------------------------------------------
# The test run
# ---------------------------------------------------------------------------

async def main() -> None:
    pool = build_pool()
    store = FakeStore(pool)
    engine = CommitteeEngine(store=store, llm=MockLLM(), guardrails=FakeGuardrails())

    # ---------------- run_selection ----------------
    sel_events = [ev async for ev in engine.run_selection(NATION)]
    validate_events(sel_events, "selection")

    phases = [e["phase"] for e in sel_events if e["type"] == "phase"]
    assert phases == ["convening", "autopicks", "debate", "verdict"], phases

    player_events = [e for e in sel_events if e["type"] == "player"]
    autos = [e for e in player_events if e["auto"]]
    debated = [e for e in player_events if not e["auto"]]
    assert len(player_events) == 26, f"expected 26 player events, got {len(player_events)}"
    assert len(autos) == 23 and len(debated) == 3, (len(autos), len(debated))

    expected_slots = {f"{g}-{i + 1}" for g in POS_ORDER for i in range(POS_QUOTAS[g])}
    filled_slots = {e["slot"] for e in player_events}
    assert filled_slots == expected_slots, expected_slots - filled_slots

    picks = [e for e in sel_events if e["type"] == "pick"]
    dissents = [e for e in sel_events if e["type"] == "dissent"]
    assert len(picks) == 3 and len(dissents) == 3, (len(picks), len(dissents))
    assert all(p["dissent_recorded"] for p in picks)
    assert {p["spot"] for p in picks} == {d["spot"] for d in dissents}
    contested_groups = {p["spot"].rsplit("-", 1)[0] for p in picks}
    assert len(contested_groups) == 3, f"want 3 distinct groups, got {contested_groups}"

    # picked player fills the picked slot
    debated_by_slot = {e["slot"]: e["player"]["player_id"] for e in debated}
    for p in picks:
        assert debated_by_slot[p["spot"]] == p["player_id"]

    # ruled-out player never appears on the board
    out_ids = {p["player_id"] for p in pool if p["availability"]["status"] == "out"}
    board_ids = {e["player"]["player_id"] for e in player_events}
    assert not (out_ids & board_ids), "an unavailable player made the squad"
    assert len(board_ids) == 26, "squad must be 26 distinct players"

    arguments = [e for e in sel_events if e["type"] == "argument"]
    debate_args = [a for a in arguments if a["spot"] and a["spot"] in debated_by_slot]
    assert len(debate_args) == 9, f"3 spots x 3 workers = 9 args, got {len(debate_args)}"
    for a in debate_args:
        assert len(a["claims"]) >= 1, f"debate argument without claims: {a['text'][:60]}"
        assert all(c["verified"] for c in a["claims"]), f"unverified claim in: {a}"
    for d in dissents:
        assert d.get("claims") and all(c["verified"] for c in d["claims"])

    text_chunks = [e["chunk"] for e in sel_events if e["type"] == "text"]
    assert len(text_chunks) >= 10, "verdict minutes should stream in many chunks"
    assert all(1 <= len(c.split()) <= 6 for c in text_chunks)

    n_cites_sel = verify_all_cites(sel_events, store, "selection")
    assert n_cites_sel >= 12, f"expected plenty of cite markers, got {n_cites_sel}"

    # ---------------- run_whatif ----------------
    victim_id = autos[len(autos) // 2]["player"]["player_id"]  # a mid-board starter
    wi_events = [ev async for ev in engine.run_whatif(NATION, victim_id)]
    validate_events(wi_events, "whatif")

    wi_phases = [e["phase"] for e in wi_events if e["type"] == "phase"]
    assert wi_phases == ["whatif"], wi_phases

    wi_players = [e for e in wi_events if e["type"] == "player"]
    floating = [e for e in wi_players if e["slot"] is None]
    slotted = [e for e in wi_players if e["slot"] is not None]
    assert len(floating) == 3, f"expected 3 slotless candidates, got {len(floating)}"
    assert len(slotted) == 1, "exactly one player event fills the vacated slot"
    assert victim_id not in {e["player"]["player_id"] for e in wi_players}

    wi_picks = [e for e in wi_events if e["type"] == "pick"]
    wi_dissents = [e for e in wi_events if e["type"] == "dissent"]
    wi_args = [e for e in wi_events if e["type"] == "argument"]
    assert len(wi_picks) == 1 and wi_picks[0]["dissent_recorded"]
    assert wi_picks[0]["spot"] == slotted[0]["slot"]
    assert wi_picks[0]["player_id"] == slotted[0]["player"]["player_id"]
    assert len(wi_dissents) == 1
    agents = [a["agent"] for a in wi_args]
    assert "durability" in agents and "tactical" in agents and "analyst" in agents
    assert any(e["type"] == "text" for e in wi_events)
    n_cites_wi = verify_all_cites(wi_events, store, "whatif")
    assert n_cites_wi >= 4, f"expected cites in the what-if too, got {n_cites_wi}"

    # ---------------- report ----------------
    def counts(events):
        c: Dict[str, int] = {}
        for e in events:
            c[e["type"]] = c.get(e["type"], 0) + 1
        return dict(sorted(c.items()))

    print("SELFTEST PASSED — committee engine is contract-compliant")
    print(f"  pool: {len(pool)} players ({NATION})")
    print(f"  selection events: {len(sel_events)} -> {counts(sel_events)}")
    print(f"  selection cite markers verified: {n_cites_sel}")
    print(f"  contested spots: {[p['spot'] for p in picks]}")
    print(f"  whatif events: {len(wi_events)} -> {counts(wi_events)}")
    print(f"  whatif cite markers verified: {n_cites_wi}")


if __name__ == "__main__":
    asyncio.run(main())
