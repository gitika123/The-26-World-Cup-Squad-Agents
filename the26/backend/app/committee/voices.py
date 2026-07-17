"""Persona voices for The 26 committee — template argument generator.

Used whenever the injected LLM provider returns empty text (the keyless
MockLLM path). Each persona has a pool of 6+ sentence templates with
varied structure, drawn with an RNG seeded per nation so a given run is
reproducible but different nations read differently.

Every statistic that appears in generated text is rendered through
`cited()`, which appends a `[[cite:player_id.path=value]]` marker whose
value is read directly from the player payload — so the guardrails
citation check always has something real to verify and can never catch
the template path inventing a number.

Personas (SPEC.md §3):
  gaffer      — The Gaffer, chair; measured, decisive.
  tactical    — Tactical Scout; system fit, style vocabulary.
  analyst     — Data Analyst; numbers-first, percentile talk.
  durability  — Durability Scout; minutes, availability, fatigue.
  advocate    — Devil's Advocate; combative, champions the snub.
"""

from __future__ import annotations

import random
from typing import Any, Dict, List, Optional

Player = Dict[str, Any]

PERSONA_NAMES: Dict[str, str] = {
    "gaffer": "The Gaffer",
    "tactical": "Tactical Scout",
    "analyst": "Data Analyst",
    "durability": "Durability Scout",
    "advocate": "Devil's Advocate",
}

POS_GROUP_LABEL = {"GK": "goalkeeping", "DEF": "defensive", "MID": "midfield", "FWD": "forward"}


# --------------------------------------------------------------------------
# Citation helpers
# --------------------------------------------------------------------------

def get_path(row: Dict[str, Any], path: str) -> Any:
    """Walk a dotted path ('per90.goals', 'history.2024-25.minutes')."""
    node: Any = row
    for part in path.split("."):
        if not isinstance(node, dict) or part not in node:
            raise KeyError(path)
        node = node[part]
    return node


def has_path(row: Dict[str, Any], path: str) -> bool:
    try:
        get_path(row, path)
        return True
    except KeyError:
        return False


def format_value(v: Any) -> str:
    """Canonical text form of a stat — must round-trip through guardrails."""
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, int):
        return str(v)
    if isinstance(v, float):
        return f"{v:g}"
    return str(v)


def cited(player: Player, path: str) -> str:
    """'0.41 [[cite:usa-0001.per90.goals=0.41]]' — value straight from data."""
    value = format_value(get_path(player, path))
    return f"{value} [[cite:{player['player_id']}.{path}={value}]]"


def ordinal(n: Any) -> str:
    n = int(n)
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


def pct_cited(player: Player, key: str, label: str) -> Optional[str]:
    """'92nd-percentile xG [[cite:pid.percentiles.xg=92]]' phrasing."""
    path = f"percentiles.{key}"
    if not has_path(player, path):
        return None
    value = format_value(get_path(player, path))
    return f"{ordinal(value)}-percentile {label} [[cite:{player['player_id']}.{path}={value}]]"


# --------------------------------------------------------------------------
# Stat phrase pools — persona-specific, position-aware, always cited
# --------------------------------------------------------------------------

# Which percentile/per90 keys are actually credible talking points per group,
# so the Analyst never praises a centre-back's "finishing percentile".
RELEVANT_KEYS: Dict[str, List[str]] = {
    "FWD": ["goals", "xg", "assists", "xa", "key_passes", "prog_carries"],
    "MID": ["key_passes", "xa", "assists", "prog_carries", "tackles",
            "press_regains", "xg", "goals"],
    "DEF": ["tackles", "press_regains", "prog_carries", "key_passes"],
    "GK": [],
}

STAT_LABELS: Dict[str, str] = {
    "goals": "goal output", "assists": "creation", "xg": "xG", "xa": "xA",
    "key_passes": "chance creation", "prog_carries": "ball progression",
    "tackles": "tackling", "press_regains": "pressing",
}


def _phrases_tactical(p: Player) -> List[str]:
    out: List[str] = []
    if p.get("pos_group") == "GK":
        for path, phrase in [
            ("stats.saves", "{v} saves behind an aggressive line"),
            ("stats.clean_sheets", "{v} clean sheets sweeping high"),
            ("minutes", "{v} minutes commanding the box"),
        ]:
            if has_path(p, path):
                out.append(phrase.format(v=cited(p, path)))
        return out
    relevant = RELEVANT_KEYS.get(p.get("pos_group", "MID"), RELEVANT_KEYS["MID"])
    for key, path, phrase in [
        ("prog_carries", "per90.prog_carries", "{v} progressive carries per 90"),
        ("key_passes", "per90.key_passes", "{v} key passes per 90"),
        ("press_regains", "per90.press_regains", "{v} press regains per 90"),
        ("tackles", "per90.tackles", "{v} tackles per 90"),
        ("xa", "per90.xa", "{v} expected assists per 90"),
        ("prog_carries", "stats.prog_carries", "{v} progressive carries on the season"),
    ]:
        if key in relevant and has_path(p, path):
            out.append(phrase.format(v=cited(p, path)))
    return out


