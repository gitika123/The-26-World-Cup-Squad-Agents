"""generate_dataset.py — builds the26/data/players.json (CONTRACTS.md §1 schema).

DEMO DATA NOTICE: player names are real (current/recent USMNT + England pool players),
but ALL statistics are SYNTHETIC — generated deterministically (seeded RNG) so that
regeneration is byte-stable. No network access, no API keys.

Run:  python generate_dataset.py
Out:  players.json (JSON array, ~70 USA + ~70 England players)
"""

from __future__ import annotations

import json
import random
from pathlib import Path

SEED = 26  # "The 26"
OUT_PATH = Path(__file__).resolve().parent / "players.json"

# per90 stat keys required by CONTRACTS.md §1
PER90_KEYS = ["goals", "assists", "xg", "xa", "key_passes",
              "prog_carries", "tackles", "press_regains"]

POS_TO_GROUP = {
    "GK": "GK",
    "CB": "DEF", "LB": "DEF", "RB": "DEF", "LWB": "DEF", "RWB": "DEF",
    "CDM": "MID", "CM": "MID", "CAM": "MID",
    "LW": "FWD", "RW": "FWD", "ST": "FWD", "CF": "FWD",
}

# ---------------------------------------------------------------------------
# Player pools: (name, position, club, league, age, tier)
# tier 1 = world-class starter ... tier 5 = fringe/depth call-up.
# Clubs/leagues are approximate real affiliations; ages approximate. Demo data.
# ---------------------------------------------------------------------------

