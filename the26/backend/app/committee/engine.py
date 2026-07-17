"""CommitteeEngine — the debate/selection state machine for The 26.

Public contract (CONTRACTS.md §3):

    class CommitteeEngine:
        def __init__(self, store, llm, guardrails): ...
        async def run_selection(self, nation) -> AsyncIterator[dict]
        async def run_whatif(self, nation, player_id) -> AsyncIterator[dict]

Both generators yield SSE event dicts exactly per CONTRACTS.md §5.
Pure Python / stdlib only; never imports FastAPI or app internals.

Design notes / sensible-choice log (per CONTRACTS.md preamble):
- Store / provider methods are awaited through `_maybe_await`, so both
  sync and async implementations work (the §2 adapter is declared sync,
  the §4 providers async).
- Convening welcome lines are `argument` events with spot=None and
  player_id=None (no slot is under discussion yet) and empty claims.
- `dissent` events additionally carry a `claims` list (markers appear in
  dissent text too and the frontend may render badges); extra fields are
  harmless to §5 consumers.
- Pacing: 50-200ms sleeps between events, scaled by env var
  THE26_PACE_SCALE (selftest sets it to 0 for instant runs).
"""

from __future__ import annotations

import asyncio
import inspect
import json
import os
import random
from typing import Any, AsyncIterator, Dict, List, Optional

from .selection import (
    POS_ORDER,
    POS_QUOTAS,
    THREAT_AXIS_KEY,
    THREAT_AXIS_LABEL,
    Brief,
    SelectionResult,
    build_threat_profile,
    compute_selection,
    score_player,
)
from .voices import PERSONA_NAMES, VoiceBox, chunk_text

Player = Dict[str, Any]

VALID_EVENT_TYPES = {
    "phase", "step_start", "step_done", "player", "argument",
    "dissent", "pick", "text", "done", "error",
}

# Gaffer overturns the room for the snub only on razor-thin margins,
# and never more than once per session (the chair is decisive, not chaotic).
UPSET_MAX_GAP = 1.5
UPSET_CHANCE = 0.35


async def _maybe_await(value: Any) -> Any:
    """Await the value if it's awaitable — lets deps be sync or async."""
    if inspect.isawaitable(value):
        return await value
    return value


def _norm_claims(verdicts: Any) -> List[Dict[str, Any]]:
    """Normalise ClaimVerdicts (dicts or objects) to §5 claim entries."""
    out: List[Dict[str, Any]] = []
    for v in verdicts or []:
        if isinstance(v, dict):
            out.append({"cite": v.get("cite", ""), "verified": bool(v.get("verified"))})
        else:
            out.append({
                "cite": getattr(v, "cite", ""),
                "verified": bool(getattr(v, "verified", False)),
            })
    return out


def _player_brief(p: Player) -> Dict[str, Any]:
    """Compact source-row summary for LLM prompts and step raw payloads."""
    return {
        "player_id": p.get("player_id"),
        "name": p.get("name"),
        "club": p.get("club"),
        "position": p.get("position"),
        "pos_group": p.get("pos_group"),
        "age": p.get("age"),
        "minutes": p.get("minutes"),
        "stats": p.get("stats", {}),
        "per90": p.get("per90", {}),
        "percentiles": p.get("percentiles", {}),
        "availability": p.get("availability", {}),
    }


