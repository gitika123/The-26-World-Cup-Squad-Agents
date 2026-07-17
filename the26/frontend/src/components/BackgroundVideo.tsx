/**
 * Cinematic full-screen background video — fast dribbling loop behind the
 * entire War Room UI. Hides itself on error (missing file) or when the user
 * prefers reduced motion, falling back to the gradient .pitch-bg layers.
 * `variant` tunes intensity: 'hero' (landing — video is the star) vs
 * 'ambient' (inner data screens — dimmed + blurred so tables stay readable).
 */
import { useEffect, useRef, useState } from 'react'

const PLAYBACK_RATE = 1.6

const TREATMENT = {
  hero: {
    filter: 'none',
    overlay:
      'radial-gradient(120% 90% at 50% 45%, transparent 40%, rgba(10, 22, 18, 0.7) 100%), rgba(10, 22, 18, 0.12)',
  },
  ambient: {
    filter: 'blur(3px) saturate(0.85)',
    overlay:
      'radial-gradient(120% 90% at 50% 45%, transparent 25%, rgba(10, 22, 18, 0.9) 100%), rgba(10, 22, 18, 0.65)',
  },
} as const

export default function BackgroundVideo({ variant = 'hero' }: { variant?: 'hero' | 'ambient' }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const [reducedMotion] = useState(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const applyRate = () => {
    if (videoRef.current) videoRef.current.playbackRate = PLAYBACK_RATE
  }

  useEffect(() => {
    applyRate()
  }, [])

  if (reducedMotion || failed) return null

  const { filter, overlay } = TREATMENT[variant]

  return (
    <>
      <video
        ref={videoRef}
        className="fixed inset-0 h-full w-full object-cover"
        style={{ zIndex: -3, filter, transition: 'filter 500ms ease' }}
        src="/bg/drill.mp4"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        aria-hidden
        onLoadedMetadata={applyRate}
        onError={() => setFailed(true)}
      />
      {/* vignette — dark edges + tint (light on landing, heavy on data screens) */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{ zIndex: -3, background: overlay, transition: 'background 500ms ease' }}
        aria-hidden
      />
    </>
  )
}