USA_POOL = [
    # --- GK (8) ---
    ("Matt Turner", "GK", "Crystal Palace", "Premier League", 31, 2),
    ("Zack Steffen", "GK", "Colorado Rapids", "MLS", 30, 3),
    ("Ethan Horvath", "GK", "Cardiff City", "Championship", 30, 3),
    ("Patrick Schulte", "GK", "Columbus Crew", "MLS", 24, 3),
    ("Gabriel Slonina", "GK", "Chelsea", "Premier League", 21, 3),
    ("Sean Johnson", "GK", "Toronto FC", "MLS", 36, 5),
    ("Drake Callender", "GK", "Inter Miami", "MLS", 27, 4),
    ("Roman Celentano", "GK", "FC Cincinnati", "MLS", 24, 4),
    # --- DEF (24) ---
    ("Sergino Dest", "RB", "PSV Eindhoven", "Eredivisie", 24, 2),
    ("Antonee Robinson", "LB", "Fulham", "Premier League", 27, 1),
    ("Chris Richards", "CB", "Crystal Palace", "Premier League", 25, 2),
    ("Tim Ream", "CB", "Charlotte FC", "MLS", 37, 3),
    ("Joe Scally", "RB", "Borussia Monchengladbach", "Bundesliga", 22, 3),
    ("Walker Zimmerman", "CB", "Nashville SC", "MLS", 32, 3),
    ("Cameron Carter-Vickers", "CB", "Celtic", "Scottish Premiership", 27, 2),
    ("Mark McKenzie", "CB", "Toulouse", "Ligue 1", 26, 3),
    ("Miles Robinson", "CB", "FC Cincinnati", "MLS", 28, 3),
    ("Kristoffer Lund", "LB", "Palermo", "Serie B", 23, 4),
    ("Shaq Moore", "RB", "Nashville SC", "MLS", 28, 4),
    ("DeJuan Jones", "LB", "San Jose Earthquakes", "MLS", 28, 4),
    ("Caleb Wiley", "LB", "Chelsea", "Premier League", 20, 3),
    ("Auston Trusty", "CB", "Celtic", "Scottish Premiership", 26, 3),
    ("Marlon Fossey", "RB", "Standard Liege", "Belgian Pro League", 26, 4),
    ("John Tolkin", "LB", "Holstein Kiel", "Bundesliga", 22, 3),
    ("Jalen Neal", "CB", "CF Montreal", "MLS", 21, 4),
    ("George Bello", "LB", "LASK", "Austrian Bundesliga", 23, 4),
    ("Bryan Reynolds", "RB", "Westerlo", "Belgian Pro League", 24, 4),
    ("Justin Che", "CB", "Rio Ave", "Primeira Liga", 21, 5),
    ("Erik Palmer-Brown", "CB", "Panathinaikos", "Super League Greece", 28, 4),
    ("James Sands", "CB", "St. Pauli", "Bundesliga", 25, 3),
    ("Aaron Long", "CB", "LAFC", "MLS", 32, 4),
    ("Matt Miazga", "CB", "FC Cincinnati", "MLS", 30, 4),
    # --- MID (21) ---
    ("Tyler Adams", "CDM", "Bournemouth", "Premier League", 26, 1),
    ("Weston McKennie", "CM", "Juventus", "Serie A", 26, 1),
    ("Yunus Musah", "CM", "AC Milan", "Serie A", 22, 2),
    ("Gio Reyna", "CAM", "Borussia Dortmund", "Bundesliga", 22, 2),
    ("Johnny Cardoso", "CDM", "Real Betis", "La Liga", 23, 2),
    ("Luca de la Torre", "CM", "San Diego FC", "MLS", 27, 3),
    ("Malik Tillman", "CAM", "PSV Eindhoven", "Eredivisie", 23, 2),
    ("Brenden Aaronson", "CAM", "Leeds United", "Premier League", 24, 2),
    ("Kellyn Acosta", "CDM", "Chicago Fire", "MLS", 29, 4),
    ("Tanner Tessmann", "CDM", "Lyon", "Ligue 1", 23, 3),
    ("Aidan Morris", "CM", "Middlesbrough", "Championship", 23, 3),
    ("Gianluca Busio", "CM", "Venezia", "Serie A", 23, 3),
    ("Paxten Aaronson", "CAM", "Utrecht", "Eredivisie", 21, 4),
    ("Cristian Roldan", "CM", "Seattle Sounders", "MLS", 30, 4),
    ("Sebastian Berhalter", "CM", "Vancouver Whitecaps", "MLS", 24, 4),
    ("Djordje Mihailovic", "CAM", "Colorado Rapids", "MLS", 26, 3),
    ("Jack McGlynn", "CM", "Houston Dynamo", "MLS", 22, 4),
    ("Benjamin Cremaschi", "CM", "Inter Miami", "MLS", 20, 4),
    ("Alan Sonora", "CM", "Juarez", "Liga MX", 26, 5),
    ("Richy Ledezma", "CAM", "Toluca", "Liga MX", 24, 4),
    ("Keaton Parks", "CM", "New York City FC", "MLS", 27, 5),
    # --- FWD (17) ---
    ("Christian Pulisic", "LW", "AC Milan", "Serie A", 26, 1),
    ("Timothy Weah", "RW", "Juventus", "Serie A", 25, 2),
    ("Folarin Balogun", "ST", "Monaco", "Ligue 1", 24, 2),
    ("Ricardo Pepi", "ST", "PSV Eindhoven", "Eredivisie", 22, 2),
    ("Josh Sargent", "ST", "Norwich City", "Championship", 25, 2),
    ("Haji Wright", "ST", "Coventry City", "Championship", 27, 3),
    ("Brandon Vazquez", "ST", "Austin FC", "MLS", 26, 3),
    ("Jordan Pefok", "ST", "Stade Reims", "Ligue 1", 29, 4),
    ("Alejandro Zendejas", "RW", "Club America", "Liga MX", 27, 3),
    ("Kevin Paredes", "LW", "Wolfsburg", "Bundesliga", 22, 3),
    ("Cade Cowell", "LW", "Chivas Guadalajara", "Liga MX", 21, 4),
    ("Griffin Yow", "RW", "Westerlo", "Belgian Pro League", 22, 4),
    ("Jesus Ferreira", "CF", "Seattle Sounders", "MLS", 24, 3),
    ("Daryl Dike", "ST", "West Bromwich Albion", "Championship", 25, 4),
    ("Jordan Morris", "LW", "Seattle Sounders", "MLS", 30, 4),
    ("Paul Arriola", "RW", "FC Dallas", "MLS", 30, 5),
    ("Christian Ramirez", "ST", "LA Galaxy", "MLS", 34, 5),
]