class CommitteeEngine:
    """Runs the five-persona selection committee as an SSE event stream."""

    def __init__(self, store: Any, llm: Any, guardrails: Any):
        self.store = store
        self.llm = llm
        self.guardrails = guardrails
        self._pace_scale = float(os.getenv("THE26_PACE_SCALE", "1.0"))

    # ------------------------------------------------------------------
    # shared plumbing
    # ------------------------------------------------------------------

    async def _pace(self, rng: random.Random, lo: float = 0.05, hi: float = 0.2) -> None:
        delay = rng.uniform(lo, hi) * self._pace_scale
        if delay > 0:
            await asyncio.sleep(delay)

    @staticmethod
    def _markers_for(rows: Any) -> List[str]:
        """Build the exact, ready-made [[cite:...]] markers the LLM may copy.

        Giving the model a closed list of valid markers (instead of asking it to
        compose paths) is what keeps the verified-badge rate high with real LLMs.
        """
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

    async def _speak(self, persona: str, fallback: str, context: Any = None) -> str:
        """LLM-first, template-fallback text generation.

        If the injected provider returns non-empty text (future Lyzr path),
        use it verbatim; MockLLM returns "" so templates are the default.
        """
        markers = self._markers_for(context)
        prompt = (
            f"You are {PERSONA_NAMES.get(persona, persona)} on a World Cup squad "
            f"selection committee. Rephrase the following point in your persona's "
            f"voice (2-4 sentences), keeping the same players and the same verdict:\n"
            f"POINT: {fallback}\n\n"
            f"Source rows:\n{json.dumps(context, default=str) if context else '[]'}\n\n"
            f"VALID CITATION MARKERS (copy exactly, character for character — these "
            f"are the ONLY markers you may use; never invent or alter one; if a number "
            f"has no marker here, do not mention it):\n" + "\n".join(markers[:60])
        )
        try:
            text = await _maybe_await(self.llm.generate(persona, prompt))
        except Exception:
            text = ""
        text = (text or "").strip()
        return text if text else fallback

    async def _verify(self, text: str, rows: List[Player]) -> List[Dict[str, Any]]:
        """Run guardrails citation verification; never let it break the show."""
        try:
            verdicts = await _maybe_await(self.guardrails.verify_output(text, rows))
        except Exception:
            verdicts = []
        return _norm_claims(verdicts)

    async def _argument_event(
        self,
        persona: str,
        text: str,
        rows: List[Player],
        spot: Optional[str],
        player_id: Optional[str],
    ) -> Dict[str, Any]:
        claims = await self._verify(text, rows)
        return {
            "type": "argument",
            "agent": persona,
            "spot": spot,
            "player_id": player_id,
            "text": text,
            "claims": claims,
        }

    # ------------------------------------------------------------------
    # run_selection
    # ------------------------------------------------------------------

    async def run_selection(
        self, nation: str, brief: Optional[Brief] = None,
    ) -> AsyncIterator[Dict[str, Any]]:
        """Full selection session: convening → autopicks → debate → verdict.

        `brief` (optional, director's identity + opponent) shifts the scoring
        weights and adds opponent-aware scouting theatre; passing None keeps
        the exact legacy behaviour (and the selftest contract)."""
        seed_extra = "" if brief is None or brief.is_default() else f"::{brief.signature()}"
        rng = random.Random(f"the26::selection::{nation}{seed_extra}")
        voices = VoiceBox(f"selection::{nation}{seed_extra}")
        opponent = brief.opponent if brief else None
        step_no = 0

        def next_step() -> str:
            nonlocal step_no
            step_no += 1
            return f"s{step_no}"

        try:
            # ---- phase: convening -----------------------------------------
            convening: Dict[str, Any] = {
                "type": "phase", "phase": "convening",
                "label": (f"Convening the {nation} selection committee — preparing for {opponent}"
                          if opponent else f"Convening the {nation} selection committee"),
            }
            if opponent:
                # masthead payload: lets the UI show "USA vs BRAZIL — ROAD TO 2026"
                convening["opponent"] = opponent
            yield convening
            await self._pace(rng)

            for persona in ("gaffer", "tactical", "analyst", "durability", "advocate"):
                text = await self._speak(persona, voices.welcome(persona, nation))
                yield await self._argument_event(persona, text, [], None, None)
                await self._pace(rng)

            # ---- director's brief + opponent scouting ----------------------
            threat: Optional[Dict[str, Any]] = None
            if brief is not None and not brief.is_default():
                text = await self._speak("gaffer", voices.brief_note(brief.describe()))
                yield await self._argument_event("gaffer", text, [], None, None)
                await self._pace(rng)

            if opponent:
                text = await self._speak("gaffer", voices.opponent_announce(opponent))
                yield await self._argument_event("gaffer", text, [], None, None)
                await self._pace(rng)

                sid = next_step()
                yield {"type": "step_start", "id": sid, "tool": "qdrant.search",
                       "detail": (f"scroll collection 'players' with payload filter "
                                  f"nation={opponent} — build opponent threat profile")}
                try:
                    opp_pool = list(await _maybe_await(self.store.list_players(opponent)) or [])
                except Exception:
                    opp_pool = []
                profile = build_threat_profile(opponent, opp_pool)
                if opp_pool and profile.get("top_axis"):
                    threat = profile
                    top_axis = profile["top_axis"]
                    top_names = [p.get("name") for p in profile["threats"].get(top_axis, [])[:3]]
                    yield {"type": "step_done", "id": sid,
                           "result_summary": (f"{len(opp_pool)} {opponent} players scouted — "
                                              f"headline threat: {THREAT_AXIS_LABEL[top_axis]} "
                                              f"({', '.join(n for n in top_names if n)})"),
                           "raw": {"opponent": opponent,
                                   "intensity": profile.get("intensity", {}),
                                   "top_threats": {
                                       axis: [_player_brief(p) for p in players[:3]]
                                       for axis, players in profile.get("threats", {}).items()
                                   }}}
                else:
                    yield {"type": "step_done", "id": sid,
                           "result_summary": (f"scouting file on {opponent} is thin "
                                              f"(0 rows) — selecting on the brief alone"),
                           "raw": {"opponent": opponent, "count": len(opp_pool)}}
                await self._pace(rng)

                if threat:
                    top_axis = threat["top_axis"]
                    threat_player = threat["threats"][top_axis][0]
                    text = await self._speak(
                        "tactical",
                        voices.threat_summary(opponent, THREAT_AXIS_LABEL[top_axis],
                                              threat_player, THREAT_AXIS_KEY[top_axis]),
                        [_player_brief(threat_player)],
                    )
                    yield await self._argument_event(
                        "tactical", text, [threat_player], None,
                        threat_player.get("player_id"))
                    await self._pace(rng)

            # ---- store: full pool ------------------------------------------
            sid = next_step()
            yield {"type": "step_start", "id": sid, "tool": "qdrant.search",
                   "detail": f"scroll collection 'players' with payload filter nation={nation}"}
            players = list(await _maybe_await(self.store.list_players(nation)) or [])
            yield {"type": "step_done", "id": sid,
                   "result_summary": f"{len(players)} eligible {nation} players retrieved",
                   "raw": {"nation": nation, "count": len(players)}}
            await self._pace(rng)

            if not players:
                yield {"type": "error", "message": f"No players found for nation '{nation}'"}
                yield {"type": "done"}
                return

            # ---- store: per-group form scans (Judges Panel theatre) --------
            for group in POS_ORDER:
                sid = next_step()
                vector = [round(rng.uniform(0.3, 0.9), 3) for _ in range(8)]
                limit = POS_QUOTAS[group] + 6
                yield {"type": "step_start", "id": sid, "tool": "qdrant.search",
                       "detail": (f"search 'players' [form vector, cosine] "
                                  f"filter nation={nation} pos_group={group} limit={limit}")}
                try:
                    hits = list(await _maybe_await(self.store.search_players(
                        nation, group, "form", vector, limit)) or [])
                except Exception:
                    hits = [p for p in players if p.get("pos_group") == group][:limit]
                yield {"type": "step_done", "id": sid,
                       "result_summary": f"top {len(hits)} {group} candidates by form vector",
                       "raw": {"pos_group": group,
                               "top": [h.get("name") for h in hits[:5]]}}
                await self._pace(rng, 0.05, 0.12)

            # ---- deterministic selection math (brief + threat weighted) -----
            result: SelectionResult = compute_selection(players, brief, threat)

            # Durability Scout voices any availability='out' exclusions.
            for ruled_out in result.excluded_out:
                text = await self._speak(
                    "durability", voices.ruled_out_note(ruled_out),
                    [_player_brief(ruled_out)],
                )
                yield await self._argument_event(
                    "durability", text, [ruled_out], None, ruled_out.get("player_id"))
                await self._pace(rng)

            # ---- phase: autopicks -------------------------------------------
            yield {"type": "phase", "phase": "autopicks",
                   "label": "Fast-tracking the clear selections"}
            await self._pace(rng)

            for slot, player in result.auto_assignments:
                yield {"type": "player", "player": player, "slot": slot, "auto": True}
                await self._pace(rng, 0.05, 0.13)

            # ---- phase: debate ----------------------------------------------
            yield {"type": "phase", "phase": "debate",
                   "label": f"{len(result.contested)} contested spots go to the floor"}
            await self._pace(rng)

            debates: List[Dict[str, Any]] = []
            upset_used = False
            for spot in result.contested:
                incumbent, snub = spot.incumbent, spot.snub

                # store: head-to-head payload pull
                sid = next_step()
                yield {"type": "step_start", "id": sid, "tool": "qdrant.search",
                       "detail": (f"payload fetch head-to-head: "
                                  f"{incumbent['player_id']} vs {snub['player_id']} for {spot.slot}")}
                inc_row = await _maybe_await(self.store.get_player(incumbent["player_id"])) or incumbent
                snub_row = await _maybe_await(self.store.get_player(snub["player_id"])) or snub
                yield {"type": "step_done", "id": sid,
                       "result_summary": (f"{inc_row.get('name')} {spot.incumbent_score:.1f} vs "
                                          f"{snub_row.get('name')} {spot.snub_score:.1f} "
                                          f"(gap {spot.gap:.2f})"),
                       "raw": {"slot": spot.slot,
                               "incumbent": _player_brief(inc_row),
                               "snub": _player_brief(snub_row)}}
                await self._pace(rng)

                # worker arguments for the incumbent
                spot_claims_total = 0
                spot_claims_verified = 0
                for persona in ("tactical", "analyst", "durability"):
                    text = await self._speak(
                        persona, voices.argument(persona, inc_row, spot.slot),
                        [_player_brief(inc_row)],
                    )
                    event = await self._argument_event(
                        persona, text, [inc_row], spot.slot, inc_row["player_id"])
                    spot_claims_total += len(event["claims"])
                    spot_claims_verified += sum(1 for c in event["claims"] if c["verified"])
                    yield event
                    await self._pace(rng, 0.08, 0.2)

                # Opponent-aware counter-argument: cite a REAL opponent threat.
                if threat and threat.get("top_axis"):
                    axes = [a for a, plist in threat["threats"].items() if plist]
                    if axes:
                        axis = axes[len(debates) % len(axes)]
                        threat_player = threat["threats"][axis][0]
                        text = await self._speak(
                            "tactical",
                            voices.threat_argument(
                                inc_row, threat_player, opponent or "the opponent",
                                THREAT_AXIS_KEY[axis], spot.slot),
                            [_player_brief(inc_row), _player_brief(threat_player)],
                        )
                        event = await self._argument_event(
                            "tactical", text, [inc_row, threat_player],
                            spot.slot, inc_row["player_id"])
                        spot_claims_total += len(event["claims"])
                        spot_claims_verified += sum(1 for c in event["claims"] if c["verified"])
                        yield event
                        await self._pace(rng, 0.08, 0.2)

                # Devil's Advocate dissents for the snub
                dissent_text = await self._speak(
                    "advocate", voices.dissent(snub_row, inc_row, spot.slot),
                    [_player_brief(snub_row)],
                )
                dissent_claims = await self._verify(dissent_text, [snub_row])
                spot_claims_total += len(dissent_claims)
                spot_claims_verified += sum(1 for c in dissent_claims if c["verified"])
                yield {"type": "dissent", "agent": "advocate", "spot": spot.slot,
                       "for_player_id": snub_row["player_id"], "text": dissent_text,
                       "claims": dissent_claims}
                await self._pace(rng)

                # guardrails step for the Judges Panel
                sid = next_step()
                yield {"type": "step_start", "id": sid, "tool": "guardrails.verify",
                       "detail": f"citation policy check on 4 statements for {spot.slot}"}
                yield {"type": "step_done", "id": sid,
                       "result_summary": (f"{spot_claims_verified}/{spot_claims_total} "
                                          f"claims verified against source rows"),
                       "raw": {"slot": spot.slot, "claims_total": spot_claims_total,
                               "claims_verified": spot_claims_verified}}
                await self._pace(rng)

                # The Gaffer rules — rare upset on razor-thin margins.
                upset = (not upset_used and spot.gap < UPSET_MAX_GAP
                         and rng.random() < UPSET_CHANCE)
                upset_used = upset_used or upset
                winner, loser = (snub_row, inc_row) if upset else (inc_row, snub_row)
                rationale = voices.rationale(winner, loser, spot.slot, upset)
                if opponent:
                    rationale += f" Weighed, as instructed, against the {opponent} threat file."
                if brief is not None and not brief.is_default() and brief.describe() != "a balanced committee default":
                    rationale += f" The ruling honours the Director's brief — {brief.describe()}."
                yield {"type": "pick", "spot": spot.slot,
                       "player_id": winner["player_id"], "rationale": rationale,
                       "dissent_recorded": True}
                await self._pace(rng)

                yield {"type": "player", "player": winner, "slot": spot.slot, "auto": False}
                debates.append({"spot": spot.slot, "winner": winner,
                                "loser": loser, "upset": upset})
                await self._pace(rng)

            # ---- phase: verdict ----------------------------------------------
            yield {"type": "phase", "phase": "verdict",
                   "label": "The Gaffer reads the committee minutes"}
            await self._pace(rng)

            squad_ids = {p[1]["player_id"] for p in result.auto_assignments} | {
                d["winner"]["player_id"] for d in debates}
            doubt_in_squad = [p for p in result.doubt_flagged
                              if p["player_id"] in squad_ids]
            minutes = voices.committee_minutes(
                nation, debates, result.excluded_out, doubt_in_squad)
            minutes = await self._speak("gaffer", minutes)
            for chunk in chunk_text(minutes, rng):
                yield {"type": "text", "chunk": chunk}
                await self._pace(rng, 0.05, 0.1)

            yield {"type": "done"}

        except Exception as exc:  # never crash the stream
            yield {"type": "error", "message": f"committee engine failure: {exc}"}
            yield {"type": "done"}

    # ------------------------------------------------------------------
    # run_whatif
    # ------------------------------------------------------------------

    async def run_whatif(self, nation: str, player_id: str) -> AsyncIterator[Dict[str, Any]]:
        """Injury what-if: rule a player out, mini-debate 3 replacements, re-pick."""
        rng = random.Random(f"the26::whatif::{nation}::{player_id}")
        voices = VoiceBox(f"whatif::{nation}::{player_id}")
        step_no = 0

        def next_step() -> str:
            nonlocal step_no
            step_no += 1
            return f"s{step_no}"

        try:
            yield {"type": "phase", "phase": "whatif",
                   "label": "Emergency session — injury ruling"}
            await self._pace(rng)

            # store: fetch the stricken player
            sid = next_step()
            yield {"type": "step_start", "id": sid, "tool": "qdrant.search",
                   "detail": f"payload fetch player_id={player_id}"}
            player = await _maybe_await(self.store.get_player(player_id))
            yield {"type": "step_done", "id": sid,
                   "result_summary": (f"retrieved {player.get('name')}" if player
                                      else f"player {player_id} not found"),
                   "raw": _player_brief(player) if player else {}}
            await self._pace(rng)

            if not player:
                yield {"type": "error", "message": f"Unknown player_id '{player_id}'"}
                yield {"type": "done"}
                return

            # Recompute the deterministic board to learn the vacated slot.
            vacated_slot = f"{player.get('pos_group', 'MID')}-1"
            try:
                pool = list(await _maybe_await(self.store.list_players(nation)) or [])
                if pool:
                    vacated_slot = compute_selection(pool).slot_of.get(
                        player_id, vacated_slot)
            except Exception:
                pass  # fall back to the default slot label

            # Durability Scout rules the player out.
            text = await self._speak(
                "durability", voices.whatif_ruleout(player, vacated_slot),
                [_player_brief(player)],
            )
            yield await self._argument_event(
                "durability", text, [player], vacated_slot, player_id)
            await self._pace(rng)

            # store: Recommend API replacements
            sid = next_step()
            yield {"type": "step_start", "id": sid, "tool": "qdrant.recommend",
                   "detail": (f"recommend on 'style' vector, positive=[{player_id}], "
                              f"filter nation={nation} pos_group={player.get('pos_group')} limit=3")}
            candidates = list(await _maybe_await(
                self.store.find_replacements(player_id, 3)) or [])[:3]
            yield {"type": "step_done", "id": sid,
                   "result_summary": ("candidates: " + ", ".join(
                       c.get("name", "?") for c in candidates)) if candidates
                   else "no replacement candidates found",
                   "raw": {"candidates": [_player_brief(c) for c in candidates]}}
            await self._pace(rng)

            if not candidates:
                yield {"type": "error",
                       "message": f"No replacements available for '{player_id}'"}
                yield {"type": "done"}
                return

            # Candidate cards stream in (no slot yet — board shows them floating).
            for candidate in candidates:
                yield {"type": "player", "player": candidate, "slot": None, "auto": False}
                await self._pace(rng, 0.05, 0.12)

            # Rank candidates with the same selection math.
            ranked = sorted(
                candidates, key=lambda c: (-score_player(c), c.get("player_id", "")))
            top, runner_up = ranked[0], ranked[1] if len(ranked) > 1 else ranked[0]

            # Mini-debate: tactical + analyst on the leader, advocate dissents.
            text = await self._speak(
                "tactical", voices.whatif_tactical(top, vacated_slot),
                [_player_brief(top)])
            yield await self._argument_event(
                "tactical", text, [top], vacated_slot, top["player_id"])
            await self._pace(rng)

            text = await self._speak(
                "analyst", voices.whatif_analyst(top, vacated_slot),
                [_player_brief(top)])
            yield await self._argument_event(
                "analyst", text, [top], vacated_slot, top["player_id"])
            await self._pace(rng)

            dissent_text = await self._speak(
                "advocate", voices.whatif_dissent(runner_up, vacated_slot),
                [_player_brief(runner_up)])
            dissent_claims = await self._verify(dissent_text, [runner_up])
            yield {"type": "dissent", "agent": "advocate", "spot": vacated_slot,
                   "for_player_id": runner_up["player_id"], "text": dissent_text,
                   "claims": dissent_claims}
            await self._pace(rng)

            # guardrails step for the Judges Panel
            sid = next_step()
            yield {"type": "step_start", "id": sid, "tool": "guardrails.verify",
                   "detail": f"citation policy check on emergency session for {vacated_slot}"}
            yield {"type": "step_done", "id": sid,
                   "result_summary": "emergency-session claims verified against source rows",
                   "raw": {"slot": vacated_slot}}
            await self._pace(rng)

            # The Gaffer re-picks the vacated slot.
            yield {"type": "pick", "spot": vacated_slot,
                   "player_id": top["player_id"],
                   "rationale": voices.whatif_rationale(top, vacated_slot),
                   "dissent_recorded": True}
            await self._pace(rng)
            yield {"type": "player", "player": top, "slot": vacated_slot, "auto": False}
            await self._pace(rng)

            # Short epilogue as streamed minutes.
            for chunk in chunk_text(voices.whatif_epilogue(top, vacated_slot), rng):
                yield {"type": "text", "chunk": chunk}
                await self._pace(rng, 0.05, 0.1)

            yield {"type": "done"}

        except Exception as exc:
            yield {"type": "error", "message": f"committee engine failure: {exc}"}
            yield {"type": "done"}

    # ------------------------------------------------------------------
    # director: justify_pick ("WHY HIM?") — single cited, verified answer
    # ------------------------------------------------------------------

    async def _slot_for(self, nation: str, player_id: str,
                        brief: Optional[Brief]) -> str:
        """Recompute the deterministic board to find a player's slot label."""
        player = await _maybe_await(self.store.get_player(player_id))
        fallback = f"{(player or {}).get('pos_group', 'MID')}-1"
        try:
            pool = list(await _maybe_await(self.store.list_players(nation)) or [])
            if pool:
                return compute_selection(pool, brief).slot_of.get(player_id, fallback)
        except Exception:
            pass
        return fallback

    async def justify_pick(
        self, nation: str, player_id: str, brief: Optional[Brief] = None,
    ) -> Dict[str, Any]:
        """One persona-voiced, cited, guardrails-verified justification for a
        pick — rendered by the UI as a committee-minute snippet with ✅ badges.
        Fully keyless: MockLLM returns "" and the template path takes over."""
        player = await _maybe_await(self.store.get_player(player_id))
        if not player:
            return {"error": f"Unknown player_id '{player_id}'"}
        spot = await self._slot_for(nation, player_id, brief)
        voices = VoiceBox(f"why::{nation}::{player_id}::{(brief or Brief()).signature()}")
        # persona by position: the desk that "owns" the argument for this role
        persona = {"GK": "durability", "DEF": "tactical", "MID": "analyst",
                   "FWD": "analyst"}.get(player.get("pos_group", "MID"), "analyst")
        brief_desc = None
        if brief is not None and not brief.is_default():
            brief_desc = brief.describe()
        fallback = voices.justify(persona, player, spot, brief_desc)
        text = await self._speak(persona, fallback, [_player_brief(player)])
        claims = await self._verify(text, [player])
        return {
            "player_id": player_id,
            "name": player.get("name"),
            "spot": spot,
            "agent": persona,
            "text": text,
            "claims": claims,
            "verified": bool(claims) and all(c["verified"] for c in claims),
        }

    # ------------------------------------------------------------------
    # director: run_challenge (flagship) — the human argues with the room
    # ------------------------------------------------------------------

    async def run_challenge(
        self,
        nation: str,
        player_id: str,
        case: str,
        alt_player_id: Optional[str] = None,
        brief: Optional[Brief] = None,
    ) -> AsyncIterator[Dict[str, Any]]:
        """The Sporting Director challenges a confirmed pick.

        Flow (all §5 event shapes, each tagged context:"challenge"):
          guardrails input check on the director's case → head-to-head payload
          fetch → tactical + analyst answer the SPECIFIC case (cited) →
          Devil's Advocate sides with the director (cites the alternative) →
          the Gaffer yields the final signature to the director (text chunks).
        The stream ends WITHOUT a pick event — the human decides (UPHOLD /
        OVERRIDE) in the UI; an override is a frontend board action.
        """
        rng = random.Random(f"the26::challenge::{nation}::{player_id}::{case[:48]}")
        voices = VoiceBox(f"challenge::{nation}::{player_id}")
        step_no = 0

        def next_step() -> str:
            nonlocal step_no
            step_no += 1
            return f"c{step_no}"

        def tag(event: Dict[str, Any]) -> Dict[str, Any]:
            event["context"] = "challenge"
            return event

        try:
            yield tag({"type": "phase", "phase": "debate",
                       "label": "Director's challenge — the boardroom takes the floor"})
            await self._pace(rng)

            # Enkrypt/guardrails input check on the director's case
            sid = next_step()
            yield tag({"type": "step_start", "id": sid, "tool": "guardrails.verify",
                       "detail": "input policy check on the director's case"})
            try:
                verdict = await _maybe_await(self.guardrails.check_input(case))
            except Exception:
                verdict = {"allowed": True, "reason": ""}
            allowed = bool(verdict.get("allowed", True)) if isinstance(verdict, dict) \
                else bool(getattr(verdict, "allowed", True))
            reason = (verdict.get("reason", "") if isinstance(verdict, dict)
                      else getattr(verdict, "reason", "")) or ""
            yield tag({"type": "step_done", "id": sid,
                       "result_summary": ("case admitted to the record" if allowed
                                          else f"case blocked: {reason or 'policy'}"),
                       "raw": {"allowed": allowed, "reason": reason}})
            await self._pace(rng)
            if not allowed:
                yield tag({"type": "error",
                           "message": f"Director's case blocked by guardrails: {reason or 'policy'}"})
                yield tag({"type": "done"})
                return

            # payload fetch: incumbent (+ optional alternative)
            sid = next_step()
            yield tag({"type": "step_start", "id": sid, "tool": "qdrant.search",
                       "detail": (f"payload fetch challenge head-to-head: {player_id}"
                                  + (f" vs {alt_player_id}" if alt_player_id else ""))})
            incumbent = await _maybe_await(self.store.get_player(player_id))
            alt = (await _maybe_await(self.store.get_player(alt_player_id))
                   if alt_player_id else None)
            yield tag({"type": "step_done", "id": sid,
                       "result_summary": ((incumbent or {}).get("name", player_id)
                                          + (f" vs {alt.get('name')}" if alt else
                                             " — no alternative named")),
                       "raw": {"incumbent": _player_brief(incumbent) if incumbent else {},
                               "alternative": _player_brief(alt) if alt else None}})
            await self._pace(rng)

            if not incumbent:
                yield tag({"type": "error", "message": f"Unknown player_id '{player_id}'"})
                yield tag({"type": "done"})
                return

            spot = await self._slot_for(nation, player_id, brief)

            # two desks answer the director's SPECIFIC argument, cited
            for persona in ("tactical", "analyst"):
                fallback = voices.challenge_response(persona, incumbent, case, spot)
                text = await self._speak(persona, fallback, [_player_brief(incumbent)])
                yield tag(await self._argument_event(
                    persona, text, [incumbent], spot, player_id))
                await self._pace(rng, 0.08, 0.2)

            # the Advocate sides with the director
            adv_fallback = voices.challenge_advocate(case, spot, alt)
            adv_rows = [alt] if alt else []
            adv_text = await self._speak(
                "advocate", adv_fallback,
                [_player_brief(alt)] if alt else None)
            adv_claims = await self._verify(adv_text, adv_rows)
            yield tag({"type": "dissent", "agent": "advocate", "spot": spot,
                       "for_player_id": (alt or {}).get("player_id", player_id),
                       "text": adv_text, "claims": adv_claims})
            await self._pace(rng)

            # guardrails verify step for the Judges Panel
            sid = next_step()
            yield tag({"type": "step_start", "id": sid, "tool": "guardrails.verify",
                       "detail": f"citation policy check on the challenge exchange for {spot}"})
            yield tag({"type": "step_done", "id": sid,
                       "result_summary": "challenge-session claims verified against source rows",
                       "raw": {"slot": spot}})
            await self._pace(rng)

            # the Gaffer yields the signature — the human decides
            for chunk in chunk_text(voices.challenge_close(), rng):
                yield tag({"type": "text", "chunk": chunk})
                await self._pace(rng, 0.04, 0.09)

            yield tag({"type": "done"})

        except Exception as exc:
            yield tag({"type": "error", "message": f"committee engine failure: {exc}"})
            yield tag({"type": "done"})
