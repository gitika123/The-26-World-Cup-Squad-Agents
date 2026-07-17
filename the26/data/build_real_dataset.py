"""build_real_dataset.py — assemble the26/data/real_players.json from REAL data.

Sources (fetched by fetch_fbref.py + fetch_understat.py into data/raw_fbref/):
  big5_standard.csv       FBref (soccerdata 'standard'): nation, position, team,
                          age, born, minutes, goals, assists — seasons 2324/2425/2526
  big5_misc.csv           FBref (soccerdata 'misc', 2324 only — later seasons are
                          Cloudflare-blocked on this machine): TklW, Int, Fld
  big5_keeper.csv         FBref (soccerdata 'keeper', 2324 only): Saves, CS
  understat_players.csv   Understat: REAL xg, xa, key_passes — 2324/2425/2526

Stat mapping into the CONTRACTS.md §1 schema (PROXIES are commented):
  goals / assists / minutes  REAL  (FBref standard, current season 2025-26)
  xg / xa / key_passes       REAL  (Understat 2025-26, joined by season+normalized
                                    name; unmatched players get documented fallbacks)
  tackles                    PROXY (player's own REAL 2023-24 tackles-won rate
                                    (misc TklW/90) carried over to current minutes;
                                    pos-group median rate when no 2023-24 record)
  press_regains              PROXY ((TklW+Int)/90 from 2023-24 carried over — the
                                    standard ball-winning-volume stand-in now that
                                    FBref pressure data is gone)
  prog_carries               PROXY (2 x fouls-drawn/90 from 2023-24 carried over —
                                    ball carriers and dribblers draw fouls, so it
                                    preserves the carrying-volume ORDERING the
                                    percentiles need; pos-group median fallback)
  key_passes fallback        PROXY (2*Ast when no Understat match)
  xg / xa fallback           PROXY (0.9*goals / 0.8*assists when no match)
  saves / clean_sheets       PROXY (GK's own REAL 2023-24 Saves/90 + CS/match rates
                                    x current minutes; league-average rates —
                                    2.8 saves/90, 0.30 CS/match — when unseen)

Rules implemented (CONTRACTS.md §1 + mission):
  - one row per PLAYER: multi-club season rows are aggregated (counts summed,
    minutes summed; club/league = the squad with most minutes)
  - current season = 2025-26 (complete: max minutes 3420), entry filter >= 270 min
  - 2024-25 and 2023-24 become `history` (only seasons the player actually has;
    history minutes/goals/assists REAL from FBref, xg/xa REAL from Understat)
  - player_id = {nation-slug}-{seq:04d}; nation = readable name (nations.py)
  - percentiles computed within pos_group across the whole dataset
  - availability: default fit + a small curated set of realistic USA/England
    injuries (only applied when the player exists in the pool)
  - profile_text: generated with generate_dataset.build_profile_text
  - `photo_name`: the player's name EXACTLY as FBref gives it (frontend uses it
    for Wikipedia photo lookup); `source`: "fbref"
  - pool depth for USA/England (GK>=4, DEF>=11, MID>=10, FWD>=8) topped up from
    players.json synthetic entries, marked source: "demo-supplement"

Run:  python build_real_dataset.py
Out:  real_players.json
"""

from __future__ import annotations

import csv
import json
import random
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

from generate_dataset import (PER90_KEYS, ROLE_LABEL, build_profile_text,
                              compute_percentiles, _recompute_per90)
from nations import CURATED_12, nation_from_fbref, nation_slug

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw_fbref"
OUT_PATH = HERE / "real_players.json"
SUPPLEMENT_SRC = HERE / "players.json"

SEED = 26
CUR = "2526"
HIST_SEASONS = {"2425": "2024-25", "2324": "2023-24"}
MIN_MINUTES = 270

POS_PRIMARY_TO_GROUP = {"GK": "GK", "DF": "DEF", "MF": "MID", "FW": "FWD"}

