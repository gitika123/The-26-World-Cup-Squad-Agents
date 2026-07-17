"""Generate replay fixtures for "The 26" — recorded SSE selection sessions.

Produces fixtures/replay_usa.jsonl and fixtures/replay_england.jsonl, one SSE
event JSON per line, strictly following CONTRACTS.md §5.

Design guarantees (checked by fixtures/validate.py):
  * per90 stats are computed FROM the raw stat counts and minutes, so
    per90[k] == stats[k] / minutes * 90 (rounded to 2dp) — internally consistent.
  * Every [[cite:pid.path=value]] marker is rendered from the SAME player object
    that is emitted in the stream (as a `player` event or inside a `step_done`
    raw payload emitted BEFORE the citing argument), so every claim verifies.
  * Squad shape: exactly 26 fills — GK-1..3, DEF-1..9, MID-1..8, FWD-1..6.
    23 auto picks + 3 debated picks (DEF-9, MID-8, FWD-6).

All stats are SYNTHETIC demo data attached to real player names (see README).
Deterministic: seeded RNG per player, no network, no keys.
"""
from __future__ import annotations

import json
import random
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent

# ---------------------------------------------------------------------------
# Archetype per-90 base rates (plausible, tuned per role)
# order of stat keys everywhere:
STAT_KEYS = ["goals", "assists", "xg", "xa", "key_passes",
             "prog_carries", "tackles", "press_regains"]

BASES = {
    "GK": {"goals": 0.0, "assists": 0.0, "xg": 0.0, "xa": 0.0, "key_passes": 0.05,
           "prog_carries": 0.1, "tackles": 0.05, "press_regains": 0.1},
    "CB": {"goals": 0.04, "assists": 0.02, "xg": 0.05, "xa": 0.02, "key_passes": 0.4,
           "prog_carries": 1.2, "tackles": 1.8, "press_regains": 1.6},
    "FB": {"goals": 0.05, "assists": 0.18, "xg": 0.06, "xa": 0.16, "key_passes": 1.3,
           "prog_carries": 2.6, "tackles": 2.2, "press_regains": 2.0},
    "DM": {"goals": 0.05, "assists": 0.10, "xg": 0.06, "xa": 0.09, "key_passes": 1.0,
           "prog_carries": 1.6, "tackles": 2.6, "press_regains": 2.4},
    "CM": {"goals": 0.15, "assists": 0.18, "xg": 0.14, "xa": 0.16, "key_passes": 1.5,
           "prog_carries": 2.2, "tackles": 1.9, "press_regains": 2.1},
    "AM": {"goals": 0.34, "assists": 0.30, "xg": 0.32, "xa": 0.28, "key_passes": 2.4,
           "prog_carries": 3.0, "tackles": 1.0, "press_regains": 1.5},
    "W":  {"goals": 0.38, "assists": 0.27, "xg": 0.35, "xa": 0.25, "key_passes": 2.1,
           "prog_carries": 3.8, "tackles": 0.8, "press_regains": 1.5},
    "ST": {"goals": 0.55, "assists": 0.15, "xg": 0.58, "xa": 0.12, "key_passes": 1.2,
           "prog_carries": 1.5, "tackles": 0.5, "press_regains": 1.2},
}

# "elite" per-90 reference per pos_group used to derive percentiles
ELITE = {
    "GK":  {"goals": 0.05, "assists": 0.05, "xg": 0.05, "xa": 0.05, "key_passes": 0.3,
            "prog_carries": 0.5, "tackles": 0.2, "press_regains": 0.4},
    "DEF": {"goals": 0.12, "assists": 0.25, "xg": 0.12, "xa": 0.22, "key_passes": 1.8,
            "prog_carries": 3.2, "tackles": 3.0, "press_regains": 2.8},
    "MID": {"goals": 0.45, "assists": 0.40, "xg": 0.42, "xa": 0.36, "key_passes": 3.0,
            "prog_carries": 3.6, "tackles": 3.2, "press_regains": 3.0},
    "FWD": {"goals": 0.75, "assists": 0.40, "xg": 0.75, "xa": 0.35, "key_passes": 2.8,
            "prog_carries": 4.5, "tackles": 1.4, "press_regains": 2.2},
}