ENG_POOL = [
    # --- GK (8) ---
    ("Jordan Pickford", "GK", "Everton", "Premier League", 31, 1),
    ("Aaron Ramsdale", "GK", "Southampton", "Premier League", 27, 2),
    ("Dean Henderson", "GK", "Crystal Palace", "Premier League", 28, 2),
    ("James Trafford", "GK", "Burnley", "Championship", 22, 3),
    ("Nick Pope", "GK", "Newcastle United", "Premier League", 33, 3),
    ("Sam Johnstone", "GK", "Wolves", "Premier League", 32, 3),
    ("Fraser Forster", "GK", "Tottenham Hotspur", "Premier League", 37, 5),
    ("Freddie Woodman", "GK", "Preston North End", "Championship", 28, 5),
    # --- DEF (24) ---
    ("Kyle Walker", "RB", "AC Milan", "Serie A", 35, 2),
    ("John Stones", "CB", "Manchester City", "Premier League", 31, 1),
    ("Trent Alexander-Arnold", "RB", "Real Madrid", "La Liga", 26, 1),
    ("Luke Shaw", "LB", "Manchester United", "Premier League", 30, 2),
    ("Harry Maguire", "CB", "Manchester United", "Premier League", 32, 3),
    ("Marc Guehi", "CB", "Crystal Palace", "Premier League", 25, 1),
    ("Ezri Konsa", "CB", "Aston Villa", "Premier League", 27, 2),
    ("Levi Colwill", "CB", "Chelsea", "Premier League", 22, 2),
    ("Ben White", "RB", "Arsenal", "Premier League", 27, 2),
    ("Reece James", "RB", "Chelsea", "Premier League", 25, 2),
    ("Kieran Trippier", "RB", "Newcastle United", "Premier League", 34, 3),
    ("Ben Chilwell", "LB", "Chelsea", "Premier League", 28, 3),
    ("Fikayo Tomori", "CB", "AC Milan", "Serie A", 27, 2),
    ("Jarrad Branthwaite", "CB", "Everton", "Premier League", 23, 2),
    ("Joe Gomez", "CB", "Liverpool", "Premier League", 28, 3),
    ("Lewis Dunk", "CB", "Brighton", "Premier League", 33, 4),
    ("Rico Lewis", "RB", "Manchester City", "Premier League", 20, 2),
    ("Tino Livramento", "RB", "Newcastle United", "Premier League", 22, 2),
    ("Jarell Quansah", "CB", "Bayer Leverkusen", "Bundesliga", 22, 3),
    ("Taylor Harwood-Bellis", "CB", "Southampton", "Premier League", 23, 4),
    ("Max Kilman", "CB", "West Ham United", "Premier League", 28, 4),
    ("Djed Spence", "RB", "Tottenham Hotspur", "Premier League", 24, 3),
    ("Kyle Walker-Peters", "LB", "Southampton", "Premier League", 28, 4),
    ("Charlie Cresswell", "CB", "Toulouse", "Ligue 1", 22, 4),
    # --- MID (21) ---
    ("Jude Bellingham", "CAM", "Real Madrid", "La Liga", 22, 1),
    ("Declan Rice", "CDM", "Arsenal", "Premier League", 26, 1),
    ("Cole Palmer", "CAM", "Chelsea", "Premier League", 23, 1),
    ("Phil Foden", "CAM", "Manchester City", "Premier League", 25, 1),
    ("Kobbie Mainoo", "CM", "Manchester United", "Premier League", 20, 2),
    ("Conor Gallagher", "CM", "Atletico Madrid", "La Liga", 25, 2),
    ("James Maddison", "CAM", "Tottenham Hotspur", "Premier League", 28, 2),
    ("Mason Mount", "CAM", "Manchester United", "Premier League", 26, 3),
    ("Jordan Henderson", "CM", "Ajax", "Eredivisie", 35, 4),
    ("Kalvin Phillips", "CDM", "Manchester City", "Premier League", 29, 4),
    ("Adam Wharton", "CDM", "Crystal Palace", "Premier League", 21, 2),
    ("Curtis Jones", "CM", "Liverpool", "Premier League", 24, 2),
    ("Angel Gomes", "CM", "Lille", "Ligue 1", 24, 3),
    ("Morgan Gibbs-White", "CAM", "Nottingham Forest", "Premier League", 25, 2),
    ("Harvey Elliott", "CAM", "Liverpool", "Premier League", 22, 3),
    ("Jacob Ramsey", "CM", "Aston Villa", "Premier League", 24, 3),
    ("Eberechi Eze", "CAM", "Crystal Palace", "Premier League", 27, 2),
    ("Emile Smith Rowe", "CAM", "Fulham", "Premier League", 25, 3),
    ("James Ward-Prowse", "CM", "West Ham United", "Premier League", 30, 4),
    ("Alex Scott", "CM", "Bournemouth", "Premier League", 22, 4),
    ("Elliot Anderson", "CM", "Nottingham Forest", "Premier League", 22, 3),
    # --- FWD (17) ---
    ("Harry Kane", "ST", "Bayern Munich", "Bundesliga", 32, 1),
    ("Bukayo Saka", "RW", "Arsenal", "Premier League", 23, 1),
    ("Marcus Rashford", "LW", "Aston Villa", "Premier League", 27, 2),
    ("Anthony Gordon", "LW", "Newcastle United", "Premier League", 24, 2),
    ("Ollie Watkins", "ST", "Aston Villa", "Premier League", 29, 2),
    ("Ivan Toney", "ST", "Al-Ahli", "Saudi Pro League", 29, 3),
    ("Jarrod Bowen", "RW", "West Ham United", "Premier League", 28, 2),
    ("Dominic Solanke", "ST", "Tottenham Hotspur", "Premier League", 27, 2),
    ("Callum Wilson", "ST", "Newcastle United", "Premier League", 33, 4),
    ("Raheem Sterling", "LW", "Chelsea", "Premier League", 30, 3),
    ("Jack Grealish", "LW", "Manchester City", "Premier League", 29, 3),
    ("Noni Madueke", "RW", "Arsenal", "Premier League", 23, 2),
    ("Dominic Calvert-Lewin", "ST", "Everton", "Premier League", 28, 4),
    ("Eddie Nketiah", "ST", "Crystal Palace", "Premier League", 26, 3),
    ("Morgan Rogers", "CF", "Aston Villa", "Premier League", 23, 2),
    ("Liam Delap", "ST", "Chelsea", "Premier League", 22, 3),
    ("Jamie Vardy", "ST", "Leicester City", "Championship", 38, 5),
]


