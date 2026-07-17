"""vectors.py — deterministic featurization for Qdrant named vectors (CONTRACTS.md §2).

Builds three named vectors per player, entirely from the player JSON object
(percentiles / per90 / history / availability). NO embedding model, NO downloads,
NO API keys — pure arithmetic, so it is byte-stable across runs and machines.

All vector values are normalized to [0, 1]; collection uses cosine distance.

  style      16-dim  — WHAT the player does (playing-style fingerprint)
  form        8-dim  — HOW WELL right now (current output + season-on-season trend)
  durability  4-dim  — CAN they be relied on (minutes load, history, fitness, age)
"""

from __future__ import annotations

PER90_KEYS = ["goals", "assists", "xg", "xa", "key_passes",
              "prog_carries", "tackles", "press_regains"]

POS_GROUPS = ["GK", "DEF", "MID", "FWD"]

# Soft caps used to squash raw per90 rates into [0,1] for the form vector.
# Chosen so an elite season lands near ~0.9 (values above the cap clip to 1.0).
_PER90_CAPS = {"goals": 0.9, "assists": 0.6, "xg": 0.85, "xa": 0.55,
               "key_passes": 3.5, "prog_carries": 6.0}

_FULL_SEASON_MINUTES = 3400.0  # ~38 matches * 90


def _clip01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def style_vector(player: dict) -> list[float]:
    """16-dim playing-style fingerprint. Layout:

      [0..7]   the 8 contract percentiles / 100, in PER90_KEYS order
               (goals, assists, xg, xa, key_passes, prog_carries, tackles, press_regains)
      [8..11]  pos_group one-hot (GK, DEF, MID, FWD) — keeps same-role players close,
               which is what the Recommend-API replacement search wants
      [12]     finishing threat   = mean(goals, xg percentiles) / 100
      [13]     creation           = mean(assists, xa, key_passes percentiles) / 100
      [14]     ball progression   = prog_carries percentile / 100
      [15]     defensive activity = mean(tackles, press_regains percentiles) / 100
    """
    pct = player["percentiles"]
    v = [pct.get(k, 0) / 100.0 for k in PER90_KEYS]
    v += [1.0 if player["pos_group"] == g else 0.0 for g in POS_GROUPS]
    v.append((pct.get("goals", 0) + pct.get("xg", 0)) / 200.0)
    v.append((pct.get("assists", 0) + pct.get("xa", 0) + pct.get("key_passes", 0)) / 300.0)
    v.append(pct.get("prog_carries", 0) / 100.0)
    v.append((pct.get("tackles", 0) + pct.get("press_regains", 0)) / 200.0)
    return [round(_clip01(x), 4) for x in v]


def form_vector(player: dict) -> list[float]:
    """8-dim current-form vector. Layout:

      [0]  minutes share of a full season (minutes / 3400, clipped)
      [1]  goals per90        / 0.9 cap
      [2]  assists per90      / 0.6 cap
      [3]  xg per90           / 0.85 cap
      [4]  xa per90           / 0.55 cap
      [5]  key_passes per90   / 3.5 cap
      [6]  goal-involvement trend vs most recent history season:
           0.5 = flat, >0.5 improving, <0.5 declining (ratio squashed into [0,1])
      [7]  minutes trend vs most recent history season (same squashing)
    """
    p90 = player["per90"]
    v = [player["minutes"] / _FULL_SEASON_MINUTES]
    for k in ("goals", "assists", "xg", "xa", "key_passes"):
        v.append(p90[k] / _PER90_CAPS[k])

    seasons = sorted(player.get("history", {}).keys(), reverse=True)  # most recent first
    if seasons:
        prev = player["history"][seasons[0]]
        prev_f = max(prev.get("minutes", 0), 1) / 90.0
        cur_f = max(player["minutes"], 1) / 90.0
        cur_gi = (player["stats"]["goals"] + player["stats"]["assists"]) / cur_f
        prev_gi = (prev.get("goals", 0) + prev.get("assists", 0)) / prev_f
        # ratio -> [0,1]: 0.5 means unchanged, 1.0 means >=2x improvement
        gi_trend = 0.5 if prev_gi <= 0 and cur_gi <= 0 else _clip01((cur_gi + 1e-6) / (2.0 * (prev_gi + 1e-6)))
        min_trend = _clip01(player["minutes"] / (2.0 * max(prev.get("minutes", 0), 1)))
    else:
        gi_trend, min_trend = 0.5, 0.5
    v += [gi_trend, min_trend]
    return [round(_clip01(x), 4) for x in v]


def durability_vector(player: dict) -> list[float]:
    """4-dim availability/robustness vector. Layout:

      [0]  current-season minutes load (minutes / 3400, clipped)
      [1]  average minutes load across history seasons (consistency of availability)
      [2]  availability status: fit=1.0, doubt=0.5, out=0.0
      [3]  age robustness: 1.0 in the 23-29 physical prime, tapering linearly to
           0.3 by age 18 (rawness) and by age 38 (decline)
    """
    v = [player["minutes"] / _FULL_SEASON_MINUTES]

    hist = player.get("history", {})
    if hist:
        avg = sum(s.get("minutes", 0) for s in hist.values()) / len(hist)
        v.append(avg / _FULL_SEASON_MINUTES)
    else:
        v.append(0.5)

    v.append({"fit": 1.0, "doubt": 0.5, "out": 0.0}.get(player["availability"]["status"], 0.5))

    age = player["age"]
    if 23 <= age <= 29:
        age_score = 1.0
    elif age < 23:
        age_score = 1.0 - 0.14 * (23 - age)
    else:
        age_score = 1.0 - 0.078 * (age - 29)
    v.append(max(0.3, age_score))
    return [round(_clip01(x), 4) for x in v]


VECTOR_SIZES = {"style": 16, "form": 8, "durability": 4}


def build_all_vectors(player: dict) -> dict[str, list[float]]:
    """Return {'style': [...16], 'form': [...8], 'durability': [...4]} for a player."""
    return {
        "style": style_vector(player),
        "form": form_vector(player),
        "durability": durability_vector(player),
    }
