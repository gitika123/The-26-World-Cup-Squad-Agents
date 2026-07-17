/**
 * Nations list — GET /api/nations (§6) with an offline fallback so the
 * Nation Picker renders beautifully with zero backend.
 */
import { useEffect, useState } from 'react'
import type { Nation } from '../types'

export const FALLBACK_NATIONS: Nation[] = [
  { code: 'USA', name: 'United States', flag: '🇺🇸', curated: true },
  { code: 'ENG', name: 'England', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', curated: true },
  { code: 'MEX', name: 'Mexico', flag: '🇲🇽', curated: false },
  { code: 'CAN', name: 'Canada', flag: '🇨🇦', curated: false },
  { code: 'FRA', name: 'France', flag: '🇫🇷', curated: false },
  { code: 'BRA', name: 'Brazil', flag: '🇧🇷', curated: false },
  { code: 'ARG', name: 'Argentina', flag: '🇦🇷', curated: false },
  { code: 'GER', name: 'Germany', flag: '🇩🇪', curated: false },
  { code: 'ESP', name: 'Spain', flag: '🇪🇸', curated: false },
  { code: 'POR', name: 'Portugal', flag: '🇵🇹', curated: false },
  { code: 'JPN', name: 'Japan', flag: '🇯🇵', curated: false },
  { code: 'MAR', name: 'Morocco', flag: '🇲🇦', curated: false },
]

export function useNations(): { nations: Nation[]; loading: boolean } {
  const [nations, setNations] = useState<Nation[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 2500)
    fetch('/api/nations', { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Nation[]) => {
        if (alive && Array.isArray(data) && data.length > 0) setNations(data)
        else if (alive) setNations(FALLBACK_NATIONS)
      })
      .catch(() => {
        if (alive) setNations(FALLBACK_NATIONS)
      })
      .finally(() => {
        clearTimeout(timer)
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
      ctrl.abort()
    }
  }, [])

  return { nations, loading }
}
