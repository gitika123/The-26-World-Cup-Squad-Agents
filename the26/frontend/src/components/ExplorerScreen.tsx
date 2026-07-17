/**
 * EXPLORER — World Cup pool browser (#/explorer).
 * Left: federation rail (/facets). Main: nation header ("ROAD TO 2026"),
 * pos-group segmented control, sort chips, pool card grid with LOAD MORE
 * pagination, and the sliding player dossier drawer.
 * League is deliberately just a small chip on cards — this is nations,
 * pools and squads, not league browsing.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  fetchFacets,
  fetchPool,
  SORT_OPTIONS,
  type FacetNation,
} from '../lib/explorerApi'
import { fmtInt } from '../lib/format'
import type { Player, PosGroup } from '../types'
import Flag from './Flag'
import NationRail from './NationRail'
import PlayerDrawer from './PlayerDrawer'
import { PoolCard, PoolSkeletonGrid } from './PoolGrid'

const PAGE_SIZE = 24
const POS_TABS: Array<PosGroup | 'ALL'> = ['ALL', 'GK', 'DEF', 'MID', 'FWD']

export default function ExplorerScreen() {
  // federation directory
  const [facets, setFacets] = useState<FacetNation[]>([])
  const [facetsLoading, setFacetsLoading] = useState(true)
  const [facetsOffline, setFacetsOffline] = useState(false)
  // pool query
  const [nation, setNation] = useState<string | null>(null)
  const [posGroup, setPosGroup] = useState<PosGroup | 'ALL'>('ALL')
  const [sortId, setSortId] = useState(SORT_OPTIONS[0].id)
  // pool data
  const [players, setPlayers] = useState<Player[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [poolLoading, setPoolLoading] = useState(false)
  const [moreLoading, setMoreLoading] = useState(false)
  const [poolOffline, setPoolOffline] = useState(false)
  const [lastPageLen, setLastPageLen] = useState(0)
  // dossier drawer
  const [drawer, setDrawer] = useState<{ id: string; seed?: Player } | null>(null)

  const genRef = useRef(0)
  const sort = SORT_OPTIONS.find((s) => s.id === sortId) ?? SORT_OPTIONS[0]

  const loadFacets = useCallback(() => {
    setFacetsLoading(true)
    setFacetsOffline(false)
    fetchFacets()
      .then((rows) => {
        if (rows.length === 0) {
          setFacetsOffline(true)
          return
        }
        setFacets(rows)
        setNation((cur) => cur ?? rows.find((r) => /^(usa|united states)$/i.test(r.nation))?.nation ?? rows[0].nation)
      })
      .catch(() => setFacetsOffline(true))
      .finally(() => setFacetsLoading(false))
  }, [])

  useEffect(loadFacets, [loadFacets])

  // fresh page whenever the query context changes
  useEffect(() => {
    if (!nation) return
    const gen = ++genRef.current
    setPoolLoading(true)
    setPoolOffline(false)
    setPlayers([])
    setTotal(null)
    fetchPool({ nation, posGroup, sort: sortId, limit: PAGE_SIZE, offset: 0 })
      .then(({ players: rows, total: t }) => {
        if (gen !== genRef.current) return
        setPlayers(rows)
        setTotal(t)
        setLastPageLen(rows.length)
      })
      .catch(() => {
        if (gen === genRef.current) setPoolOffline(true)
      })
      .finally(() => {
        if (gen === genRef.current) setPoolLoading(false)
      })
  }, [nation, posGroup, sortId])

  const loadMore = () => {
    if (!nation || moreLoading) return
    const gen = genRef.current
    setMoreLoading(true)
    fetchPool({ nation, posGroup, sort: sortId, limit: PAGE_SIZE, offset: players.length })
      .then(({ players: rows, total: t }) => {
        if (gen !== genRef.current) return
        setPlayers((cur) => {
          const seen = new Set(cur.map((p) => p.player_id))
          return [...cur, ...rows.filter((p) => !seen.has(p.player_id))]
        })
        if (t !== null) setTotal(t)
        setLastPageLen(rows.length)
      })
      .catch(() => undefined)
      .finally(() => {
        if (gen === genRef.current) setMoreLoading(false)
      })
  }

  // client-side re-sort of everything loaded — a no-op when the backend
  // honors ?sort=, still correct when it doesn't
  const sorted = useMemo(() => {
    const dir = sort.asc ? 1 : -1
    return [...players].sort((a, b) => dir * (sort.get(a) - sort.get(b)))
  }, [players, sort])

  const poolCount = total ?? (facets.find((f) => f.nation === nation)?.count || players.length)
  const hasMore = total !== null ? players.length < total : lastPageLen === PAGE_SIZE

  return (
    <div className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-4 p-4 md:p-5 lg:grid-cols-[260px_1fr]">
      {/* LEFT — federation rail */}
      <div className="lg:sticky lg:top-[4rem] lg:h-[calc(100vh-5.25rem)]">
        <NationRail
          facets={facets}
          loading={facetsLoading}
          offline={facetsOffline}
          active={nation}
          onSelect={(n) => {
            setNation(n)
            setPosGroup('ALL')
          }}
          onRetry={loadFacets}
        />
      </div>

      {/* MAIN — pool browser */}
      <div className="min-w-0">
        {nation ? (
          <>
            {/* nation header */}
            <header key={nation} className="anim-card-in relative overflow-hidden rounded-lg border border-pitch-700 bg-gradient-to-r from-pitch-900 via-pitch-900 to-pitch-950 px-6 py-5">
              <div className="pitch-lines-animated" aria-hidden>
                {Array.from({ length: 3 }, (_, i) => (
                  <span key={i} style={{ top: `${25 + i * 25}%`, animationDelay: `${i * 1.3}s` }} />
                ))}
              </div>
              <div className="relative flex flex-wrap items-center gap-5">
                <span className="relative inline-flex shrink-0 items-center justify-center">
                  {/* soft gold halo behind the federation flag */}
                  <span
                    className="absolute inset-[-18px] rounded-full bg-gold/20 blur-2xl"
                    aria-hidden
                  />
                  <Flag
                    nation={nation}
                    size={96}
                    rounded
                    shadow
                    className="relative drop-shadow-[0_0_24px_rgba(201,162,39,0.35)]"
                  />
                </span>
                <div>
                  <h1 className="display-title text-3xl leading-none text-ink md:text-5xl">{nation}</h1>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <span className="kicker rounded-sm bg-gold px-2 py-0.5 text-[9px] text-pitch-950">
                      Road to 2026
                    </span>
                    <span className="font-mono text-[11px] uppercase tracking-widest text-ink-muted">
                      {poolCount > 0 ? `${fmtInt(poolCount)} players in the pool` : 'Pool size unknown'}
                    </span>
                  </div>
                </div>
              </div>
            </header>

            {/* controls */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              {/* pos_group segmented control */}
              <div className="flex overflow-hidden rounded-md border border-pitch-700 bg-pitch-900/80">
                {POS_TABS.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setPosGroup(g)}
                    aria-pressed={posGroup === g}
                    className={[
                      'display-title px-3.5 py-2 text-[11px] leading-none transition-all duration-200 md:px-4',
                      posGroup === g
                        ? 'bg-gold text-pitch-950 shadow-glow-gold'
                        : 'text-ink-muted hover:bg-pitch-800 hover:text-ink',
                    ].join(' ')}
                  >
                    {g}
                  </button>
                ))}
              </div>

              {/* sort chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="kicker mr-1 text-[9px] text-ink-muted/70">Sort</span>
                {SORT_OPTIONS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSortId(s.id)}
                    aria-pressed={s.id === sortId}
                    className={[
                      'rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider transition-all duration-150',
                      s.id === sortId
                        ? 'border-gold bg-gold/15 text-gold'
                        : 'border-pitch-700 text-ink-muted hover:border-gold/60 hover:text-ink',
                    ].join(' ')}
                  >
                    {s.label} {s.id === sortId ? (s.asc ? '↑' : '↓') : ''}
                  </button>
                ))}
              </div>
            </div>

            {/* pool grid */}
            <div className="mt-4">
              {poolLoading ? (
                <PoolSkeletonGrid />
              ) : poolOffline ? (
                <div className="anim-card-in panel flex flex-col items-center gap-3 px-8 py-14 text-center">
                  <span className="text-3xl" aria-hidden>🛰️</span>
                  <p className="display-title text-xl text-ink">
                    No pool loaded — <span className="gold-foil">the scouts are on the road</span>
                  </p>
                  <p className="max-w-md font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    /api/explorer/pool is not answering — start the backend on :8080 to browse the{' '}
                    {nation} pool. The committee room runs anywhere.
                  </p>
                </div>
              ) : sorted.length === 0 ? (
                <div className="anim-card-in panel flex flex-col items-center gap-3 px-8 py-14 text-center">
                  <span className="text-3xl" aria-hidden>🔍</span>
                  <p className="display-title text-xl text-ink">Nobody in this cut</p>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                    No {posGroup === 'ALL' ? '' : `${posGroup} `}players returned for {nation} — the
                    scouts kept their notebooks shut
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                    {sorted.map((p, i) => (
                      <PoolCard
                        key={p.player_id}
                        player={p}
                        rank={i + 1}
                        sort={sort}
                        delay={Math.min(i % PAGE_SIZE, 16) * 40}
                        onOpen={(pl) => setDrawer({ id: pl.player_id, seed: pl })}
                      />
                    ))}
                  </div>
                  {hasMore && (
                    <div className="mt-6 flex justify-center">
                      <button
                        type="button"
                        onClick={loadMore}
                        disabled={moreLoading}
                        className="kicker rounded border border-gold bg-gold/10 px-6 py-2.5 text-[11px] text-gold shadow-glow-gold transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60"
                      >
                        {moreLoading ? 'Calling up…' : `Load more — ${fmtInt(players.length)} of ${total !== null ? fmtInt(total) : '…'}`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </>
        ) : (
          /* no nation yet — mirror the final layout with skeletons / offline note */
          <div className="space-y-4">
            {facetsOffline ? (
              <div className="anim-card-in panel flex flex-col items-center gap-4 px-8 py-20 text-center">
                <span className="text-4xl" aria-hidden>🌍</span>
                <h1 className="display-title text-2xl text-ink md:text-3xl">
                  The <span className="gold-foil">pool explorer</span> needs the live backend
                </h1>
                <p className="max-w-md font-mono text-[11px] uppercase tracking-wider text-ink-muted">
                  Federation pools stream from Qdrant via FastAPI on :8080. The committee room runs
                  anywhere — even fully offline.
                </p>
              </div>
            ) : (
              <>
                <div className="skeleton h-[104px] rounded-lg" />
                <div className="flex gap-3">
                  <div className="skeleton h-9 w-64 rounded-md" />
                  <div className="skeleton h-9 w-80 rounded-full" />
                </div>
                <PoolSkeletonGrid />
              </>
            )}
          </div>
        )}
      </div>

      {drawer && (
        <PlayerDrawer playerId={drawer.id} seed={drawer.seed} onClose={() => setDrawer(null)} />
      )}
    </div>
  )
}