POS_GROUP = {"GK": "GK", "CB": "DEF", "FB": "DEF", "DM": "MID", "CM": "MID",
             "AM": "MID", "W": "FWD", "ST": "FWD"}

PROFILE_BITS = {
    "GK": "Commanding shot-stopper. Vocal organizer of the back line",
    "CB": "Front-foot central defender. Wins his duels and steps into midfield",
    "FB": "High-motor fullback. Overlaps relentlessly and defends the channel",
    "DM": "Combative holding midfielder. Screens the back line and recycles possession",
    "CM": "Box-to-box engine. Progresses play through carries and vertical passing",
    "AM": "Creative attacking midfielder. Finds pockets between the lines",
    "W":  "Explosive wide forward. Elite ball carrier who attacks the byline",
    "ST": "Penalty-box striker. Sharp movement across the front line",
}


def build_player(nation_code: str, nation_name: str, seq: int, name: str, club: str,
                 league: str, position: str, role: str, age: int, minutes: int,
                 overrides: dict | None = None,
                 availability: dict | None = None) -> dict:
    """Build a full CONTRACTS §1 player object with internally consistent numbers."""
    pid = f"{nation_code}-{seq:04d}"
    rng = random.Random(f"{pid}:{name}")
    pos_group = POS_GROUP[role]
    base = BASES[role]
    overrides = overrides or {}

    stats: dict = {}
    for k in STAT_KEYS:
        raw = base[k] * rng.uniform(0.75, 1.25) * minutes / 90.0
        if k in ("xg", "xa"):
            stats[k] = round(raw, 1)
        else:
            stats[k] = int(round(raw))
    # marquee overrides (raw season totals)
    for k, v in overrides.items():
        stats[k] = v
    # keep xg/xa in the neighborhood of overridden goals/assists
    if "goals" in overrides:
        stats["xg"] = round(overrides["goals"] * rng.uniform(0.8, 1.05), 1)
    if "assists" in overrides:
        stats["xa"] = round(overrides["assists"] * rng.uniform(0.75, 1.0), 1)

    if role == "GK":
        stats["saves"] = int(round(2.9 * rng.uniform(0.8, 1.2) * minutes / 90.0))
        stats["clean_sheets"] = int(round(minutes / 90.0 * rng.uniform(0.28, 0.42)))
    else:
        stats["saves"] = 0
        stats["clean_sheets"] = 0

    per90 = {k: round(stats[k] / minutes * 90.0, 2) for k in STAT_KEYS}

    elite = ELITE[pos_group]
    percentiles = {}
    for k in STAT_KEYS:
        pct = per90[k] / elite[k] * 92.0 + rng.uniform(-6, 6)
        percentiles[k] = int(min(99, max(2, round(pct))))

    # 2 prior seasons (World Cup cycle trend), scaled + jittered
    history = {}
    for season, f in (("2024-25", rng.uniform(0.82, 1.05)), ("2023-24", rng.uniform(0.7, 1.1))):
        hmin = int(round(minutes * f / 30.0) * 30)
        history[season] = {
            "minutes": hmin,
            "goals": int(round(stats["goals"] * f)),
            "assists": int(round(stats["assists"] * f)),
            "xg": round(stats["xg"] * f, 1),
            "xa": round(stats["xa"] * f, 1),
        }

    avail = availability or {"status": "fit", "note": ""}

    top = sorted(STAT_KEYS, key=lambda k: -percentiles[k])[:2]
    profile_text = (
        f"{PROFILE_BITS[role]}. "
        f"{percentiles[top[0]]}th pct {top[0].replace('_', ' ')}, "
        f"{percentiles[top[1]]}th pct {top[1].replace('_', ' ')} within {pos_group}. "
        f"{minutes} league minutes this season."
    )

    return {
        "player_id": pid, "name": name, "nation": nation_name,
        "club": club, "league": league, "position": position, "pos_group": pos_group,
        "age": age, "minutes": minutes, "stats": stats, "per90": per90,
        "percentiles": percentiles, "history": history, "availability": avail,
        "profile_text": profile_text,
    }


