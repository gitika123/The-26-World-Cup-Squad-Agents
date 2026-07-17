"""Selection mathematics for The 26 committee.

- Weighted percentile scoring per position group (CONTRACTS.md §3):
  attackers weight goals/xG/key passes higher; defenders weight tackles /
  press regains; goalkeepers are scored on saves / clean sheets / minutes
  (percentile-ranked within the GK pool, since §1 percentiles do not cover
  keeper stats).
- Availability handling: status == "out" is excluded from the pool
  entirely (the engine voices the exclusion through the Durability Scout);
  status == "doubt" takes a flat score penalty and is flagged in minutes.
- Contested-spot detection: within each pos_group, the gap between the
  last player in and the first player out; the 3 smallest gaps become the
  debated spots, preferring spots in different position groups.

Everything is deterministic — no randomness lives in this module.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

Player = Dict[str, Any]


# ---------------------------------------------------------------------------
# The Sporting Director's brief (human-in-the-loop identity controls)
# ---------------------------------------------------------------------------

def _clamp01(v: Any, default: float = 0.5) -> float:
    try:
        return max(0.0, min(1.0, float(v)))
    except (TypeError, ValueError):
        return default


@dataclass(frozen=True)
class Brief:
    """Match-contextual selection identity set by the Sporting Director.

    Every axis is 0..1 with 0.5 = the committee's neutral default:
      press      0 = LOW BLOCK        … 1 = HIGH PRESS
      youth      0 = EXPERIENCE       … 1 = YOUTH
      flair      0 = DISCIPLINE       … 1 = FLAIR
      durability 0 = lenient on doubts… 1 = strict availability policy
      opponent   optional nation code we are preparing to face
    """

    press: float = 0.5
    youth: float = 0.5
    flair: float = 0.5
    durability: float = 0.5
    opponent: Optional[str] = None

    @classmethod
    def make(cls, press: Any = 0.5, youth: Any = 0.5, flair: Any = 0.5,
             durability: Any = 0.5, opponent: Optional[str] = None) -> "Brief":
        return cls(
            press=_clamp01(press), youth=_clamp01(youth),
            flair=_clamp01(flair), durability=_clamp01(durability),
            opponent=(opponent or None),
        )

    def is_default(self) -> bool:
        return (self.press == 0.5 and self.youth == 0.5 and self.flair == 0.5
                and self.durability == 0.5 and not self.opponent)

    def signature(self) -> str:
        return (f"p{self.press:.2f}y{self.youth:.2f}f{self.flair:.2f}"
                f"d{self.durability:.2f}o{self.opponent or '-'}")

    def describe(self) -> str:
        """Human-readable one-liner for convening/gaffer lines."""
        parts: List[str] = []
        if self.press >= 0.65:
            parts.append("a high-press, front-foot game")
        elif self.press <= 0.35:
            parts.append("a compact low block")
        if self.youth >= 0.65:
            parts.append("youth over reputation")
        elif self.youth <= 0.35:
            parts.append("tournament experience")
        if self.flair >= 0.65:
            parts.append("flair in possession")
        elif self.flair <= 0.35:
            parts.append("positional discipline")
        if self.durability >= 0.65:
            parts.append("a strict availability policy")
        elif self.durability <= 0.35:
            parts.append("tolerance for fitness gambles")
        return ", ".join(parts) if parts else "a balanced committee default"


# ---------------------------------------------------------------------------
# Opponent threat profile (built from the opponent's actual Qdrant pool)
# ---------------------------------------------------------------------------

# label -> (percentile key we rank the opponent pool on, plain-English label)
THREAT_AXES: List[Tuple[str, str, str]] = [
    ("carriers", "prog_carries", "elite ball carriers"),
    ("pressers", "press_regains", "a suffocating press"),
    ("finishers", "goals", "clinical finishers"),
    ("creators", "key_passes", "high-volume chance creators"),
]


def build_threat_profile(opponent: str, pool: List[Player]) -> Dict[str, Any]:
    """Rank the opponent's ACTUAL pool on the key threat percentiles.

    Returns {opponent, threats: {axis: [player,...]}, intensity: {axis: 0..1},
    top_axis} — `intensity` is the mean percentile of the top names on that
    axis, which drives the counter-weighting in `brief_weights`.
    """
    profile: Dict[str, Any] = {"opponent": opponent, "threats": {}, "intensity": {}}
    if not pool:
        profile["top_axis"] = None
        return profile
    outfield = [p for p in pool if p.get("pos_group") != "GK"] or pool
    for axis, key, _label in THREAT_AXES:
        ranked = sorted(
            outfield,
            key=lambda p: (-_get(p.get("percentiles", {}) or {}, key, 0.0),
                           p.get("player_id", "")),
        )
        top = ranked[:4]
        profile["threats"][axis] = top
        vals = [_get(p.get("percentiles", {}) or {}, key, 0.0) for p in top[:3]]
        profile["intensity"][axis] = round(sum(vals) / (100.0 * max(1, len(vals))), 3)
    profile["top_axis"] = max(profile["intensity"], key=profile["intensity"].get)
    return profile


THREAT_AXIS_LABEL = {axis: label for axis, _key, label in THREAT_AXES}
THREAT_AXIS_KEY = {axis: key for axis, key, _label in THREAT_AXES}

# Squad rules: exactly 26 — GK 3, DEF 9, MID 8, FWD 6 (CONTRACTS.md §3).
POS_QUOTAS: Dict[str, int] = {"GK": 3, "DEF": 9, "MID": 8, "FWD": 6}
POS_ORDER: List[str] = ["GK", "DEF", "MID", "FWD"]

# Weighted percentile blends per outfield position group. Weights sum to 1.0.
WEIGHTS: Dict[str, Dict[str, float]] = {
    "FWD": {
        "goals": 0.24, "xg": 0.22, "assists": 0.13, "xa": 0.10,
        "key_passes": 0.12, "prog_carries": 0.11, "tackles": 0.04,
        "press_regains": 0.04,
    },
    "MID": {
        "key_passes": 0.18, "xa": 0.16, "assists": 0.13, "prog_carries": 0.14,
        "xg": 0.09, "goals": 0.08, "tackles": 0.11, "press_regains": 0.11,
    },
    "DEF": {
        "tackles": 0.28, "press_regains": 0.26, "prog_carries": 0.13,
        "key_passes": 0.08, "assists": 0.06, "xa": 0.05, "goals": 0.07,
        "xg": 0.07,
    },
}

# GK blend over within-pool percentiles of raw stats.
GK_WEIGHTS: List[Tuple[str, float]] = [
    ("saves", 0.45),
    ("clean_sheets", 0.35),
    ("minutes", 0.20),
]

DOUBT_PENALTY = 9.0          # flat points off a 0-100 score for "doubt" status
MAX_CONTESTED = 3            # spots that go to the debate floor
PER_GROUP_CONTEST_CAP = 2    # never debate more than 2 spots in one group


@dataclass
class ContestedSpot:
    """One debated slot: the borderline pick vs. the top snub."""

    slot: str                 # e.g. "FWD-6"
    pos_group: str
    slot_index: int           # 1-based index within the group
    incumbent: Player         # last player in (the committee's provisional pick)
    snub: Player              # first player out (the Devil's Advocate's cause)
    incumbent_score: float
    snub_score: float
    gap: float


@dataclass
class SelectionResult:
    """Full deterministic selection state for a nation's pool."""

    scores: Dict[str, float]                    # player_id -> weighted score
    ranked: Dict[str, List[Player]]             # pos_group -> eligible, best first
    excluded_out: List[Player]                  # availability == "out"
    doubt_flagged: List[Player]                 # availability == "doubt" (penalised)
    contested: List[ContestedSpot]              # up to MAX_CONTESTED spots
    auto_assignments: List[Tuple[str, Player]]  # (slot, player) fast-track fills
    slot_of: Dict[str, str] = field(default_factory=dict)  # player_id -> slot