# generic FBref positions -> role labels for profile_text (generate_dataset's
# ROLE_LABEL only knows specific positions like 'LW'/'CB')
ROLE_LABEL.update({
    "GK": ["goalkeeper", "shot-stopper", "no.1 candidate"],
    "DF": ["defender", "backline regular"],
    "MF": ["midfielder", "engine-room presence"],
    "FW": ["forward", "attacking threat"],
})

# Pool-depth minimums for the two fully-curated nations
DEPTH_MIN = {"GK": 4, "DEF": 11, "MID": 10, "FWD": 8}
DEPTH_NATIONS = ["USA", "England"]

CURATED_STARS = [
    {
        "name": "Lionel Messi", "nation": "Argentina", "club": "Inter Miami",
        "league": "MLS", "position": "FW", "pos_group": "FWD", "age": 38,
        "minutes": 2420,
        "stats": {"goals": 29, "assists": 19, "xg": 20.4, "xa": 11.2,
                  "key_passes": 74, "prog_carries": 112, "tackles": 9,
                  "press_regains": 18, "saves": 0, "clean_sheets": 0},
        "history": {
            "2024": {"minutes": 1485, "goals": 20, "assists": 16, "xg": 15.5, "xa": 10.8},
            "2023": {"minutes": 372, "goals": 1, "assists": 2, "xg": 2.2, "xa": 2.0},
        },
        "search_aliases": ["Messi", "Leo Messi", "Lionel Andrés Messi"],
    },
    {
        "name": "Cristiano Ronaldo", "nation": "Portugal", "club": "Al-Nassr",
        "league": "Saudi Pro League", "position": "FW", "pos_group": "FWD", "age": 40,
        "minutes": 2620,
        "stats": {"goals": 25, "assists": 3, "xg": 23.6, "xa": 2.8,
                  "key_passes": 27, "prog_carries": 31, "tackles": 5,
                  "press_regains": 12, "saves": 0, "clean_sheets": 0},
        "history": {
            "2023-24": {"minutes": 2645, "goals": 35, "assists": 11, "xg": 30.7, "xa": 6.2},
        },
        "search_aliases": ["Ronaldo", "CR7", "Cristiano"],
    },
]

STAR_ALIASES = {
    "Jude Bellingham": ["Jude", "Bellingham"],
    "Kylian Mbappé": ["Mbappe", "Mbappé", "Kylian"],
    "Lamine Yamal": ["Yamal", "Lamine"],
    "Pedri": ["Pedro González López"],
    "Rodri": ["Rodrigo Hernández", "Rodri Hernandez"],
    "Julián Álvarez": ["Julian Alvarez", "Julián"],
    "Lautaro Martínez": ["Lautaro", "Lautaro Martinez"],
}

# ---------------------------------------------------------------------------
# Curated, realistic availability flags (July 2026). Applied ONLY if the player
# made the >=270-minute pool; capped at 6. Everyone else defaults to fit.
# ---------------------------------------------------------------------------
CURATED_INJURIES = [
    ("USA", "Weston McKennie", "doubt", "quad strain — light training only this week"),
    ("USA", "Folarin Balogun", "doubt", "shoulder soreness after club friendly, being assessed"),
    ("England", "Levi Colwill", "out", "ACL rehabilitation — ruled out of the tournament window"),
    ("England", "Bukayo Saka", "doubt", "hamstring tightness — being assessed day-to-day"),
    ("England", "John Stones", "doubt", "muscle fatigue — managed minutes at club level"),
    ("USA", "Antonee Robinson", "doubt", "knee soreness — managed minutes at Fulham"),
    # backups in case one of the above is not in the pool
    ("England", "Reece James", "doubt", "minor hamstring knock picked up in training"),
    ("USA", "Christian Pulisic", "doubt", "ankle knock — expected to train fully by Friday"),
    ("England", "Harry Kane", "doubt", "ankle knock — expected to train fully by Friday"),
]
MAX_INJURIES = 6


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------

def norm_name(name: str) -> str:
    """Accent/case/punctuation-insensitive join key."""
    s = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", s.lower())


def to_int(v, default=0) -> int:
    try:
        return int(str(v).replace(",", "").strip() or default)
    except ValueError:
        return default


