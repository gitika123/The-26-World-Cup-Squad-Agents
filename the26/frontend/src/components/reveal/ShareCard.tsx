/**
 * ShareCard — "DOWNLOAD SQUAD GRAPHIC". Renders the announced squad onto an
 * offscreen 1080x1350 canvas (poster ratio 4:5) in the Federation War Room
 * theme — masthead, vertical pitch with the starting XI (photos with a gold
 * ring, initials fallback), bench 15, sponsor credit line — then triggers a
 * PNG download. Fully client-side and defensive: any photo that fails to
 * load (offline / CORS) falls back to a themed initials disc.
 */
import { useState } from 'react'
import type { Lineup } from './formation'
import { surname } from './formation'
import type { Player } from '../../types'
import { initials } from '../../lib/photos'

const W = 1080
const H = 1350

const GOLD = '#C9A227'
const GOLD_SOFT = '#E7C65A'
const INK = '#EDF5F0'
const MUTED = '#8FA89C'
const LINE = '#2A5C45'

// ---- photo loading (bundled jpg → cached wiki thumb → null) -------------------

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = window.setTimeout(() => resolve(null), 4500)
    img.onload = () => {
      window.clearTimeout(timer)
      resolve(img)
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = src
  })
}

async function loadPlayerImage(p: Player): Promise<HTMLImageElement | null> {
  const bundled = await loadImage(`/players/${p.player_id}.jpg`)
  if (bundled) return bundled
  try {
    const cached = localStorage.getItem(`the26:photo:${p.name}`)
    if (cached && cached !== 'none') return await loadImage(cached)
  } catch {
    /* private mode */
  }
  return null
}

// ---- drawing helpers ------------------------------------------------------------