def _phrases_analyst(p: Player) -> List[str]:
    out: List[str] = []
    if p.get("pos_group") == "GK":
        for path, phrase in [
            ("stats.saves", "{v} saves logged"),
            ("stats.clean_sheets", "{v} clean sheets"),
            ("minutes", "{v} league minutes"),
        ]:
            if has_path(p, path):
                out.append(phrase.format(v=cited(p, path)))
        return out
    relevant = RELEVANT_KEYS.get(p.get("pos_group", "MID"), RELEVANT_KEYS["MID"])
    pct = p.get("percentiles", {}) or {}
    # Lead with the player's strongest credible percentiles — an argument
    # in favour should never quote his weakest number as praise.
    best_keys = sorted(
        (k for k in relevant if k in pct),
        key=lambda k: -float(pct[k] or 0),
    )[:4]
    for key in best_keys:
        phrase = pct_cited(p, key, STAT_LABELS.get(key, key))
        if phrase:
            out.append(phrase)
    for key, path, phrase in [
        ("xg", "per90.xg", "{v} xG per 90"),
        ("xa", "per90.xa", "{v} xA per 90"),
        ("goals", "stats.goals", "{v} goals this season"),
        ("assists", "stats.assists", "{v} assists this season"),
        ("tackles", "per90.tackles", "{v} tackles per 90"),
        ("press_regains", "per90.press_regains", "{v} press regains per 90"),
    ]:
        if key in relevant and has_path(p, path):
            out.append(phrase.format(v=cited(p, path)))
    return out


def _phrases_durability(p: Player) -> List[str]:
    out: List[str] = []
    for path, phrase in [
        ("minutes", "{v} minutes banked this season"),
        ("age", "age {v}"),
    ]:
        if has_path(p, path):
            out.append(phrase.format(v=cited(p, path)))
    history = p.get("history", {}) or {}
    for season in sorted(history.keys(), reverse=True):
        path = f"history.{season}.minutes"
        if has_path(p, path):
            out.append(f"{cited(p, path)} minutes across {season}")
            break
    return out


def _phrases_advocate(p: Player) -> List[str]:
    """Lead with the snub's best credible percentile, then hard numbers."""
    if p.get("pos_group") == "GK":
        return _phrases_tactical(p) or _phrases_durability(p)
    out: List[str] = []
    pct = p.get("percentiles", {}) or {}
    relevant = RELEVANT_KEYS.get(p.get("pos_group", "MID"), RELEVANT_KEYS["MID"])
    best = sorted(
        ((k, v) for k, v in pct.items() if k in relevant),
        key=lambda kv: -float(kv[1] or 0),
    )[:3]
    for key, _ in best:
        phrase = pct_cited(p, key, STAT_LABELS.get(key, key))
        if phrase:
            out.append(phrase)
    out.extend(_phrases_tactical(p)[:2])
    if not out:
        out = _phrases_durability(p)
    return out


PHRASES = {
    "tactical": _phrases_tactical,
    "analyst": _phrases_analyst,
    "durability": _phrases_durability,
    "advocate": _phrases_advocate,
    "gaffer": _phrases_analyst,
}


# --------------------------------------------------------------------------
# Template pools (>= 6 per persona, varied sentence structures)
# --------------------------------------------------------------------------