def _get(d: Dict[str, Any], key: str, default: float = 50.0) -> float:
    try:
        v = d.get(key, default)
        return float(v) if v is not None else default
    except (TypeError, ValueError):
        return default


def _pool_percentile(values: List[float], v: float) -> float:
    """Midpoint percentile of v within values (0-100)."""
    if not values:
        return 50.0
    below = sum(1 for x in values if x < v)
    equal = sum(1 for x in values if x == v)
    return 100.0 * (below + 0.5 * equal) / len(values)


def _gk_score(player: Player, gk_pool: List[Player]) -> float:
    """Percentile-within-pool blend of saves / clean sheets / minutes."""

    def raw(p: Player, key: str) -> float:
        if key == "minutes":
            return _get(p, "minutes", 0.0)
        return _get(p.get("stats", {}) or {}, key, 0.0)

    score = 0.0
    for key, weight in GK_WEIGHTS:
        pool_vals = [raw(p, key) for p in gk_pool]
        score += weight * _pool_percentile(pool_vals, raw(player, key))
    return score


def brief_weights(
    group: str,
    brief: Optional[Brief] = None,
    threat: Optional[Dict[str, Any]] = None,
) -> Dict[str, float]:
    """Position-group stat weights, shifted by the director's brief and the
    opponent threat profile, then renormalized to sum to 1.0.

    Brief mapping (each slider moves ±0.5 from neutral):
      press  → press_regains / tackles up (high press) or down (low block)
      flair  → prog_carries / key_passes / xa up; discipline side pushes
               tackles / press_regains instead
    Opponent counter-weighting (intensity = mean top percentile / 100):
      their elite carriers   → our DEF tackles + press_regains (recovery)
      their heavy press      → our MID key_passes + prog_carries
                               (press-resistance / distribution proxies)
      their clinical finishers → our DEF tackles, our GK unaffected here
    """
    base = WEIGHTS.get(group, WEIGHTS["MID"])
    w: Dict[str, float] = dict(base)

    def bump(key: str, amount: float) -> None:
        w[key] = max(0.005, w.get(key, 0.0) + amount)

    if brief is not None:
        press = brief.press - 0.5   # -0.5 .. +0.5
        flair = brief.flair - 0.5
        bump("press_regains", press * 0.20)
        bump("tackles", press * 0.12)
        bump("prog_carries", flair * 0.14)
        bump("key_passes", flair * 0.10)
        bump("xa", flair * 0.06)
        bump("tackles", -flair * 0.10)
        bump("press_regains", -flair * 0.06)

    if threat:
        intensity = threat.get("intensity", {}) or {}
        carriers = float(intensity.get("carriers", 0.0))
        pressers = float(intensity.get("pressers", 0.0))
        finishers = float(intensity.get("finishers", 0.0))
        if group == "DEF":
            bump("tackles", carriers * 0.14 + finishers * 0.06)
            bump("press_regains", carriers * 0.08)
        elif group == "MID":
            bump("key_passes", pressers * 0.10)
            bump("prog_carries", pressers * 0.08)
            bump("press_regains", carriers * 0.05)
        elif group == "FWD":
            bump("press_regains", pressers * 0.06)

    total = sum(w.values()) or 1.0
    return {k: v / total for k, v in w.items()}


