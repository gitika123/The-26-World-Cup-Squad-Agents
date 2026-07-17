"""fetch_understat.py — pull REAL xG / xA / key passes from Understat via soccerdata.

FBref's player pages no longer expose xG / xAG / KP / progressive columns (they
render as empty cells — verified live), so the advanced attacking numbers come
from Understat instead, which still publishes real per-player-season:
  goals, xg, np_xg, assists, xa, shots, key_passes, xg_chain, xg_buildup

Big 5 leagues x seasons 2324/2425/2526. soccerdata caches the raw responses
under ~/soccerdata/data/Understat, so re-runs are cheap.

Output: raw_fbref/understat_players.csv (flat, one row per player-team-season).

Run:  python fetch_understat.py
"""

from __future__ import annotations

import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = HERE / "raw_fbref"
RAW.mkdir(exist_ok=True)
OUT = RAW / "understat_players.csv"

LEAGUES = ["ENG-Premier League", "ESP-La Liga", "GER-Bundesliga",
           "ITA-Serie A", "FRA-Ligue 1"]
SEASONS = ["2324", "2425", "2526"]
RETRIES = 5


def main() -> None:
    import soccerdata as sd

    if OUT.exists() and OUT.stat().st_size > 500_000:
        print(f"[skip] {OUT.name} already on disk", flush=True)
        return

    for attempt in range(1, RETRIES + 1):
        try:
            us = sd.Understat(leagues=LEAGUES, seasons=SEASONS)
            df = us.read_player_season_stats().reset_index()
            df.to_csv(OUT, index=False, encoding="utf-8")
            print(f"[ok] {OUT.name} rows={len(df)} cols={list(df.columns)}", flush=True)
            return
        except Exception as e:
            wait = 30 * attempt
            print(f"[retry {attempt}/{RETRIES}] {type(e).__name__}: {str(e)[:200]} "
                  f"(sleeping {wait}s)", flush=True)
            time.sleep(wait)
    print("[FAIL] understat fetch", flush=True)
    sys.exit(1)


if __name__ == "__main__":
    main()