# ---------------------------------------------------------------------------
# Synthetic stat model
# ---------------------------------------------------------------------------

def _quality(rng: random.Random, tier: int) -> float:
    """Quality scalar in ~[0.25, 1.05]; tier 1 best."""
    q = 1.0 - 0.16 * (tier - 1) + rng.gauss(0, 0.05)
    return max(0.25, min(1.05, q))


def _minutes(rng: random.Random, tier: int) -> int:
    """Season minutes: elite regulars ~2600-3200, fringe ~800-1700."""
    lo = 2500 - 380 * (tier - 1)
    hi = 3250 - 380 * (tier - 1)
    return int(rng.uniform(max(500, lo), max(900, hi)))


def _per90_rates(rng: random.Random, position: str, pos_group: str, q: float) -> dict:
    """Position-archetype per90 rates scaled by quality q, with noise."""
    n = lambda s: max(0.0, rng.gauss(1.0, s))  # multiplicative noise
    if pos_group == "GK":
        return {
            "goals": 0.0,
            "assists": round(0.005 * n(0.5), 2),
            "xg": 0.0,
            "xa": round(0.004 * n(0.5), 2),
            "key_passes": round(0.05 * n(0.4), 2),
            "prog_carries": round(0.1 * n(0.4), 2),
            "tackles": round(0.04 * n(0.5), 2),
            "press_regains": round(0.1 * n(0.5), 2),
        }
    if pos_group == "DEF":
        fullback = position in ("LB", "RB", "LWB", "RWB")
        atk = 1.7 if fullback else 1.0
        return {
            "goals": round((0.02 + 0.07 * q) * n(0.35), 2),
            "assists": round((0.03 + 0.12 * q) * atk * n(0.3), 2),
            "xg": round((0.02 + 0.07 * q) * n(0.25), 2),
            "xa": round((0.03 + 0.10 * q) * atk * n(0.25), 2),
            "key_passes": round((0.3 + 0.8 * q) * atk * n(0.2), 2),
            "prog_carries": round((0.8 + 2.0 * q) * (1.3 if fullback else 1.0) * n(0.2), 2),
            "tackles": round((1.6 + 1.6 * q) * n(0.15), 2),
            "press_regains": round((3.2 + 3.0 * q) * n(0.15), 2),
        }
    if pos_group == "MID":
        attacking = position == "CAM"
        holding = position == "CDM"
        atk = 1.6 if attacking else (0.6 if holding else 1.0)
        dfn = 1.5 if holding else (0.65 if attacking else 1.0)
        return {
            "goals": round((0.06 + 0.22 * q) * atk * n(0.3), 2),
            "assists": round((0.08 + 0.22 * q) * atk * n(0.3), 2),
            "xg": round((0.06 + 0.20 * q) * atk * n(0.25), 2),
            "xa": round((0.08 + 0.20 * q) * atk * n(0.25), 2),
            "key_passes": round((1.0 + 1.7 * q) * atk * n(0.2), 2),
            "prog_carries": round((1.2 + 2.6 * q) * n(0.2), 2),
            "tackles": round((1.0 + 1.3 * q) * dfn * n(0.15), 2),
            "press_regains": round((2.6 + 2.8 * q) * dfn * n(0.15), 2),
        }
    # FWD
    striker = position in ("ST", "CF")
    fin = 1.35 if striker else 0.9
    wide = 0.85 if striker else 1.35
    return {
        "goals": round((0.18 + 0.42 * q) * fin * n(0.25), 2),
        "assists": round((0.08 + 0.20 * q) * wide * n(0.3), 2),
        "xg": round((0.18 + 0.40 * q) * fin * n(0.2), 2),
        "xa": round((0.08 + 0.18 * q) * wide * n(0.25), 2),
        "key_passes": round((0.8 + 1.6 * q) * wide * n(0.2), 2),
        "prog_carries": round((1.5 + 3.6 * q) * wide * n(0.2), 2),
        "tackles": round((0.4 + 0.5 * q) * n(0.3), 2),
        "press_regains": round((1.2 + 1.8 * q) * n(0.25), 2),
    }