def _age_adjustment(player: Player, brief: Optional[Brief]) -> float:
    """Youth↔experience curve: at youth=1 every year under 27 is worth
    +0.9 points (and over 27, -0.9); at youth=0 the curve inverts. Clamped
    to ±7 so the brief tilts marginal calls without nuking clear picks."""
    if brief is None:
        return 0.0
    lean = (brief.youth - 0.5) * 2.0  # -1 .. +1
    if lean == 0.0:
        return 0.0
    try:
        age = float(player.get("age", 27))
    except (TypeError, ValueError):
        return 0.0
    adj = lean * (27.0 - age) * 0.9
    return max(-7.0, min(7.0, adj))


def base_score(
    player: Player,
    gk_pool: Optional[List[Player]] = None,
    brief: Optional[Brief] = None,
    threat: Optional[Dict[str, Any]] = None,
) -> float:
    """Weighted percentile score (0-100) before availability adjustments."""
    group = player.get("pos_group", "MID")
    if group == "GK":
        return _gk_score(player, gk_pool or [player])
    if brief is None and threat is None:
        weights = WEIGHTS.get(group, WEIGHTS["MID"])
    else:
        weights = brief_weights(group, brief, threat)
    pct = player.get("percentiles", {}) or {}
    return sum(w * _get(pct, key) for key, w in weights.items())


def score_player(
    player: Player,
    gk_pool: Optional[List[Player]] = None,
    brief: Optional[Brief] = None,
    threat: Optional[Dict[str, Any]] = None,
) -> float:
    """Final score: weighted percentiles + brief age curve − availability penalty."""
    score = base_score(player, gk_pool, brief, threat)
    score += _age_adjustment(player, brief)
    status = (player.get("availability", {}) or {}).get("status", "fit")
    if status == "doubt":
        penalty = DOUBT_PENALTY
        if brief is not None:
            # durability strictness: 0 → x0.4 lenient, 0.5 → x1.0, 1 → x1.6
            penalty *= 0.4 + 1.2 * brief.durability
        score -= penalty
    return round(score, 2)