# ---------------------------------------------------------------------------
# Rosters: (seq, name, club, league, position, role, age, minutes, slot|None,
#           overrides, availability). slot None => snub (debate loser).
# Slots GK-1..3, DEF-1..8, MID-1..7, FWD-1..5 are auto; DEF-9/MID-8/FWD-6 debated.

USA_ROSTER = [
    (1,  "Christian Pulisic", "AC Milan", "Serie A", "LW", "W", 27, 2610, "FWD-1", {"goals": 12, "assists": 8}, None),
    (2,  "Matt Turner", "Lyon", "Ligue 1", "GK", "GK", 31, 2790, "GK-1", None, None),
    (3,  "Zack Steffen", "Colorado Rapids", "MLS", "GK", "GK", 31, 2520, "GK-2", None, None),
    (4,  "Patrick Schulte", "Columbus Crew", "MLS", "GK", "GK", 25, 2880, "GK-3", None, None),
    (5,  "Antonee Robinson", "Fulham", "Premier League", "LB", "FB", 28, 3060, "DEF-1", {"assists": 7}, None),
    (6,  "Sergino Dest", "PSV Eindhoven", "Eredivisie", "RB", "FB", 25, 2340, "DEF-2", None, None),
    (7,  "Chris Richards", "Crystal Palace", "Premier League", "CB", "CB", 26, 2970, "DEF-3", None, None),
    (8,  "Cameron Carter-Vickers", "Celtic", "Scottish Premiership", "CB", "CB", 28, 2700, "DEF-4", None, None),
    (9,  "Tim Ream", "Charlotte FC", "MLS", "CB", "CB", 38, 2610, "DEF-5", None, None),
    (10, "Joe Scally", "Borussia Monchengladbach", "Bundesliga", "RB", "FB", 23, 2790, "DEF-6", None, None),
    (11, "Mark McKenzie", "Toulouse", "Ligue 1", "CB", "CB", 27, 2430, "DEF-7", None, None),
    (12, "Miles Robinson", "FC Cincinnati", "MLS", "CB", "CB", 29, 2880, "DEF-8", None, None),
    (13, "Tyler Adams", "Bournemouth", "Premier League", "DM", "DM", 27, 2520, "MID-1", None, None),
    (14, "Weston McKennie", "Juventus", "Serie A", "CM", "CM", 27, 2700, "MID-2", None, None),
    (15, "Yunus Musah", "Atalanta", "Serie A", "CM", "CM", 23, 2250, "MID-3", None, None),
    (16, "Johnny Cardoso", "Atletico Madrid", "La Liga", "DM", "DM", 24, 2610, "MID-4", None, None),
    (17, "Malik Tillman", "Bayer Leverkusen", "Bundesliga", "AM", "AM", 24, 2340, "MID-5", {"goals": 9, "assists": 6}, None),
    (18, "Luca de la Torre", "San Diego FC", "MLS", "CM", "CM", 28, 2520, "MID-6", None, None),
    (19, "Gianluca Busio", "Venezia", "Serie A", "CM", "CM", 24, 2430, "MID-7", None, None),
    (20, "Folarin Balogun", "AS Monaco", "Ligue 1", "ST", "ST", 24, 2250, "FWD-2", {"goals": 14}, None),
    (21, "Tim Weah", "Marseille", "Ligue 1", "RW", "W", 26, 2430, "FWD-3", None, None),
    (22, "Ricardo Pepi", "PSV Eindhoven", "Eredivisie", "ST", "ST", 23, 1980, "FWD-4", {"goals": 13}, None),
    (23, "Josh Sargent", "Norwich City", "Championship", "ST", "ST", 26, 2700, "FWD-5", {"goals": 16}, None),
    # debated winners
    (24, "Auston Trusty", "Celtic", "Scottish Premiership", "CB", "CB", 27, 2610, "DEF-9", None, None),
    (26, "Tanner Tessmann", "Lyon", "Ligue 1", "DM", "DM", 24, 2700, "MID-8", None, None),
    (28, "Haji Wright", "Coventry City", "Championship", "ST", "ST", 28, 2340, "FWD-6", {"goals": 15}, None),
    # snubs (advocate's causes)
    (25, "Shaq Moore", "Nashville SC", "MLS", "RB", "FB", 29, 2790, None, None, None),
    (27, "Aidan Morris", "Middlesbrough", "Championship", "CM", "CM", 24, 2970, None, None, None),
    (29, "Brenden Aaronson", "Leeds United", "Premier League", "AM", "AM", 25, 2610, None, None, None),
]

