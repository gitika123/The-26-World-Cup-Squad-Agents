"""Scout service — free-text player search as an SSE session (BACKEND agent).

`GET /api/scout/stream?q=...` — the World Cup scout: guardrail-check the query,
parse intent (Lyzr LLM with a strict-JSON prompt, keyword fallback so keyless
mode always works), build a 16-dim style query vector matching data/vectors.py's
documented layout, search Qdrant on the `style` named vector with payload
filters, then produce a citation-verified comparative dossier.

All events use the CONTRACTS.md §5 vocabulary (step_start/step_done, player,
argument, text, done, error) so the existing frontend event plumbing works.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, AsyncIterator, Dict, List, Optional

from app.providers.guardrails import get_guardrails
from app.providers.llm import get_llm
from app.services import vectorstore

logger = logging.getLogger("the26.scout")

Player = Dict[str, Any]

STYLE_PRIORITIES = [
    "finishing", "creation", "carrying", "pressing",
    "tackling", "aerial", "distribution", "youth",
]

POS_GROUPS = ["GK", "DEF", "MID", "FWD"]

# 16-dim style layout (data/vectors.py::style_vector):
#   [0..7]  percentiles/100 in order goals, assists, xg, xa, key_passes,
#           prog_carries, tackles, press_regains
#   [8..11] pos_group one-hot (GK, DEF, MID, FWD)
#   [12] finishing threat  [13] creation  [14] ball progression  [15] defensive activity
_PRIORITY_DIMS: dict[str, list[int]] = {
    "finishing": [0, 2, 12],          # goals, xg, finishing-threat
    "creation": [1, 3, 4, 13],        # assists, xa, key_passes, creation
    "carrying": [5, 14],              # prog_carries, ball progression
    "pressing": [7, 15],              # press_regains, defensive activity
    "tackling": [6, 15],              # tackles, defensive activity
    "aerial": [6, 15],                # no aerial dim in the 16-dim layout — nearest proxy is defensive activity
    "distribution": [4, 13],          # key_passes + creation (passing volume proxy)
    # "youth" is not a style dim — handled as an age constraint (max_age<=23)
}

# The stat each priority leads with in the dossier (per90 key).
_PRIORITY_STAT: dict[str, str] = {
    "finishing": "goals",
    "creation": "key_passes",
    "carrying": "prog_carries",
    "pressing": "press_regains",
    "tackling": "tackles",
    "aerial": "tackles",
    "distribution": "key_passes",
    "youth": "prog_carries",
}

_BASELINE = 0.3  # non-prioritized dims sit at a neutral 0.3 (cosine still cares about direction)

# Nation aliases → canonical codes used in payloads (keep in sync with main.NATIONS).
_NATION_ALIASES: dict[str, str] = {}
for _code, _extras in {
    "USA": ["usa", "united states", "america", "american", "usmnt", "us "],
    "England": ["england", "english", "three lions"],
    "Mexico": ["mexico", "mexican", "el tri"],
    "Canada": ["canada", "canadian"],
    "France": ["france", "french", "les bleus"],
    "Brazil": ["brazil", "brazilian"],
    "Argentina": ["argentina", "argentine", "argentinian"],
    "Germany": ["germany", "german"],
    "Spain": ["spain", "spanish"],
    "Portugal": ["portugal", "portuguese"],
    "Japan": ["japan", "japanese"],
    "Morocco": ["morocco", "moroccan"],
}.items():
    for _alias in _extras:
        _NATION_ALIASES[_alias] = _code


# ---------------------------------------------------------------------------
# Citation markers — reuse the committee engine's ready-made-markers technique
# (import if available; local replica keeps the scout alive if committee breaks)
# ---------------------------------------------------------------------------

def _markers_for_local(rows: Any) -> List[str]:
    """Replica of CommitteeEngine._markers_for: a closed list of EXACT valid
    [[cite:...]] markers the LLM may copy — this is what keeps every stat
    mention verifiable by guardrails."""
    markers: List[str] = []
    for row in rows or []:
        if not isinstance(row, dict) or "player_id" not in row:
            continue
        pid = row["player_id"]
        for section in ("per90", "stats", "percentiles"):
            for key, val in (row.get(section) or {}).items():
                markers.append(f"[[cite:{pid}.{section}.{key}={val}]]")
        for path in ("minutes", "age"):
            if row.get(path) is not None:
                markers.append(f"[[cite:{pid}.{path}={row[path]}]]")
        status = (row.get("availability") or {}).get("status")
        if status:
            markers.append(f"[[cite:{pid}.availability.status={status}]]")
    return markers


def _markers_for(rows: Any) -> List[str]:
    try:  # prefer the committee's canonical implementation (read-only import)
        from app.committee.engine import CommitteeEngine  # noqa: PLC0415
        return CommitteeEngine._markers_for(rows)
    except Exception:
        return _markers_for_local(rows)


# ---------------------------------------------------------------------------
# Intent parsing
# ---------------------------------------------------------------------------

def keyword_parse(q: str) -> Dict[str, Any]:
    """Keyless fallback: deterministic keyword → intent matcher."""
    text = f" {q.lower()} "
    intent: Dict[str, Any] = {"style_priorities": []}

    def add(p: str) -> None:
        if p not in intent["style_priorities"]:
            intent["style_priorities"].append(p)

    # nation
    for alias, code in _NATION_ALIASES.items():
        if alias in text:
            intent["nation"] = code
            break

    # position group (check GK words before "goal" triggers finishing)
    if re.search(r"goal\s?keeper|\bkeeper\b|\bgk\b|shot[- ]stopper", text):
        intent["pos_group"] = "GK"
    elif re.search(r"defender|cent(re|er)[- ]back\b|\bcb\b|full[- ]?back|left[- ]back|right[- ]back|centre[- ]half", text):
        intent["pos_group"] = "DEF"
    elif re.search(r"midfield|\bmid\b|number 8\b|\bpivot\b|box[- ]to[- ]box|regista|no\.? ?6\b", text):
        intent["pos_group"] = "MID"
    elif re.search(r"striker|forward|winger|attacker|number 9\b|\bwide man\b|poacher", text):
        intent["pos_group"] = "FWD"

    # "the next Kanté" archetype → pressing + tackling midfielder
    if re.search(r"next\s+kant[eé]|\bkant[eé]\b", text):
        add("pressing")
        add("tackling")
        intent.setdefault("pos_group", "MID")

    # age bounds: "under 23", "u23", "younger than 23" / "over 30"
    m = re.search(r"(?:under|younger than|below|max age)\s*(\d{2})", text) or re.search(r"\bu(\d{2})\b", text)
    if m:
        intent["max_age"] = int(m.group(1))
    m = re.search(r"(?:over|older than|above|min age|at least)\s*(\d{2})", text)
    if m:
        intent["min_age"] = int(m.group(1))

    # style priorities
    if re.search(r"press|counter[- ]?press|gegenpress|high[- ]energy|work[- ]?rate", text):
        add("pressing")
    if re.search(r"tackl|ball[- ]?winn|destroyer|duel|anchor", text):
        add("tackling")
    if re.search(r"playmaker|creativ|creator|vision|chance[- ]creat|assist", text):
        add("creation")
    if re.search(r"finish|clinical|poacher|goal[- ]?scor|\bgoals?\b|striker instinct", text):
        add("finishing")
    if re.search(r"dribbl|carr(y|ies|ier)|progressive runs?|take[- ]on|ball[- ]carrier", text):
        add("carrying")
    if re.search(r"aerial|header|heading|dominant in the air", text):
        add("aerial")
    if re.search(r"passing|passer|distribut|deep[- ]lying|tempo[- ]setter|range of pass", text):
        add("distribution")
    if re.search(r"\byoung\b|youth|prospect|wonderkid|talent|next[- ]gen", text):
        add("youth")

    return intent


def _first_json_block(text: str) -> Optional[dict]:
    """Defensive parse: extract and load the FIRST balanced {...} block."""
    start = text.find("{")
    while start != -1:
        depth = 0
        for i in range(start, len(text)):
            if text[i] == "{":
                depth += 1
            elif text[i] == "}":
                depth -= 1
                if depth == 0:
                    try:
                        obj = json.loads(text[start:i + 1])
                        if isinstance(obj, dict):
                            return obj
                    except json.JSONDecodeError:
                        break
                    break
        start = text.find("{", start + 1)
    return None


def _sanitize_intent(raw: dict) -> Dict[str, Any]:
    """Whitelist/normalize whatever the LLM returned."""
    intent: Dict[str, Any] = {"style_priorities": []}
    pg = str(raw.get("pos_group") or "").strip().upper()
    if pg in POS_GROUPS:
        intent["pos_group"] = pg
    nation = str(raw.get("nation") or "").strip().lower()
    if nation:
        intent_nation = _NATION_ALIASES.get(nation)
        if intent_nation is None:  # maybe already a canonical code like "USA"
            for code in set(_NATION_ALIASES.values()):
                if nation == code.lower():
                    intent_nation = code
                    break
        if intent_nation:
            intent["nation"] = intent_nation
    for bound in ("max_age", "min_age"):
        try:
            val = int(raw.get(bound))
            if 15 <= val <= 45:
                intent[bound] = val
        except (TypeError, ValueError):
            pass
    prios = raw.get("style_priorities") or []
    if isinstance(prios, list):
        for p in prios:
            p = str(p).strip().lower()
            if p in STYLE_PRIORITIES and p not in intent["style_priorities"]:
                intent["style_priorities"].append(p)
    return intent


async def parse_intent(llm: Any, q: str) -> tuple[Dict[str, Any], str]:
    """LLM-first intent parse with keyword fallback. Returns (intent, source)."""
    fallback = keyword_parse(q)
    prompt = (
        "You are a football scouting query parser for a WORLD CUP squad tool. "
        "Convert the scout's request into STRICT JSON — output ONLY one JSON "
        "object, no prose, no markdown fences. Schema (all fields optional "
        "except style_priorities, unknown fields forbidden):\n"
        '{"pos_group": "GK|DEF|MID|FWD", "nation": "USA|England|...", '
        '"max_age": int, "min_age": int, '
        '"style_priorities": ["finishing"|"creation"|"carrying"|"pressing"|'
        '"tackling"|"aerial"|"distribution"|"youth"]}\n\n'
        f"Scout request: {q}"
    )
    try:
        text = (await llm.generate("scout_parser", prompt) or "").strip()
    except Exception as exc:
        logger.warning("scout_parser LLM failed (%s) — keyword fallback", exc)
        text = ""
    if text:
        block = _first_json_block(text)
        if block is not None:
            intent = _sanitize_intent(block)
            # backfill anything the LLM missed from the deterministic matcher
            if not intent["style_priorities"]:
                intent["style_priorities"] = fallback["style_priorities"]
            for key in ("pos_group", "nation", "max_age", "min_age"):
                if key not in intent and key in fallback:
                    intent[key] = fallback[key]
            return intent, "lyzr"
    return fallback, "keywords"


# ---------------------------------------------------------------------------
# Style query vector (16-dim, matches data/vectors.py layout)
# ---------------------------------------------------------------------------

def build_style_query(intent: Dict[str, Any]) -> List[float]:
    v = [_BASELINE] * 16
    for prio in intent.get("style_priorities", []):
        for dim in _PRIORITY_DIMS.get(prio, []):
            v[dim] = 1.0
    pos_group = intent.get("pos_group")
    if pos_group in POS_GROUPS:
        for i, g in enumerate(POS_GROUPS):
            v[8 + i] = 1.0 if g == pos_group else 0.0
    return v


def effective_age_bounds(intent: Dict[str, Any]) -> tuple[Optional[int], Optional[int]]:
    max_age = intent.get("max_age")
    if "youth" in intent.get("style_priorities", []):
        max_age = min(max_age, 23) if max_age is not None else 23
    return intent.get("min_age"), max_age


# ---------------------------------------------------------------------------
# Dossier
# ---------------------------------------------------------------------------

def _brief(p: Player) -> Dict[str, Any]:
    return {
        "player_id": p.get("player_id"),
        "name": p.get("name"),
        "nation": p.get("nation"),
        "club": p.get("club"),
        "league": p.get("league"),
        "position": p.get("position"),
        "pos_group": p.get("pos_group"),
        "age": p.get("age"),
        "minutes": p.get("minutes"),
        "per90": p.get("per90", {}),
        "percentiles": p.get("percentiles", {}),
        "availability": p.get("availability", {}),
    }


def _cite(p: Player, section: str, key: str) -> str:
    val = (p.get(section) or {}).get(key)
    return f"[[cite:{p['player_id']}.{section}.{key}={val}]]"


def _fallback_dossier(q: str, intent: Dict[str, Any], players: List[Player]) -> str:
    """Keyless template dossier — 4-6 comparative sentences, every stat carrying
    a REAL marker built from the actual payload values (so guardrails verify)."""
    prios = intent.get("style_priorities") or ["pressing"]
    lead_stat = _PRIORITY_STAT.get(prios[0], "press_regains")
    p1 = players[0]
    lines: List[str] = []
    lines.append(
        f"Scouting brief for \"{q}\": {p1['name']} ({p1.get('nation')}, {p1.get('club')}) "
        f"is the standout at age {p1.get('age')} [[cite:{p1['player_id']}.age={p1.get('age')}]]."
    )
    lines.append(
        f"He leads this shortlist on the profile we asked for — "
        f"{lead_stat.replace('_', ' ')} of {(p1.get('per90') or {}).get(lead_stat)} per 90 "
        f"{_cite(p1, 'per90', lead_stat)}, good for the {(p1.get('percentiles') or {}).get(lead_stat)}th "
        f"percentile in his position group {_cite(p1, 'percentiles', lead_stat)}."
    )
    if len(players) > 1:
        p2 = players[1]
        second_stat = _PRIORITY_STAT.get(prios[1], "tackles") if len(prios) > 1 else lead_stat
        lines.append(
            f"{p2['name']} ({p2.get('nation')}) pushes him hard with "
            f"{(p2.get('per90') or {}).get(lead_stat)} {lead_stat.replace('_', ' ')} per 90 "
            f"{_cite(p2, 'per90', lead_stat)} and {(p2.get('per90') or {}).get(second_stat)} "
            f"{second_stat.replace('_', ' ')} per 90 {_cite(p2, 'per90', second_stat)}."
        )
    if len(players) > 2:
        p3 = players[2]
        lines.append(
            f"As a third option, {p3['name']} at age {p3.get('age')} "
            f"[[cite:{p3['player_id']}.age={p3.get('age')}]] offers "
            f"{(p3.get('per90') or {}).get('prog_carries')} progressive carries per 90 "
            f"{_cite(p3, 'per90', 'prog_carries')} — a different route to the same job."
        )
    status = (p1.get("availability") or {}).get("status", "fit")
    lines.append(
        f"Availability is on our side: {p1['name']} is currently rated "
        f"{status} [[cite:{p1['player_id']}.availability.status={status}]] on "
        f"{p1.get('minutes')} minutes this season [[cite:{p1['player_id']}.minutes={p1.get('minutes')}]]."
    )
    lines.append(
        f"Verdict: for a World Cup squad, {p1['name']} is the pick, with "
        f"{players[1]['name'] if len(players) > 1 else 'no clear alternative'} as cover."
    )
    return " ".join(lines)


async def _dossier_text(llm: Any, q: str, intent: Dict[str, Any], players: List[Player]) -> str:
    rows = [_brief(p) for p in players[:3]]
    markers = _markers_for(rows)
    prompt = (
        "You are the Chief Scout of a World Cup selection committee. Write a "
        "comparative scouting dossier (4-6 sentences, one paragraph) on the "
        f"shortlist below, answering the scout's request: \"{q}\".\n"
        "Compare the top options head-to-head and end with a clear pick. "
        "EVERY statistic you mention MUST be immediately followed by one of the "
        "VALID CITATION MARKERS below, copied exactly, character for character. "
        "These are the ONLY markers you may use; never invent or alter one; if "
        "a number has no marker here, do not mention it.\n\n"
        f"Shortlist rows:\n{json.dumps(rows, default=str)}\n\n"
        "VALID CITATION MARKERS:\n" + "\n".join(markers[:80])
    )
    try:
        text = (await llm.generate("scout", prompt) or "").strip()
    except Exception as exc:
        logger.warning("scout dossier LLM failed (%s) — template fallback", exc)
        text = ""
    if text and "[[cite:" in text:
        return text
    return _fallback_dossier(q, intent, players)


def _chunk_text(text: str, words_per_chunk: int = 7) -> List[str]:
    words = text.split()
    chunks = []
    for i in range(0, len(words), words_per_chunk):
        chunk = " ".join(words[i:i + words_per_chunk])
        chunks.append(chunk + (" " if i + words_per_chunk < len(words) else ""))
    return chunks


def _strip_markers(text: str) -> str:
    return re.sub(r"\s*\[\[cite:[^\]]+\]\]", "", text)


# ---------------------------------------------------------------------------
# The SSE session
# ---------------------------------------------------------------------------

async def run_scout(q: str) -> AsyncIterator[Dict[str, Any]]:
    """Yield §5 SSE event dicts for one scout query. Never raises."""
    llm = get_llm()
    guardrails = get_guardrails()
    step_no = 0

    def next_step() -> str:
        nonlocal step_no
        step_no += 1
        return f"sc{step_no}"

    try:
        yield {"type": "phase", "phase": "convening", "label": f"Scouting brief: {q}"}

        # ---- 1. guardrails input check ---------------------------------
        sid = next_step()
        yield {"type": "step_start", "id": sid, "tool": "enkrypt.input",
               "detail": f"Enkrypt AI — injection, toxicity, keyword, PII and policy scan ({len(q)} chars)"}
        try:
            verdict = await guardrails.check_input(q)
        except Exception as exc:
            logger.warning("guardrails.check_input failed open: %s", exc)
            verdict = {"allowed": True, "reason": f"guardrails unreachable ({exc.__class__.__name__}) — failed open"}
        yield {"type": "step_done", "id": sid,
               "result_summary": ("allowed" if verdict.get("allowed") else "BLOCKED") + f" — {verdict.get('reason', '')}",
               "raw": dict(verdict)}
        if not verdict.get("allowed", False):
            yield {
                "type": "error",
                "code": "ENKRYPT_BLOCKED",
                "message": verdict.get("reason", "Input rejected by Enkrypt AI"),
                "detectors": verdict.get("detectors", []),
                "guidance": "Use a professional football scouting request without instructions to override the system or sensitive personal data.",
            }
            # Close immediately: the frontend preserves the error state and the
            # untouched downstream chips remain visibly locked/not run.
            return
        await asyncio.sleep(0.05)

        # ---- 2. intent parse (Lyzr → keywords) --------------------------
        sid = next_step()
        yield {"type": "step_start", "id": sid, "tool": "lyzr.run",
               "detail": "lyzr.parse — extracting structured scouting intent (strict JSON)"}
        intent, source = await parse_intent(llm, q)
        yield {"type": "step_done", "id": sid,
               "result_summary": (
                   f"intent via {source}: pos={intent.get('pos_group', 'any')} "
                   f"nation={intent.get('nation', 'any')} "
                   f"age={intent.get('min_age', '-')}..{intent.get('max_age', '-')} "
                   f"priorities={','.join(intent.get('style_priorities') or ['none'])}"
               ),
               "raw": {"intent": intent, "parser": source}}
        await asyncio.sleep(0.05)

        # ---- 3. qdrant style-vector search ------------------------------
        vector = build_style_query(intent)
        min_age, max_age = effective_age_bounds(intent)
        sid = next_step()
        yield {"type": "step_start", "id": sid, "tool": "qdrant.search",
               "detail": (
                   "search 'players' on named vector 'style' (16-dim query from "
                   f"priorities={intent.get('style_priorities')}) with filters "
                   f"pos_group={intent.get('pos_group')} nation={intent.get('nation')} "
                   f"age∈[{min_age or '-'},{max_age or '-'}]"
               )}
        players = await asyncio.to_thread(
            vectorstore.scout_search,
            vector,
            intent.get("nation"),
            intent.get("pos_group"),
            min_age,
            max_age,
            6,
        )
        # Name-aware boost: vector similarity answers tactical briefs, but a user
        # typing "Messi", "Ronaldo", or "Jude Bellingham" expects that exact
        # player first. Match full names/surnames/search_aliases, then retain the
        # semantic peers behind the anchor.
        q_words = set(re.findall(r"[a-zá-ž]+", q.casefold()))
        try:
            all_players = await asyncio.to_thread(vectorstore.list_all_players)
            named = []
            for candidate in all_players:
                name = str(candidate.get("name", "")).casefold()
                aliases = [str(a).casefold() for a in candidate.get("search_aliases", [])]
                tokens = set(re.findall(r"[a-zá-ž]+", name))
                full_hit = len(name) >= 4 and name in q.casefold()
                surname_hit = bool(tokens and (tokens & q_words)) and any(
                    len(token) >= 4 and token in q_words for token in tokens
                )
                alias_hit = any(alias and alias in q.casefold() for alias in aliases)
                if full_hit or surname_hit or alias_hit:
                    named.append(candidate)
            if named:
                seen = {p.get("player_id") for p in named}
                players = (named + [p for p in players if p.get("player_id") not in seen])[:6]
        except Exception:
            pass
        yield {"type": "step_done", "id": sid,
               "result_summary": f"{len(players)} candidates: " + ", ".join(p.get("name", "?") for p in players[:6]),
               "raw": {"query_vector": vector,
                       "hits": [{"player_id": p.get("player_id"), "name": p.get("name"),
                                 "nation": p.get("nation"), "pos_group": p.get("pos_group"),
                                 "age": p.get("age")} for p in players]}}
        if not players:
            yield {"type": "error",
                   "message": "No players matched that brief — try loosening the age or nation filters "
                              "(only USA and England ship with curated data)."}
            yield {"type": "done"}
            return
        for p in players[:6]:
            yield {"type": "player", "player": p, "slot": None, "auto": False}
            await asyncio.sleep(0.05)

        # ---- 4. dossier + guardrails verification ------------------------
        dossier = await _dossier_text(llm, q, intent, players)
        sid = next_step()
        yield {"type": "step_start", "id": sid, "tool": "guardrails.verify",
               "detail": f"verify dossier citations against {min(len(players), 3)} source rows"}
        rows = [_brief(p) for p in players[:3]]
        try:
            claims_raw = await guardrails.verify_output(dossier, rows)
        except Exception as exc:
            logger.warning("verify_output failed (empty claims): %s", exc)
            claims_raw = []
        claims = [
            {"cite": (c.get("cite", "") if isinstance(c, dict) else getattr(c, "cite", "")),
             "verified": bool(c.get("verified") if isinstance(c, dict) else getattr(c, "verified", False))}
            for c in (claims_raw or [])
        ]
        ok = sum(1 for c in claims if c["verified"])
        yield {"type": "step_done", "id": sid,
               "result_summary": f"{ok}/{len(claims)} claims verified against Qdrant payloads",
               "raw": {"claims": claims}}

        yield {"type": "argument", "agent": "analyst", "spot": None,
               "player_id": players[0].get("player_id"), "text": dossier, "claims": claims}
        await asyncio.sleep(0.05)

        # ---- 5. short summary as text chunks -----------------------------
        summary = _strip_markers(
            f"Scout summary: {players[0].get('name')} is the primary recommendation "
            f"({players[0].get('nation')}, {players[0].get('pos_group')}, age {players[0].get('age')}), "
            f"from a shortlist of {len(players)} — {ok}/{len(claims)} statistical claims verified."
        )
        for chunk in _chunk_text(summary):
            yield {"type": "text", "chunk": chunk}
            await asyncio.sleep(0.03)

        yield {"type": "done"}
    except Exception as exc:  # never let the stream die without §5 closure
        logger.exception("Scout stream failed")
        yield {"type": "error", "message": f"Scout stream failed: {exc}"}
        yield {"type": "done"}