def _totals_from_rates(rates: dict, minutes: int) -> dict:
    """Season totals consistent with per90 rates (per90 = total / minutes * 90)."""
    f = minutes / 90.0
    return {
        "goals": int(round(rates["goals"] * f)),
        "assists": int(round(rates["assists"] * f)),
        "xg": round(rates["xg"] * f, 1),
        "xa": round(rates["xa"] * f, 1),
        "key_passes": int(round(rates["key_passes"] * f)),
        "prog_carries": int(round(rates["prog_carries"] * f)),
        "tackles": int(round(rates["tackles"] * f)),
        "press_regains": int(round(rates["press_regains"] * f)),
    }


def _recompute_per90(stats: dict, minutes: int) -> dict:
    """Final per90 derived from the (rounded) totals so per90 == stats/minutes*90 exactly."""
    f = minutes / 90.0
    return {k: round(stats[k] / f, 2) if f > 0 else 0.0 for k in PER90_KEYS}


def _gk_stats(rng: random.Random, q: float, minutes: int) -> tuple[int, int]:
    """Saves + clean sheets for keepers (scaled to minutes; better GK = more CS, similar saves)."""
    matches = minutes / 90.0
    saves = int(round((2.4 + 1.3 * (1.1 - q)) * matches * max(0.6, rng.gauss(1.0, 0.12))))
    clean_sheets = int(round((0.18 + 0.28 * q) * matches * max(0.4, rng.gauss(1.0, 0.18))))
    return saves, min(clean_sheets, int(matches))