ENG_ROSTER = [
    (1,  "Harry Kane", "Bayern Munich", "Bundesliga", "ST", "ST", 32, 2880, "FWD-1", {"goals": 27, "assists": 8}, None),
    (2,  "Jordan Pickford", "Everton", "Premier League", "GK", "GK", 32, 3420, "GK-1", None, None),
    (3,  "Dean Henderson", "Crystal Palace", "Premier League", "GK", "GK", 29, 3330, "GK-2", None, None),
    (4,  "James Trafford", "Manchester City", "Premier League", "GK", "GK", 23, 1890, "GK-3", None, None),
    (5,  "Reece James", "Chelsea", "Premier League", "RB", "FB", 26, 2430, "DEF-1", None, None),
    (6,  "Trent Alexander-Arnold", "Real Madrid", "La Liga", "RB", "FB", 27, 2520, "DEF-2", {"assists": 9}, None),
    (7,  "John Stones", "Manchester City", "Premier League", "CB", "CB", 32, 2160, "DEF-3", None, None),
    (8,  "Marc Guehi", "Crystal Palace", "Premier League", "CB", "CB", 25, 3150, "DEF-4", None, None),
    (9,  "Ezri Konsa", "Aston Villa", "Premier League", "CB", "CB", 28, 2970, "DEF-5", None, None),
    (10, "Levi Colwill", "Chelsea", "Premier League", "CB", "CB", 23, 2790, "DEF-6", None, None),
    (11, "Myles Lewis-Skelly", "Arsenal", "Premier League", "LB", "FB", 19, 2250, "DEF-7", None, None),
    (12, "Tino Livramento", "Newcastle United", "Premier League", "LB", "FB", 23, 2700, "DEF-8", None, None),
    (13, "Declan Rice", "Arsenal", "Premier League", "DM", "DM", 27, 3060, "MID-1", None, None),
    (14, "Jude Bellingham", "Real Madrid", "La Liga", "AM", "AM", 22, 2790, "MID-2", {"goals": 14, "assists": 9}, None),
    (15, "Cole Palmer", "Chelsea", "Premier League", "AM", "AM", 24, 2880, "MID-3", {"goals": 18, "assists": 11}, None),
    (16, "Phil Foden", "Manchester City", "Premier League", "AM", "AM", 26, 2520, "MID-4", {"goals": 11}, None),
    (17, "Adam Wharton", "Crystal Palace", "Premier League", "DM", "DM", 22, 2610, "MID-5", None, None),
    (18, "Conor Gallagher", "Atletico Madrid", "La Liga", "CM", "CM", 26, 2340, "MID-6", None, None),
    (19, "Morgan Rogers", "Aston Villa", "Premier League", "AM", "AM", 23, 2970, "MID-7", None, None),
    (20, "Bukayo Saka", "Arsenal", "Premier League", "RW", "W", 24, 2700, "FWD-2", {"goals": 13, "assists": 10}, None),
    (21, "Anthony Gordon", "Newcastle United", "Premier League", "LW", "W", 25, 2610, "FWD-3", None, None),
    (22, "Ollie Watkins", "Aston Villa", "Premier League", "ST", "ST", 30, 2790, "FWD-4", {"goals": 17}, None),
    (23, "Eberechi Eze", "Arsenal", "Premier League", "LW", "W", 27, 2520, "FWD-5", {"goals": 11}, None),
    # debated winners
    (24, "Dan Burn", "Newcastle United", "Premier League", "CB", "CB", 34, 2880, "DEF-9", None, None),
    (26, "Curtis Jones", "Liverpool", "Premier League", "CM", "CM", 25, 2160, "MID-8", None, None),
    (28, "Jarrod Bowen", "West Ham United", "Premier League", "RW", "W", 29, 3150, "FWD-6", {"goals": 14}, None),
    # snubs
    (25, "Jarell Quansah", "Bayer Leverkusen", "Bundesliga", "CB", "CB", 23, 2520, None, None, None),
    (27, "Angel Gomes", "Marseille", "Ligue 1", "CM", "CM", 25, 1980, None, None,
        {"status": "doubt", "note": "hamstring tightness — load managed since March"}),
    (29, "Marcus Rashford", "Barcelona", "La Liga", "LW", "W", 28, 2250, None, {"goals": 10}, None),
]

