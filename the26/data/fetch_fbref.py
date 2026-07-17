"""fetch_fbref.py — pull REAL player-season stats from FBref via soccerdata.

soccerdata's FBref reader (v1.9.x on this machine) only supports player-season
stat_types ['standard', 'keeper', 'shooting', 'playing_time', 'misc'].
We use exactly three:

  standard -> nation, position, team, age, minutes, goals, assists, xG, xAG,
              PrgC (progressive carries), PrgP (progressive passes — used as a
              key_passes PROXY downstream, see build_real_dataset.py)
  misc     -> TklW (tackles won) + Int (interceptions) — combined downstream as
              a press_regains PROXY; TklW alone is the tackles figure
  keeper   -> Saves, CS (clean sheets)

soccerdata caches raw HTML under ~/soccerdata/data/FBref, so re-runs are cheap
and this script is resumable after FBref rate-limit blocks (it retries with
increasing delays).

Output: data/raw_fbref/big5_{stat_type}.csv with FLATTENED single-level columns
("Group_Col" for MultiIndex levels) plus the soccerdata index columns
(league, season, team, player).

Run:  python fetch_fbref.py
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

# WORKAROUND (this machine): the user's own Chrome holds 127.0.0.1:9222, which
# seleniumbase's undetected-chrome (used inside soccerdata) would otherwise pin
# as its debug port and die. multi_proxy=True forces free_port() instead.
from seleniumbase import config as sb_config

sb_config.multi_proxy = True

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw_fbref"
RAW.mkdir(exist_ok=True)

LEAGUE = "Big 5 European Leagues Combined"
SEASONS = ["2324", "2425", "2526"]
STAT_TYPES = ["standard", "misc", "keeper", "shooting"]  # ONLY supported types we need
RETRIES = 6


def flatten_columns(df):
    """MultiIndex columns -> 'Group_Col' (or plain name when group is blank)."""
    out = []
    for col in df.columns:
        if isinstance(col, tuple):
            parts = [str(c).strip() for c in col if str(c).strip() and not str(c).startswith("Unnamed")]
            out.append("_".join(parts) if parts else "blank")
        else:
            out.append(str(col))
    df.columns = out
    return df


def fetch_stat(fbref, stat_type: str) -> bool:
    out_csv = RAW / f"big5_{stat_type}.csv"
    if out_csv.exists() and out_csv.stat().st_size > 100_000:
        print(f"[skip] {out_csv.name} already on disk", flush=True)
        return True
    for attempt in range(1, RETRIES + 1):
        try:
            if not hasattr(fbref, "_driver"):
                # FBref.__init__ swallows WebDriverException; retry driver init here
                fbref._driver = fbref._init_webdriver()
            df = fbref.read_player_season_stats(stat_type=stat_type)
            df = df.reset_index()
            df = flatten_columns(df)
            df.to_csv(out_csv, index=False, encoding="utf-8")
            print(f"[ok]   {out_csv.name} rows={len(df)} cols={list(df.columns)}", flush=True)
            return True
        except Exception as e:  # rate-limit / transient network — back off & retry
            wait = 45 * attempt
            print(f"[retry {attempt}/{RETRIES}] {stat_type}: {type(e).__name__}: "
                  f"{str(e)[:200]} (sleeping {wait}s)", flush=True)
            time.sleep(wait)
    print(f"[FAIL] {stat_type} after {RETRIES} retries", flush=True)
    return False


def main() -> None:
    import soccerdata as sd

    fbref = sd.FBref(leagues=LEAGUE, seasons=SEASONS)
    failures = [st for st in STAT_TYPES if not fetch_stat(fbref, st)]
    print(f"Done. failures={failures or 'none'}", flush=True)
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