def _history(rng: random.Random, cur: dict, minutes: int) -> dict:
    """Two prior-season subdocuments with a plausible trend around current output."""
    hist = {}
    for season, drift in (("2024-25", rng.uniform(0.75, 1.1)), ("2023-24", rng.uniform(0.6, 1.15))):
        m = int(minutes * max(0.35, min(1.15, rng.gauss(drift, 0.1))))
        f = (m / 90.0)
        g_rate = (cur["goals"] / (minutes / 90.0)) if minutes else 0
        a_rate = (cur["assists"] / (minutes / 90.0)) if minutes else 0
        hist[season] = {
            "minutes": m,
            "goals": int(round(g_rate * f * max(0.4, rng.gauss(drift, 0.15)))),
            "assists": int(round(a_rate * f * max(0.4, rng.gauss(drift, 0.15)))),
            "xg": round(g_rate * f * max(0.4, rng.gauss(drift, 0.1)), 1),
            "xa": round(a_rate * f * max(0.4, rng.gauss(drift, 0.1)), 1),
        }
    return hist


DOUBT_NOTES = [
    "hamstring tightness — being assessed day-to-day",
    "minor ankle knock picked up in club training",
    "illness this week, expected to return to full training",
    "groin fatigue — managed minutes at club level",
    "bruised foot, walking without discomfort",
    "quad strain — light training only",
]
OUT_NOTES = [
    "ACL rehabilitation — ruled out of the tournament window",
    "fractured metatarsal — out an estimated 8 weeks",
    "hamstring tear (grade 2) — out ~6 weeks",
    "shoulder surgery — season over",
    "ankle ligament damage — out 2 months",
]


def _availability(rng: random.Random) -> dict:
    """~8% doubt, ~4% out, rest fit (deterministic draw per player)."""
    r = rng.random()
    if r < 0.04:
        return {"status": "out", "note": rng.choice(OUT_NOTES)}
    if r < 0.12:
        return {"status": "doubt", "note": rng.choice(DOUBT_NOTES)}
    return {"status": "fit", "note": ""}


# ---------------------------------------------------------------------------
# Percentiles (0-100, within pos_group across the WHOLE dataset)
# ---------------------------------------------------------------------------

def compute_percentiles(players: list[dict]) -> None:
    """Attach percentiles in-place. Keys: PER90_KEYS for all; GKs additionally get
    'saves' (per-90 based) and 'clean_sheets' percentiles within the GK group."""
    groups: dict[str, list[dict]] = {}
    for p in players:
        groups.setdefault(p["pos_group"], []).append(p)

    def pct_rank(values: list[float], v: float) -> int:
        n = len(values)
        if n <= 1:
            return 50
        below = sum(1 for x in values if x < v)
        equal = sum(1 for x in values if x == v)
        return int(round(100.0 * (below + 0.5 * (equal - 1)) / (n - 1)))

    for grp, members in groups.items():
        for key in PER90_KEYS:
            vals = [m["per90"][key] for m in members]
            for m in members:
                m.setdefault("percentiles", {})[key] = pct_rank(vals, m["per90"][key])
        if grp == "GK":
            for key in ("saves", "clean_sheets"):
                vals = [m["stats"][key] / max(m["minutes"], 1) for m in members]
                for m in members:
                    v = m["stats"][key] / max(m["minutes"], 1)
                    m["percentiles"][key] = pct_rank(vals, v)


# ---------------------------------------------------------------------------
# profile_text: 2-3 sentence tactical profile from strongest/weakest percentiles
# ---------------------------------------------------------------------------

ROLE_LABEL = {
    "GK": ["goalkeeper", "shot-stopper", "no.1 candidate"],
    "CB": ["centre-back", "central defender"],
    "LB": ["left-back", "left-sided defender"], "RB": ["right-back", "right-sided defender"],
    "LWB": ["left wing-back"], "RWB": ["right wing-back"],
    "CDM": ["holding midfielder", "defensive midfielder", "no.6"],
    "CM": ["central midfielder", "box-to-box midfielder"],
    "CAM": ["attacking midfielder", "creative no.10"],
    "LW": ["left winger", "wide forward"], "RW": ["right winger", "wide attacker"],
    "ST": ["striker", "centre-forward", "no.9"], "CF": ["centre-forward", "false nine"],
}