NATIONS = {
    "usa": {
        "code": "usa", "label": "United States", "nation": "USA",
        "system": "high-press 4-3-3",
        "roster": USA_ROSTER,
        "debates": {"DEF-9": (24, 25), "MID-8": (26, 27), "FWD-6": (28, 29)},
        "gaffer_open": "Committee is convened. Seventy names in the USA pool, twenty-six seats on the plane. "
                       "We fast-track the obvious and we fight properly over the rest. Nobody invents a number in my room.",
        "tactical_open": "For a high-press 4-3-3 I want carriers and counter-pressers. I'll be watching the style vectors, "
                         "not the highlight reels.",
        "analyst_open": "I've pulled percentile ranks within each position group across three seasons. If a claim leaves "
                        "this table without a citation, strike it from the record.",
        "durability_open": "Availability wins tournaments. I'll flag anyone whose minutes or injury sheet says they can't "
                           "survive seven matches in five weeks.",
    },
    "eng": {
        "code": "eng", "label": "England", "nation": "England",
        "system": "possession 4-2-3-1",
        "roster": ENG_ROSTER,
        "debates": {"DEF-9": (24, 25), "MID-8": (26, 27), "FWD-6": (28, 29)},
        "gaffer_open": "Right — committee is in session. Seventy eligible Englishmen, twenty-six seats. The press will "
                       "savage whatever we pick, so every choice gets defended with cited numbers or not at all.",
        "tactical_open": "We build in a possession 4-2-3-1. I care about who progresses the ball under pressure and who "
                         "gives us control, not reputations.",
        "analyst_open": "Three seasons of data, percentile-ranked within position groups. I will quote the table verbatim "
                        "— and I expect a citation badge on every stat that reaches the minutes.",
        "durability_open": "Seven potential matches in thirty-two days. Minutes played and injury flags decide my vote, "
                           "and I will name anyone carrying a risk.",
    },
}


# ---------------------------------------------------------------------------
def cite(p: dict, path: str) -> str:
    """Render a [[cite:...]] marker whose value is read from the player object."""
    node = p
    for part in path.split("."):
        node = node[part]
    return f"[[cite:{p['player_id']}.{path}={node}]]"


CITE_RE = re.compile(r"\[\[cite:([^\]]+)\]\]")


def claims_from(text: str) -> list[dict]:
    return [{"cite": m, "verified": True} for m in CITE_RE.findall(text)]


def arg_event(agent: str, spot: str, player_id: str | None, text: str) -> dict:
    return {"type": "argument", "agent": agent, "spot": spot,
            "player_id": player_id, "text": text, "claims": claims_from(text)}


def last(p: dict) -> str:
    return p["name"].split()[-1]


