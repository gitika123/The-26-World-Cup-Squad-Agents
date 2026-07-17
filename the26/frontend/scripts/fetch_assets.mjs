#!/usr/bin/env node
/**
 * fetch_assets.mjs — pre-download REAL assets for "The 26" demo.
 *
 *   node scripts/fetch_assets.mjs            # flags + player photos
 *   node scripts/fetch_assets.mjs --flags    # flags only
 *   node scripts/fetch_assets.mjs --photos   # photos only
 *
 * 1. Flags  — every iso2 code declared in src/lib/flags.ts is downloaded
 *    from flagcdn.com into public/flags/{iso2}.svg (kept in sync with the
 *    runtime map by parsing flags.ts directly).
 * 2. Photos — reads ../data/players.json (+ real_players.json when present)
 *    and fetches a 256px Wikipedia pageimages thumbnail for every USA +
 *    England pool player into public/players/{player_id}.jpg. Rate-limit
 *    friendly (~1 req/300ms), skips disambiguation pages and 404s, writes
 *    public/players/manifest.json (ids with a bundled jpg) and reports the
 *    hit rate + total asset weight.
 */
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FLAGS_DIR = path.join(ROOT, 'public', 'flags')
const PLAYERS_DIR = path.join(ROOT, 'public', 'players')
const FLAGS_TS = path.join(ROOT, 'src', 'lib', 'flags.ts')
const DATA_DIR = path.resolve(ROOT, '..', 'data')

const THUMB_SIZE = 256
const DELAY_MS = 300
const UA = 'The26-Hackathon-AssetFetcher/1.0 (sports world cup demo; contact: none)'
const GLOBAL_STARS = new Set([
  'Lionel Messi', 'Cristiano Ronaldo', 'Jude Bellingham', 'Kylian Mbappé',
  'Lamine Yamal', 'Pedri', 'Rodri', 'Julián Álvarez', 'Lautaro Martínez',
])
const WIKI_TITLES = new Map([['Rodri', 'Rodri (footballer, born 1996)']])

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function fetchOk(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA } })
  return res.ok ? res : null
}

// ---------------------------------------------------------------- flags ----

/** Parse the iso2 codes out of src/lib/flags.ts so the sets never drift. */
async function iso2Codes() {
  const src = await readFile(FLAGS_TS, 'utf8')
  const codes = new Set()
  for (const m of src.matchAll(/:\s*'([a-z]{2}(?:-[a-z]{3})?)'/g)) codes.add(m[1])
  return [...codes].sort()
}

async function fetchFlags() {
  await mkdir(FLAGS_DIR, { recursive: true })
  const codes = await iso2Codes()
  let ok = 0
  let skipped = 0
  let failed = 0
  for (const code of codes) {
    const dest = path.join(FLAGS_DIR, `${code}.svg`)
    if (existsSync(dest)) {
      skipped++
      continue
    }
    const res = await fetchOk(`https://flagcdn.com/${code}.svg`)
    if (!res) {
      console.warn(`  ✗ flag ${code} — download failed`)
      failed++
      continue
    }
    await writeFile(dest, Buffer.from(await res.arrayBuffer()))
    ok++
    await sleep(60) // gentle on flagcdn
  }
  console.log(`Flags: ${ok} downloaded, ${skipped} already present, ${failed} failed (${codes.length} total codes)`)
}

// --------------------------------------------------------------- photos ----

async function loadPlayers() {
  const players = new Map() // player_id -> {name, nation}
  for (const file of ['players.json', 'real_players.json']) {
    const p = path.join(DATA_DIR, file)
    if (!existsSync(p)) continue
    const raw = JSON.parse(await readFile(p, 'utf8'))
    const list = Array.isArray(raw) ? raw : raw.players ?? []
    for (const pl of list) {
      if (!pl?.player_id || !pl?.name) continue
      const nation = String(pl.nation ?? '').toUpperCase()
      if (
        nation === 'USA' || nation === 'UNITED STATES' || nation === 'ENGLAND' ||
        nation === 'ENG' || GLOBAL_STARS.has(pl.name)
      ) {
        players.set(pl.player_id, { name: WIKI_TITLES.get(pl.name) ?? pl.name, nation })
      }
    }
  }
  return players
}