function drawCircularPhoto(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  p: Player,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()
  if (img) {
    // cover-fit, biased to the top of the frame (headshots)
    const scale = Math.max((r * 2) / img.width, (r * 2) / img.height)
    const dw = img.width * scale
    const dh = img.height * scale
    try {
      ctx.drawImage(img, cx - dw / 2, cy - r, dw, dh)
    } catch {
      img = null
    }
  }
  if (!img) {
    const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r)
    grad.addColorStop(0, '#1E3A2F')
    grad.addColorStop(1, '#10201A')
    ctx.fillStyle = grad
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2)
    ctx.fillStyle = INK
    ctx.font = `${Math.round(r * 0.72)}px "Archivo Black", "Space Grotesk", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initials(p.name), cx, cy + r * 0.05)
  }
  ctx.restore()
  // gold ring
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.strokeStyle = GOLD
  ctx.lineWidth = 4
  ctx.stroke()
}

function drawPitch(ctx: CanvasRenderingContext2D, px: number, py: number, pw: number, ph: number): void {
  // grass gradient + mowing bands
  const grass = ctx.createLinearGradient(0, py, 0, py + ph)
  grass.addColorStop(0, '#11251D')
  grass.addColorStop(1, '#0A1612')
  ctx.fillStyle = grass
  ctx.fillRect(px, py, pw, ph)
  ctx.fillStyle = 'rgba(237,245,240,0.018)'
  for (let i = 0; i < 7; i++) {
    if (i % 2 === 0) ctx.fillRect(px, py + (ph / 7) * i, pw, ph / 7)
  }
  ctx.strokeStyle = LINE
  ctx.lineWidth = 3
  // touchline
  ctx.strokeRect(px + 8, py + 8, pw - 16, ph - 16)
  // halfway + centre circle
  ctx.beginPath()
  ctx.moveTo(px + 8, py + ph / 2)
  ctx.lineTo(px + pw - 8, py + ph / 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(px + pw / 2, py + ph / 2, pw * 0.13, 0, Math.PI * 2)
  ctx.stroke()
  // boxes
  const boxW = pw * 0.58
  const boxH = ph * 0.15
  ctx.strokeRect(px + (pw - boxW) / 2, py + 8, boxW, boxH)
  ctx.strokeRect(px + (pw - boxW) / 2, py + ph - 8 - boxH, boxW, boxH)
}

// ---- the render -------------------------------------------------------------------

async function renderShareCard(
  lineup: Lineup,
  nationName: string,
  opponent: string | null,
): Promise<Blob | null> {
  try {
    await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready
  } catch {
    /* fonts API unavailable — system fallback still reads fine */
  }

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  // background
  const bg = ctx.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#0D1D17')
  bg.addColorStop(1, '#0A1612')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  // faint radial gold glow behind the masthead
  const glow = ctx.createRadialGradient(W / 2, 90, 10, W / 2, 90, 620)
  glow.addColorStop(0, 'rgba(201,162,39,0.10)')
  glow.addColorStop(1, 'rgba(201,162,39,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, 400)

  // masthead
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = GOLD
  ctx.font = 'bold 26px "Space Grotesk", sans-serif'
  ctx.fillText('O F F I C I A L   S Q U A D   A N N O U N C E M E N T', W / 2, 74)
  const title = ctx.createLinearGradient(0, 96, 0, 176)
  title.addColorStop(0, GOLD_SOFT)
  title.addColorStop(1, GOLD)
  ctx.fillStyle = title
  ctx.font = '84px "Archivo Black", "Space Grotesk", sans-serif'
  ctx.fillText(`THE 26 — ${nationName.toUpperCase()}`, W / 2, 172, W - 90)
  ctx.fillStyle = MUTED
  ctx.font = 'bold 28px "Space Grotesk", sans-serif'
  ctx.fillText(
    opponent ? `VS ${opponent.toUpperCase()} · ROAD TO 2026` : 'ROAD TO 2026',
    W / 2,
    222,
  )
  // gold rule
  const rule = ctx.createLinearGradient(140, 0, W - 140, 0)
  rule.addColorStop(0, 'rgba(201,162,39,0)')
  rule.addColorStop(0.5, 'rgba(201,162,39,0.8)')
  rule.addColorStop(1, 'rgba(201,162,39,0)')
  ctx.fillStyle = rule
  ctx.fillRect(140, 244, W - 280, 2)

  // pitch — 68:105 vertical
  const pw = 520
  const ph = Math.round((pw * 105) / 68) // ≈ 803
  const px = (W - pw) / 2
  const py = 286
  drawPitch(ctx, px, py, pw, ph)

  // formation badge
  ctx.fillStyle = GOLD
  ctx.font = 'bold 30px "JetBrains Mono", monospace'
  ctx.textAlign = 'right'
  ctx.fillText(lineup.formation, px + pw, py - 14)
  ctx.textAlign = 'left'
  ctx.fillStyle = MUTED
  ctx.font = 'bold 24px "Space Grotesk", sans-serif'
  ctx.fillText('STARTING XI', px, py - 14)

  // starters — load photos in parallel, then draw
  const photos = await Promise.all(lineup.starters.map((s) => loadPlayerImage(s.player)))
  lineup.starters.forEach((s, i) => {
    const cx = px + (s.x / 100) * pw
    const cy = py + (s.y / 100) * ph
    drawCircularPhoto(ctx, photos[i], s.player, cx, cy, 44)
    // surname plate
    ctx.textAlign = 'center'
    const label = surname(s.player.name).toUpperCase()
    ctx.font = 'bold 22px "Space Grotesk", sans-serif'
    const tw = Math.min(ctx.measureText(label).width + 20, 170)
    ctx.fillStyle = 'rgba(10,22,18,0.92)'
    ctx.fillRect(cx - tw / 2, cy + 52, tw, 32)
    ctx.strokeStyle = 'rgba(201,162,39,0.55)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(cx - tw / 2, cy + 52, tw, 32)
    ctx.fillStyle = INK
    ctx.fillText(label, cx, cy + 75, 160)
  })

  // bench rail — 15 names in 3 columns
  const benchTop = py + ph + 46
  ctx.textAlign = 'left'
  ctx.fillStyle = GOLD
  ctx.font = 'bold 24px "Space Grotesk", sans-serif'
  ctx.fillText('THE BENCH', 90, benchTop)
  ctx.fillStyle = 'rgba(201,162,39,0.35)'
  ctx.fillRect(240, benchTop - 8, W - 330, 1.5)
  const cols = 3
  const colW = (W - 180) / cols
  lineup.bench.slice(0, 15).forEach((b, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const bx = 90 + col * colW
    const by = benchTop + 40 + row * 34
    ctx.fillStyle = MUTED
    ctx.font = '20px "JetBrains Mono", monospace'
    ctx.fillText(b.group.padEnd(3, ' '), bx, by)
    ctx.fillStyle = INK
    ctx.font = 'bold 21px "Space Grotesk", sans-serif'
    ctx.fillText(surname(b.player.name).toUpperCase(), bx + 52, by, colW - 70)
  })

  // credit line
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(201,162,39,0.35)'
  ctx.fillRect(140, H - 64, W - 280, 1.5)
  ctx.fillStyle = MUTED
  ctx.font = '19px "JetBrains Mono", monospace'
  ctx.fillText('Selected by THE 26 — Lyzr · Qdrant · Enkrypt AI · Deepgram', W / 2, H - 30)

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'))
}

// ---- the button --------------------------------------------------------------------

export default function ShareCard({
  lineup,
  nationName,
  opponent,
}: {
  lineup: Lineup
  nationName: string
  opponent: string | null
}) {
  const [busy, setBusy] = useState(false)

  const download = async () => {
    if (busy) return
    setBusy(true)
    try {
      const blob = await renderShareCard(lineup, nationName, opponent)
      if (blob) {
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = `the26-${nationName.toLowerCase().replace(/\s+/g, '-')}-squad.png`
        document.body.appendChild(a)
        a.click()
        a.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 4000)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={() => void download()}
      disabled={busy}
      className="no-print kicker rounded border border-gold/60 px-3 py-1.5 text-[10px] text-gold transition-all duration-200 hover:bg-gold hover:text-pitch-950 active:scale-[0.97] disabled:opacity-50"
      title="Render a 1080x1350 squad-announcement PNG"
    >
      {busy ? '… rendering' : '⬇ Download squad graphic'}
    </button>
  )
}