WELCOME_TEMPLATES: Dict[str, List[str]] = {
    "gaffer": [
        "Right — this committee is now in session. Twenty-six names for {nation}, and every one of them will be earned in this room, not assumed.",
        "Gentlemen, the {nation} squad sheet is blank and the plane leaves whether we agree or not. Clear cases go through fast; the marginal calls we argue properly.",
        "Order, please. Our brief today: settle the {nation} twenty-six. I want evidence, not reputations — and I will record every dissent in the minutes.",
        "Welcome back to the war room. {nation} expects a defensible squad, so we work the data, we hear the objections, and then I rule.",
        "Let's convene. The {nation} pool is deep enough to hurt somebody's feelings today — our job is to make sure the ones we hurt are the right ones.",
        "This is the final selection meeting for {nation}. Fast-track the obvious, fight over the margins, and nobody leaves until the sheet is signed.",
    ],
    "tactical": [
        "Tactical desk ready, boss. I've mapped the whole {nation} pool against our shape — I'll flag anyone who doesn't fit the system, whatever their name is.",
        "System first, stars second. I've watched the pressing patterns all season and I'm ready to argue fit for every {nation} shirt.",
        "The blueprint is on the table: how we press, how we build, who carries. I'll judge every {nation} candidate against it.",
        "Ready on style profiles. If a player can't execute our game model, I'll say so today — that's what this desk is for.",
        "I've got the tactical dossiers open. {nation}'s system asks specific questions, and I'll tell you which players actually answer them.",
        "Formation fit is my only loyalty in this room. Let's see who serves the {nation} structure and who just decorates it.",
    ],
    "analyst": [
        "Data desk online. Percentiles are normalised within position groups across the {nation} pool — I'll quote the numbers exactly as they sit in the rows.",
        "Every claim I make today comes verbatim from the dataset — three seasons deep on the whole {nation} pool. No vibes at this desk.",
        "The models are refreshed and the {nation} percentile boards are up. When I cite a figure, you can check it against the source row.",
        "Numbers first. I've ranked the full {nation} pool on weighted output — happy to defend every decimal in the minutes.",
        "Spreadsheets loaded, biases parked. The {nation} data will do the talking and I'll just read it out accurately.",
        "Analytics ready. If the eye test and my numbers disagree on a {nation} player, I'd like the room to hear both.",
    ],
    "durability": [
        "Medical and workload desk here. I've reviewed minutes, fatigue and flags across the {nation} pool — availability wins tournaments as much as talent.",
        "Fitness report is compiled. Anyone in the {nation} pool carrying a risk gets flagged before we ink their name.",
        "I'll be watching the odometer today — accumulated minutes, congested calendars, recovery windows. A brilliant player who can't last the group stage helps nobody.",
        "Availability board is up for {nation}. Greens fly, ambers get a caveat, reds don't get on the plane. Simple as that.",
        "Workload data is in front of me. I'll make sure this {nation} squad can survive seven matches, not just look good in one.",
        "The physio files are open. Every {nation} pick today gets a durability read before the Gaffer signs anything.",
    ],
    "advocate": [
        "And I'm here to make this uncomfortable. For every marginal {nation} call, I'll put the best snubbed name on the table and make you argue past him.",
        "Someone has to speak for the players this room is about to leave at home. For {nation}, that someone is me.",
        "Consider me the appeal court. Every borderline {nation} decision gets challenged — if your pick survives me, he deserves the shirt.",
        "I've already got my list of {nation} names you lot are about to wrongly cut. Looking forward to it.",
        "My mandate is dissent. When the committee gets comfortable on a {nation} call, I get loud.",
        "Fair warning: the easy consensus dies at this desk. {nation}'s snubs will get their hearing today.",
    ],
}

ARGUMENT_TEMPLATES: Dict[str, List[str]] = {
    "tactical": [
        "In the shape we want to play, {name} slots straight in at {spot} — {s1} is exactly the profile this {group_label} line needs.",
        "{name} gives the system what it asks for: {s1}, with {s2} layered on top. That's not a luxury pick, that's a structural fit.",
        "Watch {club} any week this season and you see it — {s1}. {name} solves a tactical problem for us, not just a talent question.",
        "I care about fit before flair, and {name} passes the brief: {s1}. Very few in this pool do that job inside our shape.",
        "Our game model only works if the {group_label} unit sustains it, and {name} does — {s2}. Add {s1} and the case writes itself.",
        "{name} is the connective tissue at {spot}: {s1} keeps us on the front foot, and {s2} keeps the structure honest.",
        "Style match is near-perfect here. What {name} shows at {club} — {s1} — translates directly to tournament football.",
    ],
    "analyst": [
        "The numbers are unambiguous on {name}: {s1}, alongside {s2}. Within this position group that's a top-of-board profile.",
        "Strip out the reputation and look at the row: {name} posts {s1}. Pair it with {s2} and the model has him clearly inside the {spot} line.",
        "{name}'s output holds up under every cut of the data — {s1}, and {s2} behind it. I can defend this pick in the minutes.",
        "My board has {name} above the field for {spot} on weighted output: {s1}. The supporting signal, {s2}, points the same way.",
        "Statistically, this is not close. {name} delivers {s1}; the secondary metric, {s2}, confirms it isn't noise.",
        "On three seasons of data, {name} trends up, not down — this term it's {s1} plus {s2}. That's what sustainable form looks like.",
        "If we trust the dataset — and it's the same dataset for everyone — {name} earns {spot}: {s1}, corroborated by {s2}.",
    ],
    "durability": [
        "From the workload desk, {name} is a green light: {s1}, no red flags in the file. He'll last the tournament, which is half the pick.",
        "Availability is the quiet stat, and {name} owns it — {s1}. You can plan a whole group stage around that reliability.",
        "{name}'s engine checks out: {s1}, with {s2} in the ledger. No fatigue markers that worry me for {spot}.",
        "I've stress-tested the calendar for {name} and it holds: {s1}. That's a body you can trust in a seven-game window.",
        "Fitness file on {name} reads clean — {s1}. For a spot like {spot}, I'll take proven availability over upside every time.",
        "Load management won't be an issue here: {name} shows {s1} and {s2} behind it. Medical desk signs off.",
        "The physio data likes {name}: {s1}. When the squad thins out in week three, that durability becomes selection gold.",
    ],
    "gaffer": [
        "For the chair's own notes on {name}: {s1}. I've heard the desks, and the evidence sits with him.",
        "I've weighed it. {name} carries the day — {s1} is the line I'll quote when the press ask.",
        "The committee has done its job on {name}: {s1}. That settles it for me.",
        "On balance, {name} it is — {s1} tipped the scale, and the room knows it.",
        "My ruling rests on the evidence: {name} shows {s1}, and no counter-case moved me off it.",
        "Decision taken. {name} gets the shirt; {s1} is the number that made the difference.",
    ],
}