def debate_texts(slot: str, w: dict, s: dict, system: str) -> dict:
    """Persona-voiced argument/dissent/rationale texts for one contested spot.
    Every number in the prose is a [[cite:]] marker sourced from the objects."""
    if slot.startswith("DEF"):
        tactical = (
            f"The last defensive seat has to serve the {system}, and {w['name']} is the profile that holds it together. "
            f"He wins his duels and steps out — {cite(w, 'per90.tackles')} tackles per 90 with press regains at "
            f"{cite(w, 'per90.press_regains')}. {s['name']} gives you versatility; {last(w)} gives you the block."
        )
        analyst = (
            f"Strip out the narrative and {last(w)}'s season holds up: {cite(w, 'percentiles.tackles')}th percentile for "
            f"tackles and {cite(w, 'per90.prog_carries')} progressive carries per 90 within the DEF group. "
            f"{s['name']} grades at the {cite(s, 'percentiles.tackles')}th percentile on the same scale. "
            f"The table says {last(w)}."
        )
        durability = (
            f"{w['name']} answered the bell for {cite(w, 'minutes')} minutes this season at age {cite(w, 'age')}, "
            f"status fit, no flags on the sheet. That is the availability floor a ninth defender must clear, "
            f"and he clears it comfortably."
        )
        dissent = (
            f"For the record, this committee is wrong to shut the door on {s['name']}. He logged {cite(s, 'minutes')} "
            f"minutes and posts {cite(s, 'per90.press_regains')} press regains per 90 — cover at fullback AND in the "
            f"back three. We are leaving tournament-proof versatility at home."
        )
        rationale = (f"Block security over versatility: {w['name']} takes {slot}. "
                     f"The Advocate's case for {s['name']} is recorded in the minutes.")
    elif slot.startswith("MID"):
        tactical = (
            f"The eighth midfielder must move us up the pitch when the game is ugly, and that is {w['name']}. "
            f"{cite(w, 'per90.prog_carries')} progressive carries and {cite(w, 'per90.key_passes')} key passes per 90 — "
            f"he turns pressure into territory, which is exactly what the {system} asks of the bench."
        )
        analyst = (
            f"On the cycle numbers {last(w)} is the pick: {cite(w, 'percentiles.key_passes')}th percentile for key "
            f"passes and {cite(w, 'per90.press_regains')} press regains per 90 within MID. {s['name']} sits at the "
            f"{cite(s, 'percentiles.key_passes')}th percentile there. Small gap, real gap."
        )
        if s["availability"]["status"] == "doubt":
            durability = (
                f"Availability tips this one. {w['name']} banked {cite(w, 'minutes')} minutes at age {cite(w, 'age')} "
                f"and arrives fit. {s['name']} finished the season managing his load — status doubt, and his "
                f"{cite(s, 'minutes')} minutes tell that story. Slot eight exists precisely for the weeks when "
                f"bodies break."
            )
        else:
            durability = (
                f"Both arrive fit, so read the fatigue, not the flags. {s['name']}'s {cite(s, 'minutes')} minutes came "
                f"in a 46-game domestic grind; {w['name']}'s {cite(w, 'minutes')} at age {cite(w, 'age')} came with "
                f"midweek recovery windows. Fresher legs in July — that is my vote."
            )
        dissent = (
            f"Someone must say it: {s['name']} is the better footballer for the hard nights. "
            f"{cite(s, 'per90.key_passes')} key passes per 90 and a {cite(s, 'percentiles.prog_carries')}th percentile "
            f"carry profile — we are choosing the safe body over the higher ceiling and we should own that."
        )
        rationale = (f"Availability and pressing volume decide it: {w['name']} is {slot}. "
                     f"Dissent for {s['name']} noted and appended.")
    else:  # FWD
        tactical = (
            f"The sixth forward is a change-up weapon, and {w['name']} is the one profile the front line lacks: "
            f"a reference point who occupies both centre-backs. {cite(w, 'per90.goals')} goals per 90 on "
            f"{cite(w, 'per90.xg')} xG — when we need a Plan B in minute 80, that is it."
        )
        analyst = (
            f"The output is real. {last(w)}: {cite(w, 'percentiles.goals')}th percentile finishing within FWD and "
            f"{cite(w, 'per90.xg')} xG per 90. {s['name']} creates — {cite(s, 'per90.key_passes')} key passes per 90 — "
            f"but we already carry creators; we do not carry another finisher."
        )
        durability = (
            f"No flags on {w['name']}: {cite(w, 'minutes')} minutes this season at age {cite(w, 'age')}, fit and fresh. "
            f"A sixth forward who cannot survive extra time is a wasted seat, and his sheet is clean."
        )
        dissent = (
            f"I am filing this one in bold: {s['name']} should be on the plane. {cite(s, 'per90.key_passes')} key "
            f"passes and {cite(s, 'per90.prog_carries')} progressive carries per 90 — he changes games in ways a "
            f"static nine never will. The committee is buying insurance when it should buy a matchwinner."
        )
        rationale = (f"Profile the squad lacks beats profile it duplicates: {w['name']} confirmed at {slot}. "
                     f"Dissent for {s['name']} recorded in full.")
    return {"tactical": tactical, "analyst": analyst, "durability": durability,
            "dissent": dissent, "rationale": rationale}