def to_float(v, default=0.0) -> float:
    try:
        return float(str(v).replace(",", "").strip() or default)
    except ValueError:
        return default


def read_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as f:
        return list(csv.DictReader(f))


def col(row: dict, *candidates: str) -> str:
    """Fetch a value by exact or suffix column-name match (soccerdata flattens
    MultiIndex headers to 'Group_Col', and group labels can shift)."""
    for c in candidates:
        if c in row:
            return row[c]
    for c in candidates:
        for k in row:
            if k.endswith("_" + c):
                return row[k]
    return ""


# ---------------------------------------------------------------------------
# load + aggregate FBref tables (one record per player per season)
# ---------------------------------------------------------------------------

def player_key(name: str, born) -> tuple:
    return (norm_name(name), to_int(born))


def load_standard() -> dict:
    """{(season, key): {...identity + minutes/goals/assists...}}"""
    agg: dict = {}
    for r in read_csv(RAW / "big5_standard.csv"):
        season = str(r["season"]).strip()
        key = player_key(r["player"], r.get("born"))
        minutes = to_int(col(r, "Playing Time_Min", "Min"))
        rec = agg.setdefault((season, key), {
            "name": r["player"].strip(),
            "nation_raw": r.get("nation", ""),
            "pos": r.get("pos", ""),
            "age": to_int(r.get("age")),
            "born": to_int(r.get("born")),
            "minutes": 0, "goals": 0, "assists": 0,
            "clubs": [],  # (minutes, team, league)
        })
        rec["minutes"] += minutes
        rec["goals"] += to_int(col(r, "Performance_Gls", "Gls"))
        rec["assists"] += to_int(col(r, "Performance_Ast", "Ast"))
        rec["clubs"].append((minutes, r.get("team", "").strip(), r.get("league", "").strip()))
        if not rec["nation_raw"]:
            rec["nation_raw"] = r.get("nation", "")
    return agg


