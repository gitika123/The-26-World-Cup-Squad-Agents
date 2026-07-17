/**
 * TrendChart — hand-built inline SVG area/line chart of a player's last three
 * seasons (history + current). Gold current season, muted history, hover
 * tooltips, draw-on line animation. No chart library.
 */
import { useMemo, useState } from 'react'
import { fmtDec, fmtInt } from '../lib/format'
import type { Player, PlayerSeason } from '../types'

type MetricKey = 'goals' | 'assists' | 'xg' | 'xa' | 'minutes'

const METRICS: Array<{ key: MetricKey; label: string; fmt: (n: number) => string }> = [
  { key: 'goals', label: 'Goals', fmt: fmtInt },
  { key: 'xg', label: 'xG', fmt: (n) => fmtDec(n, 1) },
  { key: 'assists', label: 'Assists', fmt: fmtInt },
  { key: 'xa', label: 'xA', fmt: (n) => fmtDec(n, 1) },
  { key: 'minutes', label: 'Minutes', fmt: fmtInt },
]

interface SeasonPoint {
  season: string
  current: boolean
  data: PlayerSeason
}

const W = 340
const H = 150
const PAD = { l: 12, r: 30, t: 18, b: 26 } // right pad hosts the mono y-axis ticks

export default function TrendChart({ player }: { player: Player }) {
  const [metric, setMetric] = useState<MetricKey>('goals')
  const [hover, setHover] = useState<number | null>(null)

  const seasons = useMemo<SeasonPoint[]>(() => {
    const past = Object.entries(player.history ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([season, data]) => ({ season, current: false, data }))
    const current: SeasonPoint = {
      season: 'This season',
      current: true,
      data: {
        minutes: player.minutes,
        goals: player.stats?.goals ?? 0,
        assists: player.stats?.assists ?? 0,
        xg: player.stats?.xg ?? 0,
        xa: player.stats?.xa ?? 0,
      },
    }
    return [...past, current]
  }, [player])

  if (seasons.length < 2) {
    return (
      <div className="flex h-[150px] items-center justify-center rounded-md border border-dashed border-pitch-700 font-mono text-[10px] uppercase tracking-widest text-ink-muted/60">
        No season history in this payload
      </div>
    )
  }

  const meta = METRICS.find((m) => m.key === metric)!
  const values = seasons.map((s) => s.data[metric] ?? 0)
  const max = Math.max(...values, 0.001) * 1.2
  const innerW = W - PAD.l - PAD.r
  const innerH = H - PAD.t - PAD.b
  const px = (i: number) => PAD.l + (innerW * i) / (seasons.length - 1)
  const py = (v: number) => PAD.t + innerH - (innerH * v) / max
  const pts = values.map((v, i) => ({ x: px(i), y: py(v) }))
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${H - PAD.b} L${pts[0].x.toFixed(1)},${H - PAD.b} Z`
  const last = pts[pts.length - 1]
  const prev = pts[pts.length - 2]

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    let best = 0
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].x - x) < Math.abs(pts[best].x - x)) best = i
    setHover(best)
  }

  return (
    <div>
      {/* metric toggle */}
      <div className="mb-2 flex flex-wrap gap-1.5">
        {METRICS.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setMetric(m.key)}
            className={[
              'rounded-sm border px-2 py-1 font-mono text-[9px] uppercase tracking-wider transition-all duration-150',
              m.key === metric
                ? 'border-gold bg-gold/15 text-gold'
                : 'border-pitch-700 text-ink-muted hover:border-gold/60 hover:text-ink',
            ].join(' ')}
          >
            {m.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          key={metric + player.player_id}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label={`${meta.label} across ${seasons.length} seasons`}
        >
          <defs>
            <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#C9A227" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#C9A227" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {/* gridlines + right-edge y ticks (mono, muted) */}
          {[0.25, 0.5, 0.75].map((f) => (
            <g key={f}>
              <line
                x1={PAD.l}
                x2={W - PAD.r}
                y1={PAD.t + innerH * f}
                y2={PAD.t + innerH * f}
                stroke="#1E3A2F"
                strokeWidth="1"
                strokeDasharray="3 4"
              />
              <text
                x={W - PAD.r + 3}
                y={PAD.t + innerH * f + 2.5}
                textAnchor="start"
                fill="#8FA89C"
                opacity="0.55"
                style={{ font: '500 7px "JetBrains Mono", monospace', fontVariantNumeric: 'tabular-nums' }}
              >
                {meta.fmt(max * (1 - f))}
              </text>
            </g>
          ))}
          {/* baseline axis */}
          <line
            x1={PAD.l}
            x2={W - PAD.r}
            y1={H - PAD.b}
            y2={H - PAD.b}
            stroke="#2A5C45"
            strokeWidth="1"
            opacity="0.6"
          />
          <path d={area} fill="url(#trend-fill)" className="chart-area" />
          {/* history line (muted) */}
          <path d={line} fill="none" stroke="#2A5C45" strokeWidth="2" className="chart-line" />
          {/* current-season segment in gold over the top */}
          <path
            d={`M${prev.x.toFixed(1)},${prev.y.toFixed(1)} L${last.x.toFixed(1)},${last.y.toFixed(1)}`}
            fill="none"
            stroke="#C9A227"
            strokeWidth="2.5"
            className="chart-line"
            style={{ filter: 'drop-shadow(0 0 6px rgba(201,162,39,0.6))' }}
          />
          {/* points + x labels */}
          {pts.map((p, i) => {
            const cur = seasons[i].current
            return (
              <g key={i}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={hover === i ? 5 : cur ? 4.5 : 3}
                  fill={cur ? '#C9A227' : '#10201A'}
                  stroke={cur ? '#E7C65A' : '#2A5C45'}
                  strokeWidth="1.5"
                  style={cur ? { filter: 'drop-shadow(0 0 8px rgba(201,162,39,0.7))' } : undefined}
                />
                <text
                  x={p.x}
                  y={H - 8}
                  textAnchor={i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}
                  fill={cur ? '#C9A227' : '#8FA89C'}
                  style={{ font: '700 8.5px "JetBrains Mono", monospace', letterSpacing: '0.08em' }}
                >
                  {seasons[i].season.toUpperCase()}
                </text>
              </g>
            )
          })}
        </svg>

        {/* hover tooltip */}
        {hover !== null && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded border border-pitch-700 bg-pitch-950 px-2 py-1 font-mono text-[10px] text-ink shadow-card"
            style={{
              left: `${(pts[hover].x / W) * 100}%`,
              top: `${(pts[hover].y / H) * 100}%`,
              transform: 'translate(-50%, -130%)',
            }}
          >
            <span className={seasons[hover].current ? 'text-gold' : 'text-ink-muted'}>
              {seasons[hover].season} ·{' '}
            </span>
            {meta.label} {meta.fmt(values[hover])}
            <span className="text-ink-muted"> · {fmtInt(seasons[hover].data.minutes)}′</span>
          </div>
        )}
      </div>
    </div>
  )
}