def minutes_text(nation: dict, picks: dict) -> str:
    n = nation["label"]
    (d_w, d_s), (m_w, m_s), (f_w, f_s) = picks["DEF-9"], picks["MID-8"], picks["FWD-6"]
    return (
        f"COMMITTEE MINUTES — {n.upper()} 26, World Cup 2026. The committee convened five voices and reviewed the "
        f"full eligible pool. Twenty-three selections were fast-tracked on clear evidence. Three seats went to the "
        f"floor. At DEF-9 the chair preferred {d_w['name']} over {d_s['name']}; the Devil's Advocate's dissent is "
        f"recorded in full. At MID-8 {m_w['name']} edged {m_s['name']} on progression and availability; dissent "
        f"recorded. At FWD-6 {f_w['name']} was confirmed over {f_s['name']} as the profile this squad otherwise "
        f"lacks; dissent recorded. Every statistical claim in this session was cited and verified against source "
        f"rows — no claim was invented. Should injury strike before the opener, the committee stands ready to "
        f"reconvene and vote a replacement by style similarity. The Gaffer thanks the room for arguing properly. "
        f"This is a squad a federation can defend to the press. Session closed."
    )


def chunk_words(text: str) -> list[str]:
    """Split minutes into 3-6 word chunks (token-ish streaming)."""
    words = text.split()
    sizes = [4, 5, 3, 6, 4, 3, 5, 4]
    chunks, i, si = [], 0, 0
    while i < len(words):
        n = sizes[si % len(sizes)]
        si += 1
        piece = words[i:i + n]
        i += n
        chunks.append(" ".join(piece) + (" " if i < len(words) else ""))
    return chunks