def _ord(n: int) -> str:
    """1 -> '1st', 2 -> '2nd', 33 -> '33rd', 12 -> '12th'."""
    if 10 <= n % 100 <= 20:
        suffix = "th"
    else:
        suffix = {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


# All strength phrases are VERB phrases so they compose as "He {a}, and {b}."
STRENGTH_PHRASES = {
    "goals": ["offers elite goal output ({p} pct goals)", "finishes ruthlessly ({p} pct goals)",
              "delivers goals at a top rate ({p} pct goals)"],
    "assists": ["creates goals for teammates ({p} pct assists)",
                "racks up assists ({p} pct assists)"],
    "xg": ["gets into high-value shooting positions ({p} pct xG)",
           "generates elite chance quality ({p} pct xG)"],
    "xa": ["creates big chances ({p} pct xA)", "supplies dangerous service ({p} pct xA)"],
    "key_passes": ["constantly finds passes into danger areas ({p} pct key passes)",
                   "unlocks defences with his passing ({p} pct key passes)"],
    "prog_carries": ["carries the ball upfield relentlessly ({p} pct progressive carries)",
                     "drives his team forward on the dribble ({p} pct progressive carries)"],
    "tackles": ["wins his duels ({p} pct tackles)",
                "breaks up play tenaciously ({p} pct tackles)"],
    "press_regains": ["presses relentlessly out of possession ({p} pct pressure regains)",
                      "hunts the ball high ({p} pct pressure regains)"],
    "saves": ["produces saves at an elite rate ({p} pct saves per 90)",
              "keeps his side in games with big stops ({p} pct saves per 90)"],
    "clean_sheets": ["delivers clean sheets consistently ({p} pct clean-sheet rate)",
                     "protects his goal well ({p} pct clean-sheet rate)"],
}

WEAKNESS_PHRASES = {
    "goals": ["his goal return remains modest ({p} pct goals)"],
    "assists": ["his assist numbers are thin ({p} pct assists)"],
    "xg": ["he rarely gets into premium shooting spots ({p} pct xG)"],
    "xa": ["his chance creation is limited ({p} pct xA)"],
    "key_passes": ["final-third passing is not his game ({p} pct key passes)"],
    "prog_carries": ["he offers little ball progression ({p} pct progressive carries)"],
    "tackles": ["his defensive contribution is light ({p} pct tackles)"],
    "press_regains": ["his pressing intensity is below par ({p} pct pressure regains)"],
}

OPENERS = ["{adj} {role}.", "A {adj2} {role} for {club}.", "{age}-year-old {role} at {club}."]
ADJ_BY_TIER = {1: ["Elite", "World-class"], 2: ["High-level", "Established"],
               3: ["Solid", "Reliable"], 4: ["Capable", "Developing"], 5: ["Experienced", "Fringe"]}
ADJ2_BY_TIER = {1: ["standout", "talismanic"], 2: ["consistent", "influential"],
                3: ["dependable", "steady"], 4: ["hard-working", "promising"], 5: ["veteran", "squad-depth"]}

AVAIL_SENT = {
    "fit": ["Fully fit and available for selection.", "No fitness concerns entering camp.", ""],
    "doubt": ["Carries a fitness doubt: {note}.", "Flagged by medical staff — {note}."],
    "out": ["Currently unavailable: {note}.", "Ruled out — {note}."],
}


def build_profile_text(rng: random.Random, p: dict, tier: int) -> str:
    """2-3 varied sentences from the player's strongest/weakest percentiles."""
    pcts = p["percentiles"]
    if p["pos_group"] == "GK":
        # only keeper-relevant stats — no praise for outfield numbers a GK doesn't have
        relevant = {k: pcts[k] for k in ("saves", "clean_sheets") if k in pcts}
        weak_pool = {}
    else:
        relevant = {k: pcts[k] for k in PER90_KEYS}
        weak_pool = relevant
    # only call something a strength if it's actually strong (>=55th pct)
    strengths = [kv for kv in sorted(relevant.items(), key=lambda kv: -kv[1]) if kv[1] >= 55][:2]
    weakest = min(weak_pool.items(), key=lambda kv: kv[1]) if weak_pool else None

    role = rng.choice(ROLE_LABEL.get(p["position"], [p["position"]]))
    opener = rng.choice(OPENERS).format(
        adj=rng.choice(ADJ_BY_TIER[tier]), adj2=rng.choice(ADJ2_BY_TIER[tier]),
        role=role, club=p["club"], age=p["age"])

    s_parts = [rng.choice(STRENGTH_PHRASES[k]).format(p=_ord(v)) for k, v in strengths]
    if len(s_parts) == 2:
        mid = rng.choice(["He {a}, and {b}.", "He {a}; he also {b}.", "He {a} — and {b} too."])
        strength_sentence = mid.format(a=s_parts[0], b=s_parts[1])
    elif len(s_parts) == 1:
        strength_sentence = f"He {s_parts[0]}."
    else:
        pretty = {"xg": "xG", "xa": "xA", "key_passes": "key passes",
                  "prog_carries": "progressive carrying", "press_regains": "pressing",
                  "clean_sheets": "clean-sheet rate"}
        best_k, best_v = max(relevant.items(), key=lambda kv: kv[1])
        strength_sentence = (f"His statistical profile is modest across the board, with "
                             f"{pretty.get(best_k, best_k)} his strongest suit ({_ord(best_v)} pct).")

    sentences = [opener, strength_sentence]
    if weakest and weakest[1] < 35 and rng.random() < 0.8:
        w = rng.choice(WEAKNESS_PHRASES[weakest[0]]).format(p=_ord(weakest[1]))
        sentences.append(rng.choice(["That said, ", "On the flip side, ", "However, "]) + w + ".")
    else:
        avail = p["availability"]
        tmpl = rng.choice(AVAIL_SENT[avail["status"]])
        if tmpl:
            sentences.append(tmpl.format(note=avail["note"]))
    return " ".join(s for s in sentences if s)


# ---------------------------------------------------------------------------
# Main build
# ---------------------------------------------------------------------------

def build_player(rng: random.Random, nation: str, seq: int, row: tuple) -> tuple[dict, int]:
    name, position, club, league, age, tier = row
    pos_group = POS_TO_GROUP[position]
    q = _quality(rng, tier)
    minutes = _minutes(rng, tier)
    availability = _availability(rng)
    if availability["status"] == "out":
        minutes = int(minutes * rng.uniform(0.45, 0.75))  # injured players played less

    rates = _per90_rates(rng, position, pos_group, q)
    stats = _totals_from_rates(rates, minutes)
    per90 = _recompute_per90(stats, minutes)

    if pos_group == "GK":
        saves, cs = _gk_stats(rng, q, minutes)
        stats["saves"], stats["clean_sheets"] = saves, cs
    else:
        stats["saves"], stats["clean_sheets"] = 0, 0

    player = {
        "player_id": f"{nation.lower()}-{seq:04d}",
        "name": name,
        "nation": nation,
        "club": club,
        "league": league,
        "position": position,
        "pos_group": pos_group,
        "age": age,
        "minutes": minutes,
        "stats": stats,
        "per90": per90,
        "percentiles": {},          # filled by compute_percentiles
        "history": _history(rng, stats, minutes),
        "availability": availability,
        "profile_text": "",         # filled after percentiles exist
    }
    return player, tier


def main() -> None:
    rng = random.Random(SEED)
    players: list[dict] = []
    tiers: dict[str, int] = {}

    for nation, pool in (("USA", USA_POOL), ("England", ENG_POOL)):
        for i, row in enumerate(pool, start=1):
            p, tier = build_player(rng, nation, i, row)
            players.append(p)
            tiers[p["player_id"]] = tier

    compute_percentiles(players)

    # profile text needs percentiles; use a fresh per-player-seeded rng for stability
    for p in players:
        prng = random.Random(f"{SEED}:{p['player_id']}")
        p["profile_text"] = build_profile_text(prng, p, tiers[p["player_id"]])

    OUT_PATH.write_text(json.dumps(players, indent=2), encoding="utf-8")

    by = {}
    for p in players:
        by.setdefault((p["nation"], p["pos_group"]), 0)
        by[(p["nation"], p["pos_group"])] += 1
    avail = {"fit": 0, "doubt": 0, "out": 0}
    for p in players:
        avail[p["availability"]["status"]] += 1
    print(f"Wrote {len(players)} players -> {OUT_PATH}")
    for (nation, grp), n in sorted(by.items()):
        print(f"  {nation:8s} {grp}: {n}")
    print(f"  availability: {avail}")


if __name__ == "__main__":
    main()