/** GET with 429/5xx-aware retry (respects Retry-After, exp backoff). */
async function fetchWithRetry(url, tries = 4) {
  for (let attempt = 1; attempt <= tries; attempt++) {
    const res = await fetch(url, { headers: { 'user-agent': UA } })
    if (res.ok) return res
    if (res.status === 429 || res.status >= 500) {
      const wait = Math.max(Number(res.headers.get('retry-after')) * 1000 || 0, 2000 * attempt)
      console.warn(`  … HTTP ${res.status}, backing off ${Math.round(wait / 1000)}s (attempt ${attempt}/${tries})`)
      await sleep(wait)
      continue
    }
    return null // hard 4xx — don't retry
  }
  return null
}

const WIKI_BATCH = 40 // API allows 50 titles/query for anonymous clients

/** Batched pageimages query — Map<inputTitle, thumbUrl|null>. */
async function wikiThumbBatch(titles) {
  const out = new Map(titles.map((t) => [t, null]))
  for (let i = 0; i < titles.length; i += WIKI_BATCH) {
    const chunk = titles.slice(i, i + WIKI_BATCH)
    const url =
      'https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2' +
      '&redirects=1&prop=pageimages%7Cpageprops&piprop=thumbnail&pilimit=max' +
      `&pithumbsize=${THUMB_SIZE}&titles=${encodeURIComponent(chunk.join('|'))}`
    const res = await fetchWithRetry(url)
    if (!res) {
      console.warn(`  ✗ batch query failed (${chunk.length} titles)`)
      continue
    }
    const q = (await res.json())?.query ?? {}
    // follow normalized ("Sergino Dest" → "Sergiño Dest") and redirect hops
    const follow = new Map()
    for (const n of q.normalized ?? []) follow.set(n.from, n.to)
    for (const r of q.redirects ?? []) follow.set(r.from, r.to)
    const resolveTitle = (t) => {
      const seen = new Set()
      let cur = t
      while (follow.has(cur) && !seen.has(cur)) {
        seen.add(cur)
        cur = follow.get(cur)
      }
      return cur
    }
    const byTitle = new Map((q.pages ?? []).map((p) => [p.title, p]))
    for (const t of chunk) {
      const page = byTitle.get(resolveTitle(t))
      if (!page || page.missing) continue
      if (page.pageprops && 'disambiguation' in page.pageprops) continue // never the player
      out.set(t, page.thumbnail?.source ?? null)
    }
    await sleep(DELAY_MS)
  }
  return out
}