DISSENT_TEMPLATES: List[str] = [
    "Objection for the record. You're mailing {incumbent} the shirt while {snub} sits on {s1} — explain that to the supporters, because the data won't. I want my dissent minuted.",
    "Hold on. {snub} has out-performed half this room's favourites — {s1} — and he's going home so {incumbent} can feel safe? That's reputation picking, not selection.",
    "The case for {snub} is sitting right there: {s1}. If we're serious about evidence over comfort, {spot} is his, not {incumbent}'s. Minute my objection.",
    "I'll say what nobody else will: {incumbent} is the safe wrong answer. {snub} brings {s1}, and this committee is choosing to look away. Recorded dissent, please.",
    "You want the snub's file? {snub}: {s1}. That profile doesn't just belong in the conversation for {spot} — it wins it. I dissent.",
    "This is exactly the marginal call we exist to get right, and we're getting it wrong. {snub} offers {s1}; {incumbent} offers familiarity. Note my objection in full.",
    "For the minutes: {snub} was the braver, better pick for {spot} — {s1} says so. The committee chose comfort. I want that sentence kept in.",
]

RATIONALE_TEMPLATES: List[str] = [
    "Both cases were heard in full. {winner} takes {spot} — the balance of tactical fit, output and availability sits with him. {loser}'s claim was real and the Advocate's dissent is recorded in the minutes.",
    "Ruling: {winner} at {spot}. The committee's evidence carried more weight than the counter-case, though {loser} pushed this to the wire. Dissent noted and logged.",
    "I've made the call — {winner} gets the shirt at {spot}. It was the tightest margin on today's sheet, and {loser}'s name goes into the minutes with the dissent attached.",
    "{spot} is settled: {winner}. Fine margins, honestly argued. {loser} stays on standby and the objection stands in the record.",
    "The chair rules for {winner} at {spot}. {loser} loses out on the smallest of gaps — the dissent is recorded, as it should be.",
    "Final word on {spot}: {winner}. The room made me work for this one; {loser}'s case and the Advocate's objection are both minuted.",
]

RATIONALE_UPSET_TEMPLATES: List[str] = [
    "The Advocate wins one. {winner} takes {spot} over the provisional pick — the counter-case was simply better evidence. {loser} misses out; the original recommendation is minuted as the dissenting view.",
    "I'm overturning the board: {winner} at {spot}. The dissent held up under scrutiny and {loser} could not. Both arguments go in the record.",
    "Against the room's first instinct, the shirt goes to {winner}. On this margin the snub's case was stronger, and {loser} makes way. Dissent — mine included — recorded.",
]

# --- what-if flow --------------------------------------------------------

WHATIF_RULEOUT_TEMPLATES: List[str] = [
    "Red flag from the medical room: {name} is out of the tournament — the {spot} shirt is vacated as of now. For context, we're losing {s1}; that's the hole we have to fill.",
    "Confirmed from the physio desk: {name} won't recover in time. Strike him from {spot}. The squad loses {s1}, so the replacement brief is specific.",
    "Availability update, and it's the bad kind — {name} is ruled out. {spot} reopens. We're replacing {s1}; keep that in front of you while we vote.",
    "The scan results are in and {name} is done for the summer. {spot} is vacant. What walks out the door with him: {s1}.",
]

WHATIF_TACTICAL_TEMPLATES: List[str] = [
    "Like-for-like matters here. {name} is the closest stylistic clone in the pool — {s1} — so the system barely feels the change at {spot}.",
    "Of the three on the recommend list, {name} disrupts the shape least: {s1}. We don't redesign the plan mid-tournament; we re-cast the role.",
    "My style vectors say {name}. He replicates the vacated profile — {s1} — which is exactly what an emergency call-up must do.",
    "Tactically the answer is {name}: {s1} maps almost one-to-one onto the man we lost. The other candidates force compromises we don't need.",
]

WHATIF_ANALYST_TEMPLATES: List[str] = [
    "The replacement board agrees: {name} leads on weighted output — {s1}, with {s2} in support. On numbers alone he's the call.",
    "Run the model over all three candidates and {name} comes out on top: {s1}. The gap to the next name is real, not rounding.",
    "Data check on the shortlist: {name} posts {s1} and backs it with {s2}. That's tournament-ready output on short notice.",
    "For {spot}, the rows favour {name}: {s1}. The alternative profiles trail on the metrics that decide this role.",
]

WHATIF_DISSENT_TEMPLATES: List[str] = [
    "Before this gets rubber-stamped: {snub} deserves a real look — {s1}. A crisis call-up should be the best player, not just the most similar one. Dissent recorded.",
    "Too quick, all of you. {snub} offers {s1} — that's an upgrade path, not a like-for-like patch. If we ignore it, minute my objection.",
    "I'll champion the second name: {snub}, on {s1}. Similarity is a lazy tiebreaker when the output says otherwise. Noted dissent.",
    "The room is sleepwalking to the obvious swap. {snub} brings {s1} and nobody has argued against it — because they can't. I dissent.",
]

