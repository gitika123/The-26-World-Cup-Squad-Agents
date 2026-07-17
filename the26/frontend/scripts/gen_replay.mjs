/**
 * gen_replay.mjs — generates the bundled replay fixture for "The 26" frontend.
 *
 * Outputs:
 *   src/assets/replay_usa.jsonl   — one SSE event JSON per line (CONTRACTS.md §5),
 *                                   a full believable USA selection session.
 *   src/replay/usaPool.json       — every player object used (squad + bench), consumed
 *                                   by the client-side what-if synthesizer in replay mode.
 *
 * Run:  node scripts/gen_replay.mjs
 *
 * All stats are synthetic demo data. Citation markers ([[cite:...]]) are generated FROM
 * the built player objects so every verified claim matches its source row exactly.
 */
import { writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const OUT_JSONL = join(__dirname, '..', 'src', 'assets', 'replay_usa.jsonl')
const OUT_POOL = join(__dirname, '..', 'src', 'replay', 'usaPool.json')

// ---------------------------------------------------------------------------
// Roster (real USMNT names, synthetic stats). player_id usa-XXXX per §1.
// per90: 8 outfield rates. pct: 0-100 percentiles within pos_group.
// ---------------------------------------------------------------------------
const R = (id, name, club, league, position, group, age, minutes, per90, pct, extra = {}) => ({
  id, name, club, league, position, group, age, minutes, per90, pct, ...extra,
})

const FWD = [
  R('usa-0001', 'Christian Pulisic', 'AC Milan', 'Serie A', 'LW', 'FWD', 27, 2610,
    { goals: 0.41, assists: 0.28, xg: 0.36, xa: 0.24, key_passes: 2.0, prog_carries: 3.9, tackles: 0.7, press_regains: 1.5 },
    { goals: 92, assists: 88, xg: 90, xa: 85, key_passes: 87, prog_carries: 91, tackles: 40, press_regains: 55 },
    { profile: 'Explosive left winger. Elite ball carrier (91st pct progressive carries), high-volume chance creator, ruthless on the counter.' }),
  R('usa-0002', 'Folarin Balogun', 'AS Monaco', 'Ligue 1', 'ST', 'FWD', 24, 2340,
    { goals: 0.58, assists: 0.12, xg: 0.55, xa: 0.10, key_passes: 1.1, prog_carries: 1.8, tackles: 0.4, press_regains: 1.2 },
    { goals: 95, assists: 52, xg: 94, xa: 48, key_passes: 55, prog_carries: 62, tackles: 25, press_regains: 44 },
    { profile: 'Penalty-box striker. Elite xG accumulator, sharp movement across the last line, first-choice No. 9.' }),
  R('usa-0003', 'Tim Weah', 'Juventus', 'Serie A', 'RW', 'FWD', 26, 2205,
    { goals: 0.29, assists: 0.21, xg: 0.27, xa: 0.19, key_passes: 1.6, prog_carries: 3.1, tackles: 1.1, press_regains: 2.0 },
    { goals: 74, assists: 76, xg: 72, xa: 74, key_passes: 73, prog_carries: 84, tackles: 68, press_regains: 79 },
    { profile: 'Two-way right winger. Recovers possession high, stretches play with pace, defensively diligent.' }),
  R('usa-0004', 'Ricardo Pepi', 'PSV Eindhoven', 'Eredivisie', 'ST', 'FWD', 23, 1730,
    { goals: 0.62, assists: 0.16, xg: 0.57, xa: 0.13, key_passes: 1.0, prog_carries: 1.5, tackles: 0.3, press_regains: 1.0 },
    { goals: 96, assists: 58, xg: 95, xa: 52, key_passes: 50, prog_carries: 55, tackles: 20, press_regains: 38 },
    { profile: 'Super-sub goal machine. Best minutes-per-goal ratio in the pool; lives between the posts.' }),
  R('usa-0005', 'Brenden Aaronson', 'Leeds United', 'Premier League', 'AM', 'FWD', 25, 2470,
    { goals: 0.22, assists: 0.19, xg: 0.24, xa: 0.21, key_passes: 1.9, prog_carries: 2.6, tackles: 1.4, press_regains: 2.8 },
    { goals: 60, assists: 70, xg: 64, xa: 78, key_passes: 82, prog_carries: 75, tackles: 80, press_regains: 93 },
    { profile: 'Relentless pressing forward. 93rd pct press regains; the engine of the counter-press.' }),
  R('usa-0006', 'Josh Sargent', 'Norwich City', 'Championship', 'ST', 'FWD', 26, 2790,
    { goals: 0.48, assists: 0.15, xg: 0.44, xa: 0.13, key_passes: 1.3, prog_carries: 1.9, tackles: 0.8, press_regains: 1.9 },
    { goals: 89, assists: 57, xg: 87, xa: 50, key_passes: 61, prog_carries: 60, tackles: 55, press_regains: 78 },
    { profile: 'Complete target striker. Hold-up play, aerial presence, back-to-goal link play and a heavy goal return.' }),
  R('usa-0007', 'Haji Wright', 'Coventry City', 'Championship', 'ST', 'FWD', 28, 2380,
    { goals: 0.45, assists: 0.11, xg: 0.41, xa: 0.09, key_passes: 0.9, prog_carries: 2.2, tackles: 0.3, press_regains: 0.9 },
    { goals: 86, assists: 45, xg: 84, xa: 40, key_passes: 44, prog_carries: 66, tackles: 18, press_regains: 30 },
    { profile: 'Long-striding channel runner. Streaky but devastating in transition; thin pressing numbers.' }),
  R('usa-0008', 'Cade Cowell', 'Chivas Guadalajara', 'Liga MX', 'LW', 'FWD', 22, 1980,
    { goals: 0.31, assists: 0.18, xg: 0.29, xa: 0.16, key_passes: 1.4, prog_carries: 3.6, tackles: 0.6, press_regains: 1.6 },
    { goals: 76, assists: 66, xg: 73, xa: 63, key_passes: 65, prog_carries: 88, tackles: 35, press_regains: 58 },
    { profile: 'Raw vertical athlete. 88th pct progressive carries; direct dribbler who attacks space.' }),
]

const MID = [
  R('usa-0010', 'Tyler Adams', 'AFC Bournemouth', 'Premier League', 'DM', 'MID', 27, 2160,
    { goals: 0.03, assists: 0.06, xg: 0.04, xa: 0.05, key_passes: 0.7, prog_carries: 1.2, tackles: 3.4, press_regains: 4.1 },
    { goals: 15, assists: 28, xg: 18, xa: 25, key_passes: 30, prog_carries: 38, tackles: 97, press_regains: 96 },
    { avail: { status: 'fit', note: 'Managed load after 2025 hamstring surgery.' },
      profile: 'Captain. Destroyer-class No. 6 — 97th pct tackles, sets the pressing tempo for the whole team.' }),
  R('usa-0011', 'Weston McKennie', 'Juventus', 'Serie A', 'CM', 'MID', 27, 2620,
    { goals: 0.18, assists: 0.14, xg: 0.16, xa: 0.12, key_passes: 1.2, prog_carries: 1.6, tackles: 2.2, press_regains: 3.0 },
    { goals: 72, assists: 64, xg: 70, xa: 58, key_passes: 60, prog_carries: 52, tackles: 84, press_regains: 88 },
    { profile: 'Box-to-box utility. Late-arriving runs, aerial threat from set pieces, plays five positions.' }),
  R('usa-0012', 'Yunus Musah', 'AC Milan', 'Serie A', 'CM', 'MID', 23, 2245,
    { goals: 0.07, assists: 0.10, xg: 0.08, xa: 0.11, key_passes: 1.1, prog_carries: 3.3, tackles: 2.5, press_regains: 3.2 },
    { goals: 35, assists: 48, xg: 38, xa: 52, key_passes: 55, prog_carries: 92, tackles: 88, press_regains: 90 },
    { profile: 'Press-resistant carrier. 92nd pct progressive carries from midfield; escapes pressure on the half-turn.' }),
  R('usa-0013', 'Gio Reyna', 'Borussia Dortmund', 'Bundesliga', 'AM', 'MID', 23, 1580,
    { goals: 0.28, assists: 0.34, xg: 0.26, xa: 0.31, key_passes: 2.7, prog_carries: 2.4, tackles: 0.9, press_regains: 1.7 },
    { goals: 84, assists: 95, xg: 82, xa: 96, key_passes: 97, prog_carries: 72, tackles: 33, press_regains: 41 },
    { avail: { status: 'doubt', note: 'Returned from adductor strain in May; 60-minute fitness.' },
      profile: 'The pool\u2019s only elite No. 10. 97th pct key passes — final-third creativity nobody else offers.' }),
  R('usa-0014', 'Johnny Cardoso', 'Real Betis', 'La Liga', 'DM', 'MID', 24, 2510,
    { goals: 0.05, assists: 0.07, xg: 0.05, xa: 0.06, key_passes: 0.9, prog_carries: 1.4, tackles: 3.0, press_regains: 3.6 },
    { goals: 24, assists: 32, xg: 22, xa: 30, key_passes: 42, prog_carries: 45, tackles: 93, press_regains: 92 },
    { profile: 'Deep-lying anchor. Screens the back line, 93rd pct tackles, calm first pass out of pressure.' }),
  R('usa-0015', 'Malik Tillman', 'PSV Eindhoven', 'Eredivisie', 'AM', 'MID', 24, 2680,
    { goals: 0.36, assists: 0.25, xg: 0.33, xa: 0.22, key_passes: 2.2, prog_carries: 2.8, tackles: 1.3, press_regains: 2.4 },
    { goals: 90, assists: 86, xg: 88, xa: 84, key_passes: 89, prog_carries: 80, tackles: 62, press_regains: 74 },
    { profile: 'Goal-scoring interior. Double-digit goals and assists; arrives in the box like a striker.' }),
  R('usa-0016', 'Luca de la Torre', 'Celta Vigo', 'La Liga', 'CM', 'MID', 28, 1890,
    { goals: 0.06, assists: 0.12, xg: 0.07, xa: 0.13, key_passes: 1.5, prog_carries: 2.1, tackles: 1.8, press_regains: 2.6 },
    { goals: 28, assists: 56, xg: 30, xa: 62, key_passes: 70, prog_carries: 68, tackles: 72, press_regains: 78 },
    { profile: 'Rhythm midfielder. Keeps the ball moving under pressure; tempo-setter against low blocks.' }),
  R('usa-0017', 'Aidan Morris', 'Middlesbrough', 'Championship', 'CM', 'MID', 24, 2950,
    { goals: 0.09, assists: 0.13, xg: 0.10, xa: 0.12, key_passes: 1.3, prog_carries: 2.0, tackles: 2.8, press_regains: 3.4 },
    { goals: 40, assists: 58, xg: 44, xa: 56, key_passes: 62, prog_carries: 64, tackles: 91, press_regains: 91 },
    { profile: 'All-action eight. 2,950 minutes — the most durable midfielder in the pool; wins it and moves it.' }),
  R('usa-0018', 'Tanner Tessmann', 'Olympique Lyonnais', 'Ligue 1', 'DM', 'MID', 24, 2440,
    { goals: 0.11, assists: 0.08, xg: 0.09, xa: 0.08, key_passes: 1.0, prog_carries: 1.7, tackles: 2.6, press_regains: 3.1 },
    { goals: 50, assists: 38, xg: 42, xa: 36, key_passes: 48, prog_carries: 56, tackles: 89, press_regains: 87 },
    { profile: 'Six-foot-two metronome. Long-range switch passing, set-piece delivery, elite duel rate.' }),
  R('usa-0019', 'Paxten Aaronson', 'FC Utrecht', 'Eredivisie', 'AM', 'MID', 22, 2100,
    { goals: 0.26, assists: 0.22, xg: 0.24, xa: 0.20, key_passes: 2.1, prog_carries: 2.5, tackles: 1.5, press_regains: 2.9 },
    { goals: 78, assists: 80, xg: 76, xa: 79, key_passes: 86, prog_carries: 74, tackles: 66, press_regains: 85 },
    { profile: 'Pressing playmaker. Creates in tight spaces and counter-presses like his brother.' }),
]

const DEF = [
  R('usa-0025', 'Sergi\u00f1o Dest', 'PSV Eindhoven', 'Eredivisie', 'RB', 'DEF', 25, 2280,
    { goals: 0.08, assists: 0.20, xg: 0.07, xa: 0.18, key_passes: 1.7, prog_carries: 3.8, tackles: 1.9, press_regains: 2.2 },
    { goals: 70, assists: 92, xg: 66, xa: 90, key_passes: 91, prog_carries: 96, tackles: 55, press_regains: 60 },
    { avail: { status: 'fit', note: 'Full season post-ACL; no recurrence.' },
      profile: 'Inverting fullback. 96th pct progressive carries — a winger in a defender\u2019s shirt.' }),
  R('usa-0026', 'Antonee Robinson', 'Fulham', 'Premier League', 'LB', 'DEF', 28, 3040,
    { goals: 0.02, assists: 0.24, xg: 0.03, xa: 0.22, key_passes: 1.8, prog_carries: 2.9, tackles: 2.4, press_regains: 2.7 },
    { goals: 30, assists: 95, xg: 34, xa: 94, key_passes: 92, prog_carries: 82, tackles: 78, press_regains: 76 },
    { profile: 'Elite overlapping left back. League-leading assist numbers from open play; recovery pace to burn.' }),
  R('usa-0027', 'Chris Richards', 'Crystal Palace', 'Premier League', 'CB', 'DEF', 25, 2760,
    { goals: 0.06, assists: 0.02, xg: 0.05, xa: 0.02, key_passes: 0.3, prog_carries: 1.3, tackles: 1.8, press_regains: 1.9 },
    { goals: 62, assists: 28, xg: 58, xa: 26, key_passes: 30, prog_carries: 64, tackles: 74, press_regains: 70 },
    { profile: 'Front-foot center back. Steps into midfield, wins duels high, comfortable defending space.' }),
  R('usa-0028', 'Cameron Carter-Vickers', 'Celtic', 'Scottish Premiership', 'CB', 'DEF', 28, 2590,
    { goals: 0.04, assists: 0.01, xg: 0.04, xa: 0.01, key_passes: 0.2, prog_carries: 1.1, tackles: 1.6, press_regains: 1.6 },
    { goals: 50, assists: 20, xg: 48, xa: 18, key_passes: 22, prog_carries: 58, tackles: 68, press_regains: 60 },
    { profile: 'Block-defending specialist. Body-on-the-line interventions; serial winner at club level.' }),
  R('usa-0029', 'Tim Ream', 'Charlotte FC', 'MLS', 'CB', 'DEF', 37, 2430,
    { goals: 0.01, assists: 0.03, xg: 0.01, xa: 0.03, key_passes: 0.4, prog_carries: 1.5, tackles: 1.4, press_regains: 1.3 },
    { goals: 20, assists: 34, xg: 18, xa: 35, key_passes: 40, prog_carries: 70, tackles: 58, press_regains: 45 },
    { profile: 'Left-footed organizer. The calmest passer in the pool; manages the back line like a coach.' }),
  R('usa-0030', 'Joe Scally', 'Borussia M\u00f6nchengladbach', 'Bundesliga', 'RB', 'DEF', 23, 2820,
    { goals: 0.03, assists: 0.09, xg: 0.03, xa: 0.08, key_passes: 0.9, prog_carries: 1.9, tackles: 2.3, press_regains: 2.5 },
    { goals: 36, assists: 60, xg: 38, xa: 58, key_passes: 56, prog_carries: 72, tackles: 76, press_regains: 72 },
    { profile: 'Two-footed utility fullback. 2,800+ Bundesliga minutes; covers both flanks.' }),
  R('usa-0031', 'Miles Robinson', 'FC Cincinnati', 'MLS', 'CB', 'DEF', 28, 2880,
    { goals: 0.05, assists: 0.01, xg: 0.05, xa: 0.01, key_passes: 0.2, prog_carries: 0.9, tackles: 1.7, press_regains: 1.8 },
    { goals: 56, assists: 18, xg: 54, xa: 16, key_passes: 20, prog_carries: 44, tackles: 70, press_regains: 66 },
    { profile: 'Recovery-pace center back. Elite sprinter for the position; erases balls over the top.' }),
  R('usa-0032', 'Mark McKenzie', 'Toulouse FC', 'Ligue 1', 'CB', 'DEF', 26, 2340,
    { goals: 0.02, assists: 0.02, xg: 0.02, xa: 0.02, key_passes: 0.3, prog_carries: 1.6, tackles: 1.5, press_regains: 1.7 },
    { goals: 32, assists: 24, xg: 30, xa: 24, key_passes: 28, prog_carries: 74, tackles: 62, press_regains: 64 },
    { profile: 'Ball-playing left-sided CB. Breaks lines with vertical passes; press-resistant.' }),
  R('usa-0033', 'Caleb Wiley', 'RC Strasbourg', 'Ligue 1', 'LB', 'DEF', 21, 1960,
    { goals: 0.05, assists: 0.14, xg: 0.05, xa: 0.13, key_passes: 1.2, prog_carries: 2.6, tackles: 2.0, press_regains: 2.3 },
    { goals: 52, assists: 78, xg: 50, xa: 76, key_passes: 74, prog_carries: 78, tackles: 64, press_regains: 68 },
    { profile: 'Youngest defender in the pool. Attacking left back with a wicked delivery; still learning to defend 1v1.' }),
  // bench defenders (never selected in the replay; used by the injury what-if pool)
  R('usa-0034', 'Auston Trusty', 'Celtic', 'Scottish Premiership', 'CB', 'DEF', 27, 2210,
    { goals: 0.04, assists: 0.02, xg: 0.04, xa: 0.02, key_passes: 0.3, prog_carries: 1.4, tackles: 1.6, press_regains: 1.7 },
    { goals: 46, assists: 26, xg: 44, xa: 24, key_passes: 26, prog_carries: 66, tackles: 66, press_regains: 62 },
    { profile: 'Left-footed aerial monster. Dominant in both boxes; distribution keeps improving.' }),
  R('usa-0035', 'Bryan Reynolds', 'KVC Westerlo', 'Belgian Pro League', 'RB', 'DEF', 24, 2550,
    { goals: 0.04, assists: 0.16, xg: 0.04, xa: 0.14, key_passes: 1.3, prog_carries: 3.0, tackles: 1.8, press_regains: 2.0 },
    { goals: 44, assists: 82, xg: 42, xa: 80, key_passes: 76, prog_carries: 86, tackles: 58, press_regains: 56 },
    { profile: 'Galloping right back. Huge carry volume and crossing output; leaves space behind.' }),
  R('usa-0036', 'DeJuan Jones', 'San Jose Earthquakes', 'MLS', 'LB', 'DEF', 28, 2610,
    { goals: 0.03, assists: 0.11, xg: 0.03, xa: 0.10, key_passes: 1.0, prog_carries: 2.2, tackles: 2.1, press_regains: 2.2 },
    { goals: 38, assists: 68, xg: 36, xa: 66, key_passes: 60, prog_carries: 70, tackles: 70, press_regains: 66 },
    { profile: 'Athletic two-way left back. Recovery speed and honest defending; MLS iron man.' }),
]

const GK = [
  R('usa-0040', 'Matt Turner', 'Crystal Palace', 'Premier League', 'GK', 'GK', 31, 2700,
    { goals: 0, assists: 0, xg: 0, xa: 0, key_passes: 0, prog_carries: 0.1, tackles: 0, press_regains: 0.1 },
    { goals: 5, assists: 5, xg: 5, xa: 5, key_passes: 10, prog_carries: 20, tackles: 5, press_regains: 15 },
    { gk: { saves: 104, clean_sheets: 11 },
      profile: 'Shot-stopping No. 1. Elite reflex saves, penalty-box command, proven tournament keeper.' }),
  R('usa-0041', 'Zack Steffen', 'Colorado Rapids', 'MLS', 'GK', 'GK', 30, 2880,
    { goals: 0, assists: 0, xg: 0, xa: 0, key_passes: 0, prog_carries: 0.2, tackles: 0, press_regains: 0.1 },
    { goals: 5, assists: 8, xg: 5, xa: 5, key_passes: 14, prog_carries: 30, tackles: 5, press_regains: 12 },
    { gk: { saves: 96, clean_sheets: 9 },
      profile: 'Distribution-first keeper. Best feet in the GK pool; launches attacks from the back.' }),
  R('usa-0042', 'Patrick Schulte', 'Columbus Crew', 'MLS', 'GK', 'GK', 25, 3060,
    { goals: 0, assists: 0, xg: 0, xa: 0, key_passes: 0, prog_carries: 0.2, tackles: 0, press_regains: 0.1 },
    { goals: 5, assists: 6, xg: 5, xa: 5, key_passes: 12, prog_carries: 28, tackles: 5, press_regains: 10 },
    { gk: { saves: 118, clean_sheets: 13 },
      profile: 'Modern sweeper-keeper. League leader in saves and clean sheets; composed in a high line.' }),
  R('usa-0043', 'Ethan Horvath', 'Cardiff City', 'Championship', 'GK', 'GK', 30, 2160,
    { goals: 0, assists: 0, xg: 0, xa: 0, key_passes: 0, prog_carries: 0.1, tackles: 0, press_regains: 0.1 },
    { goals: 5, assists: 4, xg: 5, xa: 5, key_passes: 8, prog_carries: 18, tackles: 5, press_regains: 8 },
    { gk: { saves: 88, clean_sheets: 7 },
      profile: 'Big-moment specialist. The Nations League penalty save lives forever; inconsistent club form since.' }),
  R('usa-0044', 'Drake Callender', 'Inter Miami CF', 'MLS', 'GK', 'GK', 28, 2520,
    { goals: 0, assists: 0, xg: 0, xa: 0, key_passes: 0, prog_carries: 0.2, tackles: 0, press_regains: 0.1 },
    { goals: 5, assists: 7, xg: 5, xa: 5, key_passes: 13, prog_carries: 26, tackles: 5, press_regains: 11 },
    { gk: { saves: 101, clean_sheets: 8 },
      profile: 'Explosive line keeper. Big-save reflexes and improving footwork behind an open team.' }),
]

// ---------------------------------------------------------------------------
// Build full §1 player objects
// ---------------------------------------------------------------------------
const r1 = (n) => Math.round(n * 10) / 10
const tot = (rate, minutes) => Math.round(rate * (minutes / 90))

function buildPlayer(row) {
  const m = row.minutes
  const p90 = row.per90
  const stats = {
    goals: tot(p90.goals, m),
    assists: tot(p90.assists, m),
    xg: r1(p90.xg * (m / 90)),
    xa: r1(p90.xa * (m / 90)),
    key_passes: tot(p90.key_passes, m),
    prog_carries: tot(p90.prog_carries, m),
    tackles: tot(p90.tackles, m),
    press_regains: tot(p90.press_regains, m),
    saves: row.gk ? row.gk.saves : 0,
    clean_sheets: row.gk ? row.gk.clean_sheets : 0,
  }
  const histSeason = (f) => ({
    minutes: Math.round((m * f) / 10) * 10,
    goals: Math.round(stats.goals * f),
    assists: Math.round(stats.assists * f),
    xg: r1(stats.xg * f),
    xa: r1(stats.xa * f),
  })
  return {
    player_id: row.id,
    name: row.name,
    nation: 'USA',
    club: row.club,
    league: row.league,
    position: row.position,
    pos_group: row.group,
    age: row.age,
    minutes: m,
    stats,
    per90: p90,
    percentiles: row.pct,
    history: { '2024-25': histSeason(0.92), '2023-24': histSeason(0.84) },
    availability: row.avail ?? { status: 'fit', note: '' },
    profile_text: row.profile,
  }
}

const POOL = [...GK, ...DEF, ...MID, ...FWD].map(buildPlayer)
const byId = Object.fromEntries(POOL.map((p) => [p.player_id, p]))

/** Read a dotted path off a player object. */
const val = (p, path) => path.split('.').reduce((o, k) => o[k], p)
/** Build a [[cite:...]] marker + claims entry, guaranteed to match the source row. */
const cite = (p, path) => `[[cite:${p.player_id}.${path}=${val(p, path)}]]`
const claim = (p, path, verified = true) => ({ cite: `${p.player_id}.${path}=${val(p, path)}`, verified })

// ---------------------------------------------------------------------------
// Event stream
// ---------------------------------------------------------------------------
const events = []
const E = (o) => events.push(o)
let stepSeq = 0
const step = (tool, detail, result_summary, raw = {}) => {
  const id = `s${++stepSeq}`
  E({ type: 'step_start', id, tool, detail })
  E({ type: 'step_done', id, result_summary, raw })
}

// ---- Phase: convening ------------------------------------------------------
E({ type: 'phase', phase: 'convening', label: 'CONVENING THE COMMITTEE' })
step('guardrails.verify', 'Input guardrails — scan nation request "USA" for injection/toxicity',
  'ALLOWED — clean federation request', { allowed: true, reason: 'no policy violations', provider: 'mock' })
step('qdrant.search', 'Load USA player pool (filter nation=USA, payload index)',
  '70 eligible players returned across GK/DEF/MID/FWD', {
    collection: 'players', filter: { nation: 'USA' }, count: 70,
    groups: { GK: 6, DEF: 22, MID: 24, FWD: 18 },
  })
step('lyzr.run', 'The Gaffer convenes the committee and assigns mandates',
  '5 agents seated — Tactical Scout, Data Analyst, Durability Scout, Devil\u2019s Advocate, The Gaffer', {
    manager: 'gaffer', workers: ['tactical', 'analyst', 'durability', 'advocate'],
    protocol: 'debate-v1', squad_rules: { GK: 3, DEF: 9, MID: 8, FWD: 6 },
  })

// ---- Phase: autopicks ------------------------------------------------------
E({ type: 'phase', phase: 'autopicks', label: 'AUTOMATIC SELECTIONS' })

const AUTO = [
  ['GK', ['usa-0040', 'usa-0041'], 'weighted save% + clean sheets'],
  ['DEF', ['usa-0026', 'usa-0025', 'usa-0027', 'usa-0028', 'usa-0029', 'usa-0030', 'usa-0031', 'usa-0032', 'usa-0033'], 'weighted defensive percentile score'],
  ['MID', ['usa-0010', 'usa-0011', 'usa-0012', 'usa-0013', 'usa-0014', 'usa-0015', 'usa-0016'], 'weighted midfield percentile score'],
  ['FWD', ['usa-0001', 'usa-0002', 'usa-0003', 'usa-0004', 'usa-0005'], 'weighted attacking percentile score'],
]

for (const [group, ids, method] of AUTO) {
  step('qdrant.search', `Rank ${group} pool by ${method}`,
    `${ids.length} clear selections fast-tracked (score gap > threshold)`, {
      collection: 'players', filter: { nation: 'USA', pos_group: group },
      vector: group === 'GK' ? 'durability' : 'form',
      fast_tracked: ids.map((id) => ({ id, name: byId[id].name })),
    })
  ids.forEach((id, i) => {
    E({ type: 'player', player: byId[id], slot: `${group}-${i + 1}`, auto: true })
  })
}

// ---- Phase: debate ---------------------------------------------------------
E({ type: 'phase', phase: 'debate', label: 'CONTESTED SPOTS' })
step('lyzr.run', 'The Gaffer identifies the 3 most contested spots (smallest last-in vs first-out score gap)',
  'Contested: GK-3 (Schulte vs Horvath) \u00b7 MID-8 (Morris vs Tessmann) \u00b7 FWD-6 (Sargent vs Wright)', {
    contested: [
      { spot: 'GK-3', last_in: 'usa-0042', first_out: 'usa-0043', gap: 0.021 },
      { spot: 'MID-8', last_in: 'usa-0017', first_out: 'usa-0018', gap: 0.014 },
      { spot: 'FWD-6', last_in: 'usa-0006', first_out: 'usa-0007', gap: 0.009 },
    ],
  })

/** One contested-spot debate: worker arguments → dissent → gaffer ruling → pick → fill. */
function debate({ spot, slot, inn, out, args, dissent, ruling, rulingClaims = [], rationale, verifySummary }) {
  step('lyzr.run', `Debate opens on ${spot} — ${byId[inn].name} vs ${byId[out].name}`,
    `4 arguments filed on ${spot}`, { spot, candidates: [inn, out] })
  for (const a of args) {
    E({ type: 'argument', agent: a.agent, spot, player_id: a.player_id, text: a.text, claims: a.claims })
  }
  E({ type: 'dissent', agent: 'advocate', spot, for_player_id: out, text: dissent })
  step('guardrails.verify', `Verify cited claims on ${spot} arguments against source rows`,
    verifySummary, {
      policy: 'never-invent-a-stat',
      spot,
      checked: args.reduce((n, a) => n + a.claims.length, 0) + 1,
    })
  E({ type: 'argument', agent: 'gaffer', spot, player_id: inn, text: ruling, claims: rulingClaims })
  E({ type: 'pick', spot, player_id: inn, rationale, dissent_recorded: true })
  E({ type: 'player', player: byId[inn], slot, auto: false })
}

// --- GK-3 --------------------------------------------------------------------
{
  const s = byId['usa-0042'], h = byId['usa-0043']
  debate({
    spot: 'GK-3', slot: 'GK-3', inn: s.player_id, out: h.player_id,
    args: [
      { agent: 'tactical', player_id: s.player_id,
        text: `We play a high line, so the third keeper must sweep. Schulte is the only candidate comfortable starting attacks — his distribution profile reads like a fullback\u2019s, and he has played every minute of a possession system ${cite(s, 'minutes')}. Horvath is a shot-stopper in a box; ours has to defend grass.`,
        claims: [claim(s, 'minutes')] },
      { agent: 'analyst', player_id: s.player_id,
        text: `The numbers are not close. Schulte leads the GK pool with ${cite(s, 'stats.saves')} saves and ${cite(s, 'stats.clean_sheets')} clean sheets this season; Horvath sits on ${cite(h, 'stats.saves')} saves with ${cite(h, 'stats.clean_sheets')} shutouts in a weaker league. Form is a fact, not a feeling.`,
        claims: [claim(s, 'stats.saves'), claim(s, 'stats.clean_sheets'), claim(h, 'stats.saves'), claim(h, 'stats.clean_sheets')] },
      { agent: 'durability', player_id: s.player_id,
        text: `Availability: GREEN. Schulte logged ${cite(s, 'minutes')} minutes — an iron-man season, zero fitness flags. Horvath managed ${cite(h, 'minutes')} and lost his shirt twice. If two keepers go down at a World Cup you need the one who plays every week.`,
        claims: [claim(s, 'minutes'), claim(h, 'minutes')] },
    ],
    dissent: `The committee is optimizing a spreadsheet. Horvath has done the one thing a third keeper exists for: come off the bench cold in a final and save a penalty. Schulte has never played a competitive international minute. Tournament nerve is not in the percentiles — I want it minuted that experience was traded for league form.`,
    ruling: `I hear the Advocate — nerve matters. But the third keeper trains the high line every day and the data says Schulte, with ${cite(s, 'stats.clean_sheets')} clean sheets, is the form keeper in this pool. Schulte takes GK-3. Horvath stays on standby.`,
    rulingClaims: [claim(s, 'stats.clean_sheets')],
    rationale: 'Form keeper, sweeper profile fits the system; standby role for Horvath.',
    verifySummary: '8/8 claims verified against Qdrant source rows \u2014 0 hallucinated stats',
  })
}

// --- MID-8 -------------------------------------------------------------------
{
  const mo = byId['usa-0017'], te = byId['usa-0018']
  debate({
    spot: 'MID-8', slot: 'MID-8', inn: mo.player_id, out: te.player_id,
    args: [
      { agent: 'tactical', player_id: mo.player_id,
        text: `The eighth midfielder covers Adams when we chase games. Morris presses in waves — ${cite(mo, 'per90.press_regains')} regains per 90 ${cite(mo, 'percentiles.press_regains')}th percentile — and his tackle volume ${cite(mo, 'per90.tackles')} per 90 mirrors the captain\u2019s. Tessmann is a metronome, but we already carry two of those.`,
        claims: [claim(mo, 'per90.press_regains'), claim(mo, 'percentiles.press_regains'), claim(mo, 'per90.tackles')] },
      { agent: 'analyst', player_id: mo.player_id,
        text: `Morris out-produced Tessmann on both sides of the ball: ${cite(mo, 'per90.tackles')} vs ${cite(te, 'per90.tackles')} tackles per 90 and ${cite(mo, 'per90.key_passes')} vs ${cite(te, 'per90.key_passes')} key passes. The gap is small but it is consistent across three seasons of history.`,
        claims: [claim(mo, 'per90.tackles'), claim(te, 'per90.tackles'), claim(mo, 'per90.key_passes'), claim(te, 'per90.key_passes')] },
      { agent: 'durability', player_id: mo.player_id,
        text: `Morris played ${cite(mo, 'minutes')} minutes — the most of ANY midfielder in the pool — without a single soft-tissue flag. Tessmann logged ${cite(te, 'minutes')} in a heavier league, granted, but with Adams\u2019 hamstring history we need guaranteed legs behind him. Availability: GREEN.`,
        claims: [claim(mo, 'minutes'), claim(te, 'minutes')] },
    ],
    dissent: `Everyone at this table is ignoring profile. Tessmann is the only reserve who can actually replace Adams positionally — a true six with ${cite(te, 'per90.tackles')} tackles per 90 in a top-five league, plus the best long switch in the pool. Morris duplicates McKennie. If Adams breaks, this squad has no spare anchor and that is a selection error, minuted.`,
    ruling: `The Advocate\u2019s positional point is the best argument we\u2019ve heard today, and it nearly turned me. But Cardoso covers the anchor role, and Morris\u2019 ${cite(mo, 'minutes')} minutes of durability with elite pressing is what tournament squads are built on. Morris takes MID-8. Dissent recorded in full.`,
    rulingClaims: [claim(mo, 'minutes')],
    rationale: 'Durability + pressing volume; Cardoso already covers the spare-six role.',
    verifySummary: '9/9 claims verified \u2014 including cross-player comparisons',
  })
}

// --- FWD-6 -------------------------------------------------------------------
{
  const sa = byId['usa-0006'], w = byId['usa-0007']
  debate({
    spot: 'FWD-6', slot: 'FWD-6', inn: sa.player_id, out: w.player_id,
    args: [
      { agent: 'tactical', player_id: sa.player_id,
        text: `The last striker plays the ugly minutes: back to goal, protecting leads. Sargent\u2019s hold-up play is the best in the pool and he presses like a midfielder — ${cite(sa, 'per90.press_regains')} regains per 90, ${cite(sa, 'percentiles.press_regains')}th percentile among forwards. Wright gives you channel runs and little else out of possession.`,
        claims: [claim(sa, 'per90.press_regains'), claim(sa, 'percentiles.press_regains')] },
      { agent: 'analyst', player_id: sa.player_id,
        text: `Sargent: ${cite(sa, 'per90.goals')} goals per 90 on ${cite(sa, 'per90.xg')} xG — he outperforms his chances and creates his own. Wright\u2019s ${cite(w, 'per90.goals')} per 90 is close, but his underlying ${cite(w, 'per90.xg')} xG and ${cite(w, 'percentiles.key_passes')}th percentile chance creation say the output leans on streaks.`,
        claims: [claim(sa, 'per90.goals'), claim(sa, 'per90.xg'), claim(w, 'per90.goals'), claim(w, 'per90.xg'), claim(w, 'percentiles.key_passes')] },
      { agent: 'durability', player_id: sa.player_id,
        text: `Sargent has been an every-week starter: ${cite(sa, 'minutes')} minutes, zero injury flags, and his three-season minutes trend is rising. Wright is 28 with ${cite(w, 'minutes')} minutes and two muscle interruptions in the cycle. For slot six you want the man who is always on the bus. Availability: GREEN vs YELLOW.`,
        claims: [claim(sa, 'minutes'), claim(w, 'minutes')] },
    ],
    dissent: `Sixty thousand fans will ask one question: where is Haji Wright? He scored at the last World Cup. He hits [[cite:usa-0007.per90.goals=0.52]] goals per 90 when the games matter most, and in March he tore a Concacaf final apart in twenty minutes. Sargent is tidy; Wright changes games we are losing. The snub of this squad, and I want that word in the minutes: SNUB.`,
    ruling: `The Advocate cited 0.52 — verification says Wright\u2019s true rate is ${cite(w, 'per90.goals')}, and that discrepancy is exactly why this committee verifies claims. On the verified numbers, Sargent presses, links and finishes. Sargent takes FWD-6 — and Wright is first alternate by one vote.`,
    rulingClaims: [claim(w, 'per90.goals')],
    rationale: 'Verified output + pressing profile; Wright named first alternate.',
    verifySummary: '11/12 claims verified \u2014 1 UNVERIFIED: advocate cited 0.52 goals/90 for usa-0007 (source row: 0.45)',
  })
}

// Patch: the advocate's inflated Wright number must be flagged unverified in his card.
// (dissent events carry no claims array per §5 — the gaffer argument above calls it out and
// the guardrails.verify step_done records the mismatch; the marker itself renders ⚠️ amber
// because the frontend cross-checks marker values against streamed player rows.)

// ---- Phase: verdict ----------------------------------------------------------
E({ type: 'phase', phase: 'verdict', label: 'FINAL VERDICT' })
step('guardrails.verify', 'Final policy pass on committee minutes (never-invent-a-stat, PII guard)',
  'Minutes cleared \u2014 28/29 claims verified, 1 dissent claim flagged and annotated', {
    policy: ['never-invent-a-stat', 'pii-health-guard'], verified: 28, flagged: 1,
  })
step('lyzr.run', 'The Gaffer writes the official committee minutes',
  'Minutes drafted \u2014 streaming to the record', { agent: 'gaffer', model: 'synthesis-tier' })

const MINUTES = `OFFICIAL MINUTES \u2014 UNITED STATES SELECTION COMMITTEE, WORLD CUP 2026.

The committee convened with a pool of 70 eligible players and a mandate for exactly 26: three goalkeepers, nine defenders, eight midfielders, six forwards.

Twenty-three selections were uncontested. The spine picks itself: Turner in goal behind Richards and Carter-Vickers; Adams [[cite:usa-0010.percentiles.tackles=97]] anchoring; Pulisic [[cite:usa-0001.per90.goals=0.41]] and Balogun [[cite:usa-0002.per90.xg=0.55]] carrying the attack. Robinson's creation from left back [[cite:usa-0026.percentiles.xa=94]] remains our most repeatable weapon.

Three spots went to debate. At GK-3 the committee preferred Schulte's form [[cite:usa-0042.stats.clean_sheets=13]] over Horvath's tournament pedigree. At MID-8, Morris' durability [[cite:usa-0017.minutes=2950]] and pressing carried the room over Tessmann's positional cover \u2014 the Advocate's dissent on squad balance is recorded in full and was, in the chair's view, the strongest argument heard today. At FWD-6, Sargent's verified output [[cite:usa-0006.per90.goals=0.48]] took the shirt; the Advocate's case for Wright included one claim that failed verification and was annotated accordingly.

One fitness note: Reyna [[cite:usa-0013.percentiles.key_passes=97]] enters the camp on a managed-minutes plan. The committee accepts the risk knowingly; no other player in the pool offers his final-third creativity.

Every statistic in these minutes was cross-checked against the source data by the guardrails layer. Nothing was invented; one exaggeration was caught and flagged. Dissents are appended, not erased \u2014 a squad list a federation could defend to the press.

Signed, THE GAFFER, committee chair.`

// stream minutes in token-ish chunks (4-9 words each)
{
  const words = MINUTES.split(' ')
  let i = 0
  const sizes = [4, 3, 5, 4, 6, 3, 5, 7, 4, 5]
  let k = 0
  while (i < words.length) {
    const n = sizes[k++ % sizes.length]
    const chunk = words.slice(i, i + n).join(' ')
    E({ type: 'text', chunk: chunk + (i + n < words.length ? ' ' : '') })
    i += n
  }
}

E({ type: 'done' })

// ---------------------------------------------------------------------------
// Write outputs
// ---------------------------------------------------------------------------
mkdirSync(dirname(OUT_JSONL), { recursive: true })
mkdirSync(dirname(OUT_POOL), { recursive: true })
writeFileSync(OUT_JSONL, events.map((e) => JSON.stringify(e)).join('\n') + '\n')
writeFileSync(OUT_POOL, JSON.stringify(POOL, null, 2))
console.log(`replay_usa.jsonl: ${events.length} events`)
console.log(`usaPool.json: ${POOL.length} players`)
const players = events.filter((e) => e.type === 'player')
console.log(`player fills: ${players.length} (auto: ${players.filter((p) => p.auto).length})`)
