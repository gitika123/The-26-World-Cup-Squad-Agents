"""Validator for "The 26" replay fixtures (CONTRACTS.md §5 + §7).

Checks, per .jsonl file:
  1. Every line is valid JSON and its "type" is in the §5 schema, with the
     required fields for that type present and well-typed.
  2. Phase ordering: convening -> autopicks -> debate -> verdict; file ends
     with a single {"type":"done"}.
  3. Squad shape: exactly 26 `player` fill events covering exactly
     GK-1..3, DEF-1..9, MID-1..8, FWD-1..6 (no dupes); 23 auto:true, 3 auto:false.
  4. Exactly 3 `pick` events, each with dissent_recorded=true, each followed
     (eventually) by the matching non-auto `player` fill for the same slot/player.
  5. Player-object consistency: per90[k] == stats[k]/minutes*90 (±0.011 for
     2dp rounding), percentiles in 0..100, required §1 keys present.
  6. Every [[cite:pid.path=value]] marker (in argument/dissent text) parses,
     the player data was emitted EARLIER in the stream (via a `player` event
     or inside a `step_done` raw payload — both are data shown to the judge),
     and the cited value matches the player object exactly (float tol 0.005).
  7. Every argument's claims[] entries have verified=true and correspond 1:1
     to the [[cite:]] markers in its text.
  8. step_done ids match a previously opened step_start; tools are in-schema.

Usage:  python validate.py [file.jsonl ...]   (defaults to both replay files)
Exit code 0 = green, 1 = failures (printed).
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent

EVENT_TYPES = {"phase", "step_start", "step_done", "player", "argument",
               "dissent", "pick", "text", "done", "error"}
PHASES = {"convening", "autopicks", "debate", "verdict", "whatif"}
TOOLS = {"qdrant.search", "qdrant.recommend", "guardrails.verify", "lyzr.run"}
AGENTS = {"tactical", "analyst", "durability", "advocate", "gaffer"}

EXPECTED_SLOTS = ([f"GK-{i}" for i in range(1, 4)] + [f"DEF-{i}" for i in range(1, 10)]
                  + [f"MID-{i}" for i in range(1, 9)] + [f"FWD-{i}" for i in range(1, 7)])
PLAYER_KEYS = {"player_id", "name", "nation", "club", "league", "position", "pos_group",
               "age", "minutes", "stats", "per90", "percentiles", "history",
               "availability", "profile_text"}
PER90_KEYS = {"goals", "assists", "xg", "xa", "key_passes", "prog_carries",
              "tackles", "press_regains"}

CITE_RE = re.compile(r"\[\[cite:([^\]]+)\]\]")


def check_player_obj(p: dict, where: str, errs: list[str]):
    missing = PLAYER_KEYS - set(p)
    if missing:
        errs.append(f"{where}: player object missing keys {sorted(missing)}")
        return
    if not re.fullmatch(r"[a-z]+-\d{4}", p["player_id"]):
        errs.append(f"{where}: bad player_id format {p['player_id']!r}")
    if p["pos_group"] not in {"GK", "DEF", "MID", "FWD"}:
        errs.append(f"{where}: bad pos_group {p['pos_group']!r}")
    mins = p["minutes"]
    for k in PER90_KEYS:
        if k not in p["per90"] or k not in p["stats"]:
            errs.append(f"{where}: per90/stats missing key {k}")
            continue
        expect = p["stats"][k] / mins * 90.0
        if abs(p["per90"][k] - expect) > 0.011:
            errs.append(f"{where}: per90.{k}={p['per90'][k]} inconsistent with "
                        f"stats ({p['stats'][k]}/{mins}*90={expect:.3f})")
    for k, v in p["percentiles"].items():
        if not (isinstance(v, int) and 0 <= v <= 100):
            errs.append(f"{where}: percentile {k}={v!r} out of range")
    if p["availability"].get("status") not in {"fit", "doubt", "out"}:
        errs.append(f"{where}: bad availability status {p['availability']!r}")


def resolve(p: dict, path: str):
    node = p
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node


def check_cites(text: str, known: dict, line_no: int, errs: list[str]) -> list[str]:
    """Verify every [[cite:pid.path=value]] against previously-emitted data."""
    markers = CITE_RE.findall(text)
    for m in markers:
        if "=" not in m:
            errs.append(f"line {line_no}: cite marker {m!r} has no '=value'")
            continue
        ref, _, val_s = m.partition("=")
        pid, _, path = ref.partition(".")
        if pid not in known:
            errs.append(f"line {line_no}: cite {m!r} references {pid} not emitted earlier")
            continue
        actual = resolve(known[pid], path)
        if actual is None:
            errs.append(f"line {line_no}: cite {m!r} — path {path!r} not found on {pid}")
            continue
        try:
            val = float(val_s)
        except ValueError:
            errs.append(f"line {line_no}: cite {m!r} — non-numeric value")
            continue
        if abs(float(actual) - val) > 0.005:
            errs.append(f"line {line_no}: cite {m!r} — data says {actual}")
    return markers


def validate_file(path: Path) -> list[str]:
    errs: list[str] = []
    known_players: dict[str, dict] = {}   # pid -> object, as emitted so far
    open_steps: set[str] = set()
    seen_steps: set[str] = set()
    phase_seq: list[str] = []
    fills: dict[str, dict] = {}           # slot -> event
    picks: dict[str, dict] = {}           # slot -> event
    text_chunks = 0
    done_seen = False

    def harvest_players(node, where):
        """Index any full player objects appearing in step_done raw payloads."""
        if isinstance(node, dict):
            if PLAYER_KEYS <= set(node):
                check_player_obj(node, where, errs)
                known_players[node["player_id"]] = node
            else:
                for v in node.values():
                    harvest_players(v, where)
        elif isinstance(node, list):
            for v in node:
                harvest_players(v, where)

    lines = path.read_text(encoding="utf-8").splitlines()
    for i, line in enumerate(lines, 1):
        if not line.strip():
            errs.append(f"line {i}: blank line")
            continue
        try:
            e = json.loads(line)
        except json.JSONDecodeError as ex:
            errs.append(f"line {i}: invalid JSON — {ex}")
            continue
        t = e.get("type")
        if t not in EVENT_TYPES:
            errs.append(f"line {i}: unknown event type {t!r}")
            continue
        if done_seen:
            errs.append(f"line {i}: event after done")

        if t == "phase":
            if e.get("phase") not in PHASES or not e.get("label"):
                errs.append(f"line {i}: bad phase event {e}")
            phase_seq.append(e.get("phase"))
        elif t == "step_start":
            if e.get("tool") not in TOOLS:
                errs.append(f"line {i}: bad tool {e.get('tool')!r}")
            if not e.get("id") or not e.get("detail"):
                errs.append(f"line {i}: step_start missing id/detail")
            if e.get("id") in seen_steps:
                errs.append(f"line {i}: duplicate step id {e.get('id')!r}")
            open_steps.add(e.get("id")); seen_steps.add(e.get("id"))
        elif t == "step_done":
            if e.get("id") not in open_steps:
                errs.append(f"line {i}: step_done id {e.get('id')!r} without step_start")
            open_steps.discard(e.get("id"))
            if "result_summary" not in e or "raw" not in e:
                errs.append(f"line {i}: step_done missing result_summary/raw")
            harvest_players(e.get("raw"), f"line {i} raw")
        elif t == "player":
            p, slot = e.get("player"), e.get("slot")
            if not isinstance(p, dict) or "auto" not in e:
                errs.append(f"line {i}: bad player event")
                continue
            check_player_obj(p, f"line {i}", errs)
            if slot in fills:
                errs.append(f"line {i}: slot {slot} filled twice")
            fills[slot] = {"line": i, "auto": e["auto"], "pid": p.get("player_id")}
            known_players[p["player_id"]] = p
        elif t == "argument":
            if e.get("agent") not in AGENTS or "spot" not in e or "text" not in e \
                    or "player_id" not in e or not isinstance(e.get("claims"), list):
                errs.append(f"line {i}: argument missing fields ({e.get('agent')})")
                continue
            markers = check_cites(e["text"], known_players, i, errs)
            claim_cites = [c.get("cite") for c in e["claims"]]
            if sorted(claim_cites) != sorted(markers):
                errs.append(f"line {i}: claims[] does not match [[cite:]] markers in text")
            for c in e["claims"]:
                if c.get("verified") is not True:
                    errs.append(f"line {i}: claim {c.get('cite')!r} not verified:true")
        elif t == "dissent":
            if e.get("agent") != "advocate" or not e.get("for_player_id") or not e.get("text"):
                errs.append(f"line {i}: bad dissent event")
                continue
            check_cites(e["text"], known_players, i, errs)
        elif t == "pick":
            if not e.get("spot") or not e.get("player_id") or "rationale" not in e \
                    or "dissent_recorded" not in e:
                errs.append(f"line {i}: pick missing fields")
                continue
            picks[e["spot"]] = {"line": i, "pid": e["player_id"],
                                "dissent": e["dissent_recorded"]}
        elif t == "text":
            chunk = e.get("chunk", "")
            if not chunk or not (1 <= len(chunk.split()) <= 6):
                errs.append(f"line {i}: text chunk not 1-6 words: {chunk!r}")
            text_chunks += 1
        elif t == "done":
            done_seen = True
        elif t == "error":
            errs.append(f"line {i}: fixture contains an error event")

    # --- cross-event checks -------------------------------------------------
    if open_steps:
        errs.append(f"steps never closed: {sorted(open_steps)}")
    if not done_seen:
        errs.append("no done event")
    if phase_seq != ["convening", "autopicks", "debate", "verdict"]:
        errs.append(f"phase sequence wrong: {phase_seq}")
    missing = set(EXPECTED_SLOTS) - set(fills)
    extra = set(fills) - set(EXPECTED_SLOTS)
    if missing or extra:
        errs.append(f"slot coverage wrong — missing {sorted(missing)}, extra {sorted(extra)}")
    autos = sum(1 for f in fills.values() if f["auto"])
    manuals = sum(1 for f in fills.values() if not f["auto"])
    if len(fills) != 26 or autos != 23 or manuals != 3:
        errs.append(f"expected 26 fills (23 auto / 3 debated), got {len(fills)} "
                    f"({autos} auto / {manuals} debated)")
    if len(picks) != 3:
        errs.append(f"expected 3 pick events, got {len(picks)}")
    for slot, pk in picks.items():
        if pk["dissent"] is not True:
            errs.append(f"pick {slot}: dissent_recorded is not true")
        f = fills.get(slot)
        if not f:
            errs.append(f"pick {slot}: no player fill for slot")
        elif f["pid"] != pk["pid"]:
            errs.append(f"pick {slot}: pick={pk['pid']} but fill={f['pid']}")
        elif f["auto"]:
            errs.append(f"pick {slot}: fill should be auto:false")
        elif f["line"] < pk["line"]:
            errs.append(f"pick {slot}: fill happens before the pick")
    if text_chunks < 20:
        errs.append(f"only {text_chunks} minutes text chunks (want ~25)")
    return errs


def main(argv: list[str]) -> int:
    files = [Path(a) for a in argv] or [HERE / "replay_usa.jsonl", HERE / "replay_england.jsonl"]
    failed = False
    for f in files:
        if not f.exists():
            print(f"[FAIL] {f.name}: file not found")
            failed = True
            continue
        errs = validate_file(f)
        n = len(f.read_text(encoding="utf-8").splitlines())
        if errs:
            failed = True
            print(f"[FAIL] {f.name} ({n} events) — {len(errs)} problem(s):")
            for e in errs:
                print(f"   - {e}")
        else:
            print(f"[OK]   {f.name}: {n} events, 26 fills, 3 debated picks, all citations verified")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