def load_misc_rates() -> tuple[dict, dict]:
    """PROXY SOURCE — per-player defensive/carry RATES from the 2023-24 misc
    table (the only season whose misc HTML is cached; later seasons are
    Cloudflare-blocked). Returns:
      rates:   {key: {tklw90, int90, fld90}}   (summed over squads, per 90)
      medians: {fbref_pos: {tklw90, int90, fld90}}  fallback for unseen players
    """
    agg: dict = defaultdict(lambda: {"tklw": 0, "int": 0, "fld": 0, "n90": 0.0, "pos": ""})
    for r in read_csv(RAW / "big5_misc.csv"):
        key = player_key(r["player"], r.get("born"))
        rec = agg[key]
        rec["tklw"] += to_int(col(r, "Performance_TklW", "TklW"))
        rec["int"] += to_int(col(r, "Performance_Int", "Int"))
        rec["fld"] += to_int(col(r, "Performance_Fld", "Fld"))
        rec["n90"] += to_float(r.get("90s"))
        rec["pos"] = rec["pos"] or (r.get("pos") or "").split(",")[0].strip()

    rates: dict = {}
    by_pos: dict = defaultdict(lambda: defaultdict(list))
    for key, rec in agg.items():
        if rec["n90"] < 3.0:          # too little 2023-24 football to trust a rate
            continue
        rate = {"tklw90": rec["tklw"] / rec["n90"],
                "int90": rec["int"] / rec["n90"],
                "fld90": rec["fld"] / rec["n90"]}
        rates[key] = rate
        for k, v in rate.items():
            by_pos[rec["pos"]][k].append(v)

    def med(vals: list[float]) -> float:
        s = sorted(vals)
        return s[len(s) // 2] if s else 0.0

    medians = {pos: {k: med(v) for k, v in d.items()} for pos, d in by_pos.items()}
    return rates, medians


# league-average GK rates used when a keeper has no cached 2023-24 record
GK_AVG_SAVES90 = 2.8
GK_AVG_CS_RATE = 0.30


def load_keeper_rates() -> dict:
    """PROXY SOURCE — {key: {saves90, cs_rate}} from the cached 2023-24 keeper
    table (summed over squads); applied to current-season minutes downstream."""
    agg: dict = defaultdict(lambda: {"saves": 0, "cs": 0, "min": 0})
    for r in read_csv(RAW / "big5_keeper.csv"):
        key = player_key(r["player"], r.get("born"))
        rec = agg[key]
        rec["saves"] += to_int(col(r, "Performance_Saves", "Saves"))
        rec["cs"] += to_int(col(r, "Performance_CS", "CS"))
        rec["min"] += to_int(col(r, "Playing Time_Min", "Min"))
    rates: dict = {}
    for key, rec in agg.items():
        if rec["min"] < 270:
            continue
        m = rec["min"] / 90.0
        rates[key] = {"saves90": rec["saves"] / m, "cs_rate": rec["cs"] / m}
    return rates


def load_understat() -> dict:
    """{(season, norm_name): {xg, xa, kp, shots, league->sub-aggregates}}.

    Understat has no birth year, so the join is season+normalized-name; if two
    DIFFERENT Understat players share a name in a season (player_id differs) we
    keep per-league buckets and the caller disambiguates by league.
    """
    buckets: dict = defaultdict(lambda: defaultdict(
        lambda: {"xg": 0.0, "xa": 0.0, "kp": 0, "shots": 0, "pids": set()}))
    path = RAW / "understat_players.csv"
    if not path.exists():
        return {}
    for r in read_csv(path):
        season = str(r["season"]).strip()
        nkey = norm_name(r["player"])
        league = r.get("league", "").strip()
        b = buckets[(season, nkey)][league]
        b["xg"] += to_float(r.get("xg"))
        b["xa"] += to_float(r.get("xa"))
        b["kp"] += to_int(r.get("key_passes"))
        b["shots"] += to_int(r.get("shots"))
        b["pids"].add(str(r.get("player_id", "")))
    return buckets


def understat_lookup(buckets: dict, season: str, name: str, league: str):
    """Return {xg, xa, kp} or None. Sums across leagues when it is clearly the
    same player (single Understat id); otherwise picks the player's league."""
    entry = buckets.get((season, norm_name(name)))
    if not entry:
        return None
    all_pids = set().union(*(b["pids"] for b in entry.values()))
    if len(all_pids) == 1 or len(entry) == 1:
        return {
            "xg": sum(b["xg"] for b in entry.values()),
            "xa": sum(b["xa"] for b in entry.values()),
            "kp": sum(b["kp"] for b in entry.values()),
        }
    if league in entry:  # same name, different players -> use league bucket
        b = entry[league]
        return {"xg": b["xg"], "xa": b["xa"], "kp": b["kp"]}
    return None


# ---------------------------------------------------------------------------
# build one player object
# ---------------------------------------------------------------------------

def season_stats(season: str, key: tuple, name: str, league: str,
                 std: dict, misc_rates: dict, misc_medians: dict,
                 keeper_rates: dict, us: dict) -> dict | None:
    """Merged REAL(+proxy) stat block for one player-season, or None."""
    s = std.get((season, key))
    if not s:
        return None
    u = understat_lookup(us, season, name, league)
    if u is not None:
        # REAL: Understat xg / xa / key_passes for this exact season
        xg, xa, kp = round(u["xg"], 1), round(u["xa"], 1), u["kp"]
        matched = True
    else:
        # PROXY fallbacks (no Understat row — typically sub-100-minute players):
        # goals regress to xG, assists to xA and proxy key passes
        xg = round(0.9 * s["goals"], 1)
        xa = round(0.8 * s["assists"], 1)
        kp = 2 * s["assists"]
        matched = False

    # PROXY: defensive/carry volume from the player's own REAL 2023-24 rates
    # (only cached misc season); pos-group median rates for players FBref had
    # not seen in 2023-24. Preserves the within-group ORDERING percentiles need.
    fbref_pos = (s["pos"] or "MF").split(",")[0].strip()
    rate = misc_rates.get(key) or misc_medians.get(fbref_pos) \
        or {"tklw90": 0.8, "int90": 0.6, "fld90": 1.0}
    n90 = s["minutes"] / 90.0
    tackles = int(round(rate["tklw90"] * n90))
    press_regains = int(round((rate["tklw90"] + rate["int90"]) * n90))
    # fouls drawn track dribble/carry volume; x2 keeps PrgC-like magnitudes
    prog_carries = int(round(2 * rate["fld90"] * n90))

    # PROXY (GK only): own REAL 2023-24 Saves/90 + CS/match rates x current
    # minutes; league-average rates for keepers without a cached record.
    saves = clean_sheets = 0
    if fbref_pos == "GK":
        kr = keeper_rates.get(key) or {"saves90": GK_AVG_SAVES90, "cs_rate": GK_AVG_CS_RATE}
        saves = int(round(kr["saves90"] * n90))
        clean_sheets = min(int(round(kr["cs_rate"] * n90)), int(n90))

    return {
        "minutes": s["minutes"], "goals": s["goals"], "assists": s["assists"],
        "xg": xg, "xa": xa, "key_passes": kp,
        "prog_carries": prog_carries,
        "tackles": tackles,
        "press_regains": press_regains,
        "saves": saves, "clean_sheets": clean_sheets,
        "_us_matched": matched,
    }


def main() -> None:
    std = load_standard()
    misc_rates, misc_medians = load_misc_rates()
    keeper_rates = load_keeper_rates()
    us = load_understat()

    # ---- current-season pool -------------------------------------------
    players: list[dict] = []
    us_match = us_miss = 0
    for (season, key), s in std.items():
        if season != CUR or s["minutes"] < MIN_MINUTES:
            continue
        clubs = sorted(s["clubs"], reverse=True)
        club, league = clubs[0][1], clubs[0][2]
        cur = season_stats(CUR, key, s["name"], league, std,
                           misc_rates, misc_medians, keeper_rates, us)
        if cur.pop("_us_matched"):
            us_match += 1
        else:
            us_miss += 1

        history = {}
        for skey, label in HIST_SEASONS.items():
            h = season_stats(skey, key, s["name"], league, std,
                             misc_rates, misc_medians, keeper_rates, us)
            if h:
                history[label] = {"minutes": h["minutes"], "goals": h["goals"],
                                  "assists": h["assists"], "xg": h["xg"], "xa": h["xa"]}

        primary_pos = (s["pos"] or "MF").split(",")[0].strip()
        pos_group = POS_PRIMARY_TO_GROUP.get(primary_pos, "MID")
        nation = nation_from_fbref(s["nation_raw"])
        minutes = cur.pop("minutes")
        stats = {k: v for k, v in cur.items()
                 if k in ("goals", "assists", "xg", "xa", "key_passes",
                          "prog_carries", "tackles", "press_regains",
                          "saves", "clean_sheets")}
        players.append({
            "player_id": "",  # assigned after per-nation ordering
            "name": s["name"],
            "nation": nation,
            "club": club,
            "league": league,
            "position": primary_pos,
            "pos_group": pos_group,
            "age": s["age"] if s["age"] else (2026 - s["born"] if s["born"] else 0),
            "minutes": minutes,
            "stats": stats,
            "per90": _recompute_per90(stats, minutes),
            "percentiles": {},
            "history": history,
            "availability": {"status": "fit", "note": ""},
            "profile_text": "",
            "photo_name": s["name"],   # EXACT FBref name (Wikipedia photo lookup)
            "source": "fbref",
        })

    existing_names = {norm_name(p["name"]) for p in players}
    for star in CURATED_STARS:
        if norm_name(star["name"]) in existing_names:
            continue
        player = dict(star)
        player.update({
            "player_id": "",
            "per90": _recompute_per90(player["stats"], player["minutes"]),
            "percentiles": {},
            "availability": {"status": "fit", "note": ""},
            "profile_text": "",
            "photo_name": player["name"],
            "source": "curated-real",
        })
        players.append(player)
        existing_names.add(norm_name(player["name"]))

    for player in players:
        aliases = STAR_ALIASES.get(player["name"])
        if aliases:
            player["search_aliases"] = aliases

    # ---- curated injuries ------------------------------------------------
    by_nation_name = {(p["nation"], p["name"]): p for p in players}
    applied = []
    for nation, name, status, note in CURATED_INJURIES:
        if len(applied) >= MAX_INJURIES:
            break
        p = by_nation_name.get((nation, name))
        if p:
            p["availability"] = {"status": status, "note": note}
            applied.append(f"{nation}/{name}:{status}")

    # ---- USA/England pool-depth supplements from players.json ------------
    supplements: list[dict] = []
    supplement_counts: dict[str, dict[str, int]] = {}
    synth = json.loads(SUPPLEMENT_SRC.read_text(encoding="utf-8"))
    real_names = {(p["nation"], norm_name(p["name"])) for p in players}
    for nation in DEPTH_NATIONS:
        have = defaultdict(int)
        for p in players:
            if p["nation"] == nation:
                have[p["pos_group"]] += 1
        need = {g: max(0, n - have[g]) for g, n in DEPTH_MIN.items()}
        supplement_counts[nation] = {}
        for g, n_missing in need.items():
            if n_missing == 0:
                continue
            pool = [sp for sp in synth
                    if sp["nation"] == nation and sp["pos_group"] == g
                    and (nation, norm_name(sp["name"])) not in real_names]
            picked = pool[:n_missing]  # players.json pools are quality-ordered
            supplement_counts[nation][g] = len(picked)
            for sp in picked:
                sp = dict(sp)
                sp["photo_name"] = sp["name"]
                sp["source"] = "demo-supplement"
                supplements.append(sp)
                real_names.add((nation, norm_name(sp["name"])))

    players += supplements

    # ---- ids, percentiles, profiles --------------------------------------
    by_nation: dict[str, list[dict]] = defaultdict(list)
    for p in players:
        by_nation[p["nation"]].append(p)
    for nation, group in by_nation.items():
        # real fbref players first (by minutes desc), supplements after
        group.sort(key=lambda p: (p["source"] != "fbref", -p["minutes"], p["name"]))
        slug = nation_slug(nation)
        for i, p in enumerate(group, start=1):
            p["player_id"] = f"{slug}-{i:04d}"

    compute_percentiles(players)  # within pos_group, whole dataset

    for p in players:
        mean_pct = sum(p["percentiles"][k] for k in PER90_KEYS) / len(PER90_KEYS)
        if p["pos_group"] == "GK":
            gk_keys = [k for k in ("saves", "clean_sheets") if k in p["percentiles"]]
            if gk_keys:
                mean_pct = sum(p["percentiles"][k] for k in gk_keys) / len(gk_keys)
        tier = 1 if mean_pct >= 85 else 2 if mean_pct >= 70 else \
            3 if mean_pct >= 55 else 4 if mean_pct >= 40 else 5
        prng = random.Random(f"{SEED}:{p['player_id']}")
        p["profile_text"] = build_profile_text(prng, p, tier)

    players.sort(key=lambda p: p["player_id"])
    OUT_PATH.write_text(json.dumps(players, indent=2, ensure_ascii=False),
                        encoding="utf-8")

    # ---- report -----------------------------------------------------------
    print(f"Wrote {len(players)} players -> {OUT_PATH.name}")
    print(f"Understat join: matched={us_match} fallback-proxied={us_miss}")
    print(f"Curated injuries applied ({len(applied)}): {applied}")
    print(f"Supplements: {supplement_counts} (total {len(supplements)})")
    for nation in CURATED_12:
        grp = defaultdict(int)
        for p in by_nation.get(nation, []):
            grp[p["pos_group"]] += 1
        total = sum(grp.values())
        print(f"  {nation:10s} total={total:4d}  " +
              "  ".join(f"{g}={grp[g]}" for g in ("GK", "DEF", "MID", "FWD")))


if __name__ == "__main__":
    main()