WHATIF_RATIONALE_TEMPLATES: List[str] = [
    "Emergency session closed: {winner} steps into {spot}. Closest fit, strongest available case, and the medical desk clears him. The Advocate's alternative is minuted.",
    "The re-vote is settled — {winner} takes the vacated {spot} shirt. The committee moved fast without cutting corners; dissent recorded as always.",
    "{winner} gets the call for {spot}. In a forced change you protect the system first, and he does that best. Objection noted in the record.",
    "Decision: {winner} replaces the injured man at {spot}. The shortlist was strong, the ruling still clear. Dissent logged.",
]

# --- director flows (brief / opponent / why-him / challenge) --------------

BRIEF_NOTE_TEMPLATES: List[str] = [
    "One more thing before the sheet opens. The Sporting Director's brief is on the table: {brief_desc}. Every marginal call today gets weighed against that instruction.",
    "The federation's brief has been signed upstairs — {brief_desc}. The desks will score accordingly and I'll reference it when I rule.",
    "Noted for the minutes: the Director wants {brief_desc}. That is the lens for every contested spot on today's sheet.",
    "Before we convene proper — the selection brief reads: {brief_desc}. If your argument ignores it, expect the chair to remind you.",
]

OPPONENT_ANNOUNCE_TEMPLATES: List[str] = [
    "And the fixture context: we are preparing for {opponent}. The scouting desk has pulled their pool — we select this squad to beat THEM, not to win a popularity vote.",
    "This is not an abstract selection. {opponent} are on the other side of the draw sheet, and their threat profile is already pinned to the board.",
    "Mark it in the minutes: opponent {opponent}. Every pick today answers a question they will ask us on the night.",
    "The brief names the enemy — {opponent}. We've scouted their pool; counter-selection is in effect.",
]

THREAT_SUMMARY_TEMPLATES: List[str] = [
    "Scouting read on {opponent}: their danger is {axis_label}. {threat_name} headlines it — {s1}. Our board weights shift to answer that.",
    "The {opponent} file is open. Biggest flag: {axis_label}, led by {threat_name} at {s1}. Selection math has been counter-weighted accordingly.",
    "{opponent}'s profile says {axis_label}. Exhibit A is {threat_name} — {s1}. We pick the twenty-six that blunts exactly that.",
]

THREAT_ARGUMENT_TEMPLATES: List[str] = [
    "Remember who we're facing. {opponent}'s attack runs through {threat_name} — {t1} — and {name} is the profile that meets it: {s1}.",
    "Set this pick against the {opponent} file: {threat_name} brings {t1}. {name} answers with {s1} — that's counter-selection, not sentiment.",
    "For {spot}, think about {threat_name} on the other side — {t1}. {name} gives us the antidote: {s1}.",
    "The {opponent} threat board says {threat_name}: {t1}. I want {name} in that channel — {s1} is precisely the cover we need.",
]

JUSTIFY_TEMPLATES: Dict[str, List[str]] = {
    "tactical": [
        "Why {name}? Because the system demands it. {s1}, with {s2} underneath — inside our shape that profile is irreplaceable at {spot}.",
        "The tactical case for {name} is simple: {s1}. Add {s2} and he answers the exact question our game model asks at {spot}.",
        "{name} was picked for fit, not fame. {s1} carries the structure; {s2} keeps it honest. That is the whole argument.",
    ],
    "analyst": [
        "The row justifies {name} on its own: {s1}, corroborated by {s2}. Weighted for the current brief, he clears the {spot} line with margin.",
        "Why {name}? Read the data: {s1}. The supporting signal — {s2} — points the same way. The model had him in, and the committee agreed.",
        "{name}'s selection is arithmetic, not opinion: {s1} plus {s2} under the brief's weighting. I can defend every decimal.",
    ],
    "durability": [
        "{name} is on the plane because he'll still be standing in week three: {s1}, with {s2} behind it. Availability is the quiet half of every pick.",
        "The medical ledger justifies {name}: {s1}. Pair that with {s2} and you have a body built for seven matches, which is what {spot} requires.",
    ],
}

CHALLENGE_RESPONSE_TEMPLATES: Dict[str, List[str]] = {
    "tactical": [
        "Director, I hear you — \u201c{case}\u201d — but the shape disagrees. {name} holds {spot} because {s1}; take that out and the structure pays for it.",
        "On your point, \u201c{case}\u201d: fair challenge, wrong conclusion. {name} gives the system {s1}, and no alternative replicates that inside our shape.",
        "You said \u201c{case}\u201d. I've walked that road on the tactics board — it ends with {name}, because {s1} is what the role actually demands.",
    ],
    "analyst": [
        "Respectfully, Director — \u201c{case}\u201d doesn't survive the data. {name} posts {s1} with {s2} in support; the row is on the committee's side.",
        "I re-ran the numbers against your case — \u201c{case}\u201d. The board still reads {name}: {s1}. The gap is real, not rounding.",
        "Your challenge (\u201c{case}\u201d) is exactly the scrutiny we want, but {name}'s line holds: {s1}, corroborated by {s2}.",
    ],
}