# ---------------------------------------------------------------------------
def generate(nation_key: str) -> list[dict]:
    nat = NATIONS[nation_key]
    code = nat["code"]
    players = {}
    slot_of = {}
    for (seq, name, club, league, position, role, age, mins, slot, ovr, avail) in nat["roster"]:
        p = build_player(code, nat["nation"], seq, name, club, league, position, role, age, mins, ovr, avail)
        players[p["player_id"]] = p
        if slot:
            slot_of[slot] = p["player_id"]

    events: list[dict] = []
    step_n = 0

    def step(tool: str, detail: str, summary: str, raw: dict):
        nonlocal step_n
        step_n += 1
        sid = f"s{step_n}"
        events.append({"type": "step_start", "id": sid, "tool": tool, "detail": detail})
        events.append({"type": "step_done", "id": sid, "result_summary": summary, "raw": raw})

    # ---- phase: convening -------------------------------------------------
    events.append({"type": "phase", "phase": "convening",
                   "label": f"Convening the {nat['label']} selection committee"})
    step("guardrails.verify", f"Input guardrails on request: nation={nat['nation']}",
         "input allowed — no injection, no toxicity",
         {"provider": "enkrypt(mock)", "allowed": True, "reason": "clean nation-selection request"})
    step("lyzr.run", "Gaffer (manager agent): convene committee, load mandates",
         "5 agents seated: gaffer, tactical, analyst, durability, advocate",
         {"agents": ["gaffer", "tactical", "analyst", "durability", "advocate"],
          "orchestration": "manager-dynamic"})
    step("qdrant.search", f"collection=players filter nation={nat['nation']} — load eligible pool",
         "70 eligible players indexed (named vectors: style/form/durability)",
         {"collection": "players", "filter": {"nation": nat["nation"]}, "count": 70,
          "vectors": ["style", "form", "durability"]})
    events.append(arg_event("gaffer", "table", None, nat["gaffer_open"]))
    events.append(arg_event("tactical", "table", None, nat["tactical_open"]))
    events.append(arg_event("analyst", "table", None, nat["analyst_open"]))
    events.append(arg_event("durability", "table", None, nat["durability_open"]))

    # ---- phase: autopicks ---------------------------------------------------
    events.append({"type": "phase", "phase": "autopicks",
                   "label": "Fast-tracking the uncontested picks"})
    groups = [("GK", ["GK-1", "GK-2", "GK-3"]),
              ("DEF", [f"DEF-{i}" for i in range(1, 9)]),
              ("MID", [f"MID-{i}" for i in range(1, 8)]),
              ("FWD", [f"FWD-{i}" for i in range(1, 6)])]
    for gname, slots in groups:
        ranked = [{"player_id": slot_of[s], "name": players[slot_of[s]]["name"],
                   "score": round(0.93 - 0.035 * i, 3)} for i, s in enumerate(slots)]
        step("qdrant.search",
             f"collection=players nation={nat['nation']} pos_group={gname} — rank by weighted percentile (form vector)",
             f"{gname}: {len(slots)} clear picks above contest threshold",
             {"pos_group": gname, "vector": "form", "ranked": ranked})
        step("lyzr.run", f"Gaffer: fast-track uncontested {gname} picks",
             f"{len(slots)} {gname} slots filled without debate",
             {"decision": "fast-track", "slots": slots})
        for s in slots:
            events.append({"type": "player", "player": players[slot_of[s]], "slot": s, "auto": True})

    # ---- phase: debate ------------------------------------------------------
    events.append({"type": "phase", "phase": "debate",
                   "label": "Three contested spots go to the floor"})
    picks = {}
    for slot, (w_seq, s_seq) in nat["debates"].items():
        w = players[f"{code}-{w_seq:04d}"]
        s = players[f"{code}-{s_seq:04d}"]
        picks[slot] = (w, s)
        texts = debate_texts(slot, w, s, nat["system"])

        step("lyzr.run", f"Gaffer: open the floor on {slot} (smallest score gap last-in vs first-out)",
             f"{slot} contested — {w['name']} vs {s['name']}",
             {"spot": slot, "gap": 0.014, "candidates": [w["player_id"], s["player_id"]]})
        step("qdrant.search",
             f"collection=players — candidate dossiers for {slot} ({w['name']}, {s['name']})",
             f"2 full dossiers retrieved with 3-season history",
             {"spot": slot, "results": [w, s]})

        for agent in ("tactical", "analyst", "durability"):
            events.append(arg_event(agent, slot, w["player_id"], texts[agent]))
            step("guardrails.verify", f"Enkrypt policy + citation check on {agent} argument ({slot})",
                 "all claims verified against source rows",
                 {"claims": claims_from(texts[agent]), "policy": "never-invent-a-stat", "verdict": "pass"})

        step("qdrant.recommend", f"Advocate: recommend(style) positives=[{s['player_id']}] — build the snub case",
             f"snub case assembled for {s['name']}",
             {"vector": "style", "positive": [s["player_id"]], "top_match": s["player_id"]})
        events.append({"type": "dissent", "agent": "advocate", "spot": slot,
                       "for_player_id": s["player_id"], "text": texts["dissent"]})
        step("guardrails.verify", f"Enkrypt policy + citation check on dissent ({slot})",
             "all dissent claims verified against source rows",
             {"claims": claims_from(texts["dissent"]), "policy": "never-invent-a-stat", "verdict": "pass"})
        events.append({"type": "pick", "spot": slot, "player_id": w["player_id"],
                       "rationale": texts["rationale"], "dissent_recorded": True})
        events.append({"type": "player", "player": w, "slot": slot, "auto": False})

    # ---- phase: verdict ------------------------------------------------------
    events.append({"type": "phase", "phase": "verdict", "label": "The Gaffer writes the minutes"})
    step("lyzr.run", "Gaffer: synthesize final committee minutes with dissent appendix",
         "minutes drafted — 3 dissents appended",
         {"dissents": [s["player_id"] for (_, s) in picks.values()]})
    for chunk in chunk_words(minutes_text(nat, picks)):
        events.append({"type": "text", "chunk": chunk})
    step("guardrails.verify", "Enkrypt policy check on final minutes",
         "minutes pass: no uncited statistics, no invented injuries",
         {"policy": "never-invent-a-stat", "verdict": "pass", "claims_checked": 0})
    events.append({"type": "done"})
    return events


def main():
    for key, fname in (("usa", "replay_usa.jsonl"), ("eng", "replay_england.jsonl")):
        events = generate(key)
        out = HERE / fname
        with out.open("w", encoding="utf-8", newline="\n") as f:
            for e in events:
                f.write(json.dumps(e, ensure_ascii=False) + "\n")
        print(f"{fname}: {len(events)} events")


if __name__ == "__main__":
    main()
