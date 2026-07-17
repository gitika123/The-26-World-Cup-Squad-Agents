/**
 * <PlayerPhoto> — circular player headshot for the Federation War Room.
 *
 *   <PlayerPhoto name="Jude Bellingham" playerId="eng-0031" club="Real Madrid" size="lg" goldRing />
 *
 * Resolution: bundled /players/{id}.jpg → live Wikipedia thumb (cached) →
 * themed initials avatar (colored ring, display-font initials on pitch
 * green). Shows a shimmer while loading; NEVER a broken-image icon.
 */
import { useState } from 'react'
import { initials, ringColor, usePlayerPhoto } from '../lib/photos'

export type PlayerPhotoSize = 'sm' | 'md' | 'lg' | 'hero' | number

const SIZE_PX: Record<Exclude<PlayerPhotoSize, number>, number> = {
  sm: 24,
  md: 36,
  lg: 56,
  hero: 96,
}

function pxOf(size: PlayerPhotoSize): number {
  return typeof size === 'number' ? size : SIZE_PX[size]
}

/** Themed initials fallback — colored ring, initials on pitch green. */
function InitialsAvatar({ name, px, goldRing }: { name: string; px: number; goldRing: boolean }) {
  const color = goldRing ? '#C9A227' : ringColor(name)
  return (
    <span
      role="img"
      aria-label={name}
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full bg-gradient-to-b from-pitch-700 to-pitch-900 font-display uppercase text-ink"
      style={{
        width: px,
        height: px,
        fontSize: Math.max(9, Math.round(px * 0.34)),
        letterSpacing: '0.02em',
        boxShadow: `0 0 0 2px ${color}66, 0 0 ${Math.round(px * 0.2)}px ${color}33, 0 2px 8px rgba(0,0,0,0.5)`,
      }}
    >
      {initials(name)}
    </span>
  )
}

export default function PlayerPhoto({
  name,
  playerId,
  club,
  size = 'md',
  goldRing = false,
  className = '',
}: {
  /** Full player name — drives Wikipedia lookup + initials fallback. */
  name: string
  /** Pool id (e.g. "usa-0042") — checks the bundled /players jpg first. */
  playerId: string
  /** Optional club for the tooltip. */
  club?: string
  /** Preset ('sm' 24 / 'md' 36 / 'lg' 56 / 'hero' 96) or px number. */
  size?: PlayerPhotoSize
  /** Gold committee ring (picked / highlighted players). */
  goldRing?: boolean
  className?: string
}) {
  const { url, status } = usePlayerPhoto(name, playerId)
  const [broken, setBroken] = useState(false)
  const px = pxOf(size)
  const title = club ? `${name} · ${club}` : name

  // loading shimmer — same footprint, so layout never jumps
  if (status === 'loading') {
    return (
      <span
        className={['skeleton inline-block shrink-0 rounded-full', className].join(' ')}
        style={{ width: px, height: px }}
        aria-hidden
      />
    )
  }

  if (status === 'none' || !url || broken) {
    return (
      <span className={className} title={title}>
        <InitialsAvatar name={name} px={px} goldRing={goldRing} />
      </span>
    )
  }

  const ring = goldRing ? '#C9A227' : 'rgba(237,245,240,0.18)'
  return (
    <img
      src={url}
      alt={name}
      title={title}
      width={px}
      height={px}
      loading="lazy"
      draggable={false}
      onError={() => setBroken(true)}
      className={['inline-block shrink-0 select-none rounded-full object-cover object-top', className].join(' ')}
      style={{
        width: px,
        height: px,
        boxShadow: goldRing
          ? `0 0 0 2px ${ring}, 0 0 ${Math.round(px * 0.25)}px rgba(201,162,39,0.35), 0 2px 10px rgba(0,0,0,0.55)`
          : `0 0 0 1.5px ${ring}, 0 2px 8px rgba(0,0,0,0.5)`,
        backgroundColor: '#10201A', // pitch-900 behind transparent PNGs
      }}
    />
  )
}