CHALLENGE_ADVOCATE_TEMPLATES: List[str] = [
    "Finally, someone upstairs with a spine. The Director's case — \u201c{case}\u201d — is the argument I've been making all session. {alt_clause} The committee should be nervous.",
    "For the record: I side with the Director. \u201c{case}\u201d is evidence-led dissent, and {alt_clause} If this room overrules it, that's comfort talking, not data.",
    "The Director said \u201c{case}\u201d, and the desks are scrambling because it lands. {alt_clause} My dissent stands with the boardroom on this one.",
]

CHALLENGE_ALT_CLAUSE_TEMPLATES: List[str] = [
    "{alt_name} is sitting right there — {a1} — and nobody at this table has beaten that number.",
    "The alternative, {alt_name}, brings {a1}; that is not a downgrade, whatever the desks claim.",
]

CHALLENGE_NO_ALT_CLAUSE: List[str] = [
    "The incumbent's case has more reputation than proof in it.",
    "The committee's answer so far is seniority, and seniority doesn't press or pass.",
]

CHALLENGE_CLOSE_TEMPLATES: List[str] = [
    "The desks have answered and the Advocate has sided with the boardroom. This is a selection committee, not a senate — the Sporting Director holds the final signature. Your call: uphold the committee, or override and own it in the minutes.",
    "Arguments heard, dissent recorded. On a challenge from the boardroom the chair yields the pen: uphold the committee's name, Director, or write your own. Either way, the minutes will show who decided.",
    "The committee stands by its pick; the Advocate stands with you. The signature line is yours, Director — uphold, or override and the board changes tonight.",
]

WHATIF_EPILOGUE_TEMPLATES: List[str] = [
    "The committee reconvened under protest from the fixture list, reviewed three like-for-like candidates, and restored the squad to twenty-six. {winner} answers the emergency at {spot}; the dissent stands in the appendix. The plane remains on schedule.",
    "Minutes, supplementary session: one enforced change, three candidates heard, one dissent recorded. {winner} inherits {spot} and the squad sheet is whole again at twenty-six. The committee wishes the injured man a full recovery.",
    "So ends the emergency sitting. {winner} takes {spot}, selected for fit, form and availability in that order. One objection is preserved in the record — as every honest selection should have.",
]


# --------------------------------------------------------------------------
# VoiceBox — seeded, stateful phrase picker
# --------------------------------------------------------------------------