async function fetchPhotos() {
  await mkdir(PLAYERS_DIR, { recursive: true })
  const players = await loadPlayers()
  if (players.size === 0) {
    console.warn(`Photos: no USA/England/global-star players found under ${DATA_DIR} — skipping`)
    return
  }
  console.log(`Photos: resolving ${players.size} USA + England + global-star players via Wikipedia…`)
  let hits = 0
  let misses = 0
  let cached = 0
  const manifest = []

  // players still needing a photo
  const pending = []
  for (const [id, { name }] of players) {
    if (existsSync(path.join(PLAYERS_DIR, `${id}.jpg`))) {
      cached++
      manifest.push(id)
    } else {
      pending.push({ id, name })
    }
  }

  // pass 1: plain names · pass 2: "(footballer)" · pass 3: "(soccer)" —
  // US players are often disambiguated as "Name (soccer)" on en.wiki
  const thumbs = await wikiThumbBatch(pending.map((p) => p.name))
  const miss1 = pending.filter((p) => !thumbs.get(p.name))
  const retryThumbs = miss1.length
    ? await wikiThumbBatch(miss1.map((p) => `${p.name} (footballer)`))
    : new Map()
  const miss2 = miss1.filter((p) => !retryThumbs.get(`${p.name} (footballer)`))
  const retryThumbs2 = miss2.length
    ? await wikiThumbBatch(miss2.map((p) => `${p.name} (soccer)`))
    : new Map()

  for (const { id, name } of pending) {
    const thumb =
      thumbs.get(name) ??
      retryThumbs.get(`${name} (footballer)`) ??
      retryThumbs2.get(`${name} (soccer)`) ??
      null
    if (!thumb) {
      misses++
      console.log(`  · ${name} — no wiki image`)
      continue
    }
    try {
      const img = await fetchWithRetry(thumb)
      if (img) {
        await writeFile(path.join(PLAYERS_DIR, `${id}.jpg`), Buffer.from(await img.arrayBuffer()))
        manifest.push(id)
        hits++
        console.log(`  ✓ ${name} → ${id}.jpg`)
      } else {
        misses++
        console.warn(`  ✗ ${name} — thumb download failed`)
      }
    } catch (err) {
      misses++
      console.warn(`  ✗ ${name} — ${err.message}`)
    }
    await sleep(DELAY_MS)
  }

  manifest.sort()
  await writeFile(path.join(PLAYERS_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2))
  const attempted = hits + misses
  const rate = attempted ? Math.round((hits / attempted) * 100) : 100
  console.log(
    `Photos: ${hits} new + ${cached} already bundled = ${manifest.length}/${players.size} covered · ` +
      `new-lookup hit rate ${rate}% (${hits}/${attempted})`,
  )
}

/**
 * Best-effort: recompress any photo > 40 KB to 256px JPEG q82 via Pillow
 * (some wiki thumbs are heavy PNGs). Silently skipped when Python/Pillow
 * is unavailable — the budget check in report() will flag it instead.
 */
function compressPhotos() {
  const py = `
from PIL import Image
import glob, os
d = r'${PLAYERS_DIR.replace(/\\/g, '\\\\')}'
before = after = 0
for f in glob.glob(os.path.join(d, '*.jpg')):
    s = os.path.getsize(f); before += s
    if s <= 40_000: after += s; continue
    im = Image.open(f).convert('RGB')
    im.thumbnail((256, 256))
    im.save(f, 'JPEG', quality=82, optimize=True, progressive=True)
    after += os.path.getsize(f)
print(f'  compressed: {before/1048576:.2f} MB -> {after/1048576:.2f} MB')
`
  const res = spawnSync('python', ['-c', py], { encoding: 'utf8' })
  if (res.status === 0) process.stdout.write(res.stdout)
  else console.warn('  (photo compression skipped — Python/Pillow not available)')
}

// --------------------------------------------------------------- report ----

async function dirWeight(dir) {
  if (!existsSync(dir)) return { count: 0, bytes: 0 }
  let bytes = 0
  const files = (await readdir(dir)).filter((f) => !f.endsWith('.json'))
  for (const f of files) bytes += (await stat(path.join(dir, f))).size
  return { count: files.length, bytes }
}

const mb = (b) => (b / 1024 / 1024).toFixed(2)

async function report() {
  const flags = await dirWeight(FLAGS_DIR)
  const photos = await dirWeight(PLAYERS_DIR)
  console.log('--- asset weight -------------------------------------------')
  console.log(`  flags:   ${flags.count} files · ${mb(flags.bytes)} MB`)
  console.log(`  players: ${photos.count} files · ${mb(photos.bytes)} MB`)
  console.log(`  TOTAL:   ${mb(flags.bytes + photos.bytes)} MB (budget ~8 MB)`)
}

// ----------------------------------------------------------------- main ----

const args = process.argv.slice(2)
const doFlags = args.length === 0 || args.includes('--flags')
const doPhotos = args.length === 0 || args.includes('--photos')

if (doFlags) await fetchFlags()
if (doPhotos) {
  await fetchPhotos()
  compressPhotos()
}
await report()
