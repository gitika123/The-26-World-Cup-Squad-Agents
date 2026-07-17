/**
 * <Flag> — REAL SVG flag rendered from /public/flags (downloaded from
 * flagcdn.com by scripts/fetch_assets.mjs). Replaces emoji flags, which do
 * not render on Windows Chrome.
 *
 *   <Flag nation="USA" size={20} rounded shadow />
 *   <Flag nation="England" size="hero" rounded shadow />
 *
 * Unknown nations (or a missing SVG) gracefully fall back to a neutral
 * federation crest — never a broken-image icon.
 */
import { useState } from 'react'
import { flagSrc } from '../lib/flags'

export type FlagSize = 'sm' | 'md' | 'lg' | 'hero' | number

/** Preset widths (px). Height is width * 3/4 — flagcdn's 4:3 ratio. */
const SIZE_PX: Record<Exclude<FlagSize, number>, number> = {
  sm: 16,
  md: 20,
  lg: 28,
  hero: 56,
}

function widthOf(size: FlagSize): number {
  return typeof size === 'number' ? size : SIZE_PX[size]
}

/** Neutral crest fallback for unknown nations / missing files. */
function CrestFallback({ width, height, rounded, title }: {
  width: number
  height: number
  rounded: boolean
  title: string
}) {
  return (
    <span
      role="img"
      aria-label={title}
      title={title}
      className={[
        'inline-flex shrink-0 items-center justify-center border border-pitch-500/60',
        'bg-gradient-to-b from-pitch-700 to-pitch-900',
        rounded ? 'rounded-[3px]' : '',
      ].join(' ')}
      style={{ width, height }}
    >
      {/* tiny laurel-star crest, gold on pitch green */}
      <svg viewBox="0 0 24 24" style={{ width: height * 0.72, height: height * 0.72 }} aria-hidden>
        <path
          d="M12 3l1.9 3.85 4.25.62-3.08 3 .73 4.23L12 12.7l-3.8 2 .73-4.23-3.08-3 4.25-.62L12 3z"
          fill="#C9A227"
          opacity="0.9"
        />
        <path
          d="M5 17.5c2 1.6 4.4 2.5 7 2.5s5-.9 7-2.5"
          stroke="#C9A227"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
          opacity="0.65"
        />
      </svg>
    </span>
  )
}

export default function Flag({
  nation,
  size = 'md',
  rounded = false,
  shadow = false,
  className = '',
}: {
  /** Nation name or FIFA code — "USA", "England", "GER", "Côte d'Ivoire"… */
  nation: string
  /** Preset ('sm' 16px / 'md' 20px / 'lg' 28px / 'hero' 56px) or width in px. */
  size?: FlagSize
  /** Soft-rounded corners. */
  rounded?: boolean
  /** Subtle drop shadow so light flags read on the dark pitch theme. */
  shadow?: boolean
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const width = widthOf(size)
  const height = Math.round(width * 0.75)
  const src = flagSrc(nation)

  if (!src || failed) {
    return <CrestFallback width={width} height={height} rounded={rounded} title={nation} />
  }

  return (
    <img
      src={src}
      alt={`${nation} flag`}
      title={nation}
      width={width}
      height={height}
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className={[
        'inline-block shrink-0 select-none object-cover',
        'border border-pitch-950/40 ring-1 ring-ink/10',
        rounded ? 'rounded-[3px]' : '',
        shadow ? 'shadow-[0_2px_8px_rgba(0,0,0,0.55)]' : '',
        className,
      ].join(' ')}
      style={{ width, height, aspectRatio: '4 / 3' }}
    />
  )
}