def detect_contested(
    ranked: Dict[str, List[Player]],
    scores: Dict[str, float],
    max_spots: int = MAX_CONTESTED,
) -> List[ContestedSpot]:
    """Find the spots with the smallest in/out score gap.

    Builds up to PER_GROUP_CONTEST_CAP candidates per group (last slot vs
    first snub, second-to-last vs second snub), then greedily selects the
    smallest gaps preferring distinct position groups; falls back to
    same-group extras only if fewer than `max_spots` groups are contested.
    """
    candidates: List[ContestedSpot] = []
    for group, plist in ranked.items():
        quota = POS_QUOTAS.get(group, 0)
        if quota == 0 or len(plist) <= quota:
            continue  # nobody excluded on merit -> nothing to debate
        ins, outs = plist[:quota], plist[quota:]
        for k in range(min(PER_GROUP_CONTEST_CAP, quota, len(outs))):
            incumbent, snub = ins[quota - 1 - k], outs[k]
            inc_s = scores[incumbent["player_id"]]
            snub_s = scores[snub["player_id"]]
            candidates.append(
                ContestedSpot(
                    slot=f"{group}-{quota - k}",
                    pos_group=group,
                    slot_index=quota - k,
                    incumbent=incumbent,
                    snub=snub,
                    incumbent_score=inc_s,
                    snub_score=snub_s,
                    gap=round(inc_s - snub_s, 2),
                )
            )
    candidates.sort(key=lambda c: (c.gap, c.slot))

    chosen: List[ContestedSpot] = []
    used_groups: set = set()
    for c in candidates:  # first pass: one spot per group, smallest gap first
        if len(chosen) >= max_spots:
            break
        if c.pos_group in used_groups:
            continue
        chosen.append(c)
        used_groups.add(c.pos_group)
    if len(chosen) < max_spots:  # top up from the same groups if needed
        for c in candidates:
            if len(chosen) >= max_spots:
                break
            if c not in chosen:
                chosen.append(c)
    # Present debates in matchday-sheet order (GK -> DEF -> MID -> FWD).
    chosen.sort(key=lambda c: (POS_ORDER.index(c.pos_group), -c.slot_index))
    return chosen


def compute_selection(
    players: List[Player],
    brief: Optional[Brief] = None,
    threat: Optional[Dict[str, Any]] = None,
) -> SelectionResult:
    """Deterministic full selection for a pool of players (one nation).

    `brief` / `threat` shift the scoring weights (director's identity +
    opponent counter-weighting) — a different brief produces visibly
    different contested picks while staying fully deterministic."""
    excluded_out = [
        p for p in players
        if (p.get("availability", {}) or {}).get("status") == "out"
    ]
    eligible = [p for p in players if p not in excluded_out]
    doubt_flagged = [
        p for p in eligible
        if (p.get("availability", {}) or {}).get("status") == "doubt"
    ]

    by_group: Dict[str, List[Player]] = {g: [] for g in POS_ORDER}
    for p in eligible:
        by_group.setdefault(p.get("pos_group", "MID"), []).append(p)

    gk_pool = by_group.get("GK", [])
    scores = {p["player_id"]: score_player(p, gk_pool, brief, threat) for p in eligible}
    ranked = {
        g: sorted(lst, key=lambda p: (-scores[p["player_id"]], p["player_id"]))
        for g, lst in by_group.items()
    }

    contested = detect_contested(ranked, scores)
    contested_slots = {c.slot for c in contested}

    auto_assignments: List[Tuple[str, Player]] = []
    slot_of: Dict[str, str] = {}
    for group in POS_ORDER:
        pool = ranked.get(group, [])
        quota = min(POS_QUOTAS[group], len(pool))
        for i in range(quota):
            slot = f"{group}-{i + 1}"
            player = pool[i]
            slot_of[player["player_id"]] = slot
            if slot not in contested_slots:
                auto_assignments.append((slot, player))

    return SelectionResult(
        scores=scores,
        ranked=ranked,
        excluded_out=excluded_out,
        doubt_flagged=doubt_flagged,
        contested=contested,
        auto_assignments=auto_assignments,
        slot_of=slot_of,
    )