class VoiceBox:
    """Draws persona lines from the pools with a seeded RNG.

    Avoids immediate template repetition per persona so consecutive
    arguments read naturally rather than robotically.
    """

    def __init__(self, seed: str):
        self.rng = random.Random(f"the26::{seed}")
        self._last_used: Dict[str, int] = {}

    # -- internals --------------------------------------------------------

    def _pick(self, key: str, pool: List[str]) -> str:
        """Random choice avoiding the previous index for this pool key."""
        if len(pool) == 1:
            return pool[0]
        while True:
            idx = self.rng.randrange(len(pool))
            if idx != self._last_used.get(key):
                self._last_used[key] = idx
                return pool[idx]

    def _stats(self, persona: str, player: Player, n: int = 2) -> List[str]:
        phrases = PHRASES[persona](player)
        if not phrases:
            return ["a profile the data desk is still compiling"] * n
        picked = self.rng.sample(phrases, k=min(n, len(phrases)))
        while len(picked) < n:
            picked.append(picked[-1])
        return picked

    def _fill(self, template: str, player: Player, spot: Optional[str],
              persona: str, **extra: str) -> str:
        s1, s2 = self._stats(persona, player, 2)
        return template.format(
            name=player.get("name", "the player"),
            club=player.get("club", "his club"),
            position=player.get("position", ""),
            group_label=POS_GROUP_LABEL.get(player.get("pos_group", ""), "unit"),
            spot=spot or "the squad",
            s1=s1,
            s2=s2,
            **extra,
        )

    # -- public voice API ---------------------------------------------------

    def welcome(self, persona: str, nation: str) -> str:
        return self._pick(f"welcome:{persona}", WELCOME_TEMPLATES[persona]).format(nation=nation)

    def argument(self, persona: str, player: Player, spot: str) -> str:
        template = self._pick(f"arg:{persona}", ARGUMENT_TEMPLATES[persona])
        return self._fill(template, player, spot, persona)

    def dissent(self, snub: Player, incumbent: Player, spot: str) -> str:
        template = self._pick("dissent", DISSENT_TEMPLATES)
        return self._fill(
            template, snub, spot, "advocate",
            snub=snub.get("name", "the snub"),
            incumbent=incumbent.get("name", "the pick"),
        )

    def rationale(self, winner: Player, loser: Player, spot: str, upset: bool) -> str:
        pool = RATIONALE_UPSET_TEMPLATES if upset else RATIONALE_TEMPLATES
        return self._pick("rationale", pool).format(
            winner=winner.get("name", "the pick"),
            loser=loser.get("name", "the alternative"),
            spot=spot,
        )

    def ruled_out_note(self, player: Player) -> str:
        """Durability Scout flags an availability='out' exclusion (selection)."""
        note = (player.get("availability", {}) or {}).get("note", "") or "medical red flag"
        minutes = cited(player, "minutes") if has_path(player, "minutes") else "limited minutes"
        pool = [
            "Before we fill the board: {name} is unavailable — {note}. He'd banked {minutes} minutes this season, but the medical desk rules him out. Strike him from the pool.",
            "One name comes off before we start. {name} ({note}) is a red on my board despite {minutes} minutes played. He cannot be selected.",
            "Availability ruling: {name} is out — {note}. The {minutes} minutes in his file don't matter if he can't board the plane. Removed from consideration.",
            "Flagging the obvious early: {name} misses the tournament ({note}). {minutes} minutes this season, zero available in the summer. Out of the pool.",
        ]
        return self._pick("ruledout", pool).format(
            name=player.get("name", "the player"), note=note, minutes=minutes,
        )

    def doubt_note(self, player: Player) -> str:
        note = (player.get("availability", {}) or {}).get("note", "") or "fitness doubt"
        return (
            f"{player.get('name')} travels with an amber flag ({note}) — "
            f"selected on merit, monitored daily"
        )

    # -- what-if voices ----------------------------------------------------

    def whatif_ruleout(self, player: Player, spot: str) -> str:
        template = self._pick("wi:ruleout", WHATIF_RULEOUT_TEMPLATES)
        return self._fill(template, player, spot, "durability")

    def whatif_tactical(self, candidate: Player, spot: str) -> str:
        template = self._pick("wi:tac", WHATIF_TACTICAL_TEMPLATES)
        return self._fill(template, candidate, spot, "tactical")

    def whatif_analyst(self, candidate: Player, spot: str) -> str:
        template = self._pick("wi:ana", WHATIF_ANALYST_TEMPLATES)
        return self._fill(template, candidate, spot, "analyst")

    def whatif_dissent(self, snub: Player, spot: str) -> str:
        template = self._pick("wi:dis", WHATIF_DISSENT_TEMPLATES)
        return self._fill(template, snub, spot, "advocate", snub=snub.get("name", "the alternative"))

    def whatif_rationale(self, winner: Player, spot: str) -> str:
        return self._pick("wi:rat", WHATIF_RATIONALE_TEMPLATES).format(
            winner=winner.get("name", "the replacement"), spot=spot,
        )

    def whatif_epilogue(self, winner: Player, spot: str) -> str:
        return self._pick("wi:epi", WHATIF_EPILOGUE_TEMPLATES).format(
            winner=winner.get("name", "the replacement"), spot=spot,
        )

    # -- director voices (brief / opponent / why-him / challenge) -----------

    def brief_note(self, brief_desc: str) -> str:
        """Gaffer acknowledges the Sporting Director's brief at convening."""
        return self._pick("brief", BRIEF_NOTE_TEMPLATES).format(brief_desc=brief_desc)

    def opponent_announce(self, opponent: str) -> str:
        """Gaffer announces the fixture context (PREPARING FOR {opponent})."""
        return self._pick("opp:ann", OPPONENT_ANNOUNCE_TEMPLATES).format(opponent=opponent)

    def threat_summary(self, opponent: str, axis_label: str, threat_player: Player,
                       threat_key: str) -> str:
        """Tactical Scout reads the opponent threat profile, citing a real row."""
        path = f"per90.{threat_key}"
        if has_path(threat_player, path):
            s1 = f"{cited(threat_player, path)} {STAT_LABELS.get(threat_key, threat_key)} per 90"
        else:
            s1 = pct_cited(threat_player, threat_key, STAT_LABELS.get(threat_key, threat_key)) \
                or "a profile the scouting desk flagged"
        return self._pick("opp:sum", THREAT_SUMMARY_TEMPLATES).format(
            opponent=opponent, axis_label=axis_label,
            threat_name=threat_player.get("name", "their key man"), s1=s1,
        )

    def threat_argument(self, our_player: Player, threat_player: Player,
                        opponent: str, threat_key: str, spot: str) -> str:
        """Argument that CITES an opponent player and our counter-pick."""
        t_path = f"per90.{threat_key}"
        if has_path(threat_player, t_path):
            t1 = f"{cited(threat_player, t_path)} {STAT_LABELS.get(threat_key, threat_key)} per 90"
        else:
            t1 = pct_cited(threat_player, threat_key, STAT_LABELS.get(threat_key, threat_key)) \
                or "an elite scouting grade"
        template = self._pick("opp:arg", THREAT_ARGUMENT_TEMPLATES)
        s1, _ = self._stats("tactical", our_player, 2)
        return template.format(
            opponent=opponent,
            threat_name=threat_player.get("name", "their key man"),
            t1=t1,
            name=our_player.get("name", "our pick"),
            s1=s1,
            spot=spot,
        )

    def justify(self, persona: str, player: Player, spot: str,
                brief_desc: Optional[str] = None) -> str:
        """One persona-voiced, cited justification for a confirmed pick."""
        pool = JUSTIFY_TEMPLATES.get(persona, JUSTIFY_TEMPLATES["analyst"])
        text = self._fill(self._pick(f"why:{persona}", pool), player, spot, persona)
        if brief_desc:
            text += f" And it matches the brief on the table — {brief_desc}."
        return text

    @staticmethod
    def _case_snippet(case: str, max_len: int = 110) -> str:
        snippet = " ".join((case or "").split())
        if len(snippet) > max_len:
            snippet = snippet[: max_len - 1].rstrip() + "…"
        return snippet or "the pick doesn't convince me"

    def challenge_response(self, persona: str, incumbent: Player, case: str,
                           spot: str) -> str:
        """A committee desk answers the Director's SPECIFIC argument, cited."""
        pool = CHALLENGE_RESPONSE_TEMPLATES.get(persona, CHALLENGE_RESPONSE_TEMPLATES["analyst"])
        return self._fill(
            self._pick(f"ch:{persona}", pool), incumbent, spot, persona,
            case=self._case_snippet(case),
        )

    def challenge_advocate(self, case: str, spot: str,
                           alt: Optional[Player] = None) -> str:
        """Devil's Advocate sides with the Director (cites the alternative)."""
        if alt is not None:
            a1, _ = self._stats("advocate", alt, 2)
            alt_clause = self._pick("ch:altc", CHALLENGE_ALT_CLAUSE_TEMPLATES).format(
                alt_name=alt.get("name", "the alternative"), a1=a1,
            )
        else:
            alt_clause = self._pick("ch:noalt", CHALLENGE_NO_ALT_CLAUSE)
        return self._pick("ch:adv", CHALLENGE_ADVOCATE_TEMPLATES).format(
            case=self._case_snippet(case), alt_clause=alt_clause, spot=spot,
        )

    def challenge_close(self) -> str:
        """Gaffer hands the signature to the Sporting Director."""
        return self._pick("ch:close", CHALLENGE_CLOSE_TEMPLATES)

    # -- final minutes -------------------------------------------------------

    def committee_minutes(
        self,
        nation: str,
        debates: List[Dict[str, Any]],
        out_players: List[Player],
        doubt_players: List[Player],
    ) -> str:
        """Matchday-program style committee minutes (kept digit-free so no
        uncited statistics ever appear in the verdict stream)."""
        lines: List[str] = []
        lines.append(f"OFFICIAL MINUTES — {nation} World Cup Selection Committee.")
        lines.append(
            self._pick("min:open", [
                "The committee convened in full session and confirms a final squad of twenty-six, agreed on the evidence and signed by the chair.",
                "In full session, with all five desks present, the committee settled the twenty-six and closes the book on this selection window.",
                "The selection sitting is concluded. Twenty-six names stand confirmed, each one argued, checked and defensible to the press.",
            ])
        )
        if debates:
            fights = "; ".join(
                f"{d['spot']}, where {d['winner']['name']} prevailed over {d['loser']['name']}"
                + (" on an overturned recommendation" if d.get("upset") else "")
                for d in debates
            )
            lines.append(
                f"Captains of debate: the contested spots were {fights}. "
                "Each ruling followed full argument from the tactical, data and durability desks."
            )
            dissents = "; ".join(
                f"the Devil's Advocate's case for {d['loser']['name']} at {d['spot']}"
                for d in debates
            )
            lines.append(
                f"Dissents recorded in the appendix: {dissents}. "
                "The committee preserves every objection in full, as policy requires."
            )
        if out_players:
            names = ", ".join(p.get("name", "?") for p in out_players)
            lines.append(
                f"Availability rulings: {names} — unavailable through injury and excluded from consideration on the medical desk's authority."
            )
        if doubt_players:
            flags = "; ".join(self.doubt_note(p) for p in doubt_players)
            lines.append(f"Fitness watch: {flags}.")
        lines.append(
            self._pick("min:close", [
                "The squad is released to the federation press office. This committee stands adjourned — see you at the tournament.",
                "Selection closed, sheet signed, plane booked. The minutes are final and the committee stands adjourned.",
                "So concludes the business of selection. The twenty-six carry the flag; the minutes carry the reasoning. Adjourned.",
            ])
        )
        return "\n".join(lines)


def chunk_text(text: str, rng: random.Random) -> List[str]:
    """Split minutes into 3-6 word chunks for `text` events.

    Newlines are preserved at the end of the chunk that closes a line, so
    the frontend can simply concatenate chunks to reconstruct the text.
    """
    chunks: List[str] = []
    for line in text.split("\n"):
        words = line.split()
        i = 0
        while i < len(words):
            take = rng.randint(3, 6)
            piece = " ".join(words[i:i + take])
            i += take
            chunks.append(piece + (" " if i < len(words) else "\n"))
    return chunks
