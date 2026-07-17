/**
 * THE 26 — Federation War Room.
 * Tiny hash router: #/            → Nation Picker (committee flow)
 *                   #/committee/X → Committee Room for nation X
 *                   #/scout       → SCOUT (type-anything player search)
 *                   #/explorer    → EXPLORER (World Cup pool browser)
 * `?replay=1` (search or hash query) forces bundled replay mode.
 */
import { useEffect, useState } from 'react'
import AgentRoster from './components/AgentRoster'
import BackgroundVideo from './components/BackgroundVideo'
import CommitteeRoom from './components/CommitteeRoom'
import DemoDirector from './components/DemoDirector'
import ExplorerScreen from './components/ExplorerScreen'
import ModeNav, { type Mode } from './components/ModeNav'
import Landing from './components/landing/Landing'
import ScoutScreen from './components/ScoutScreen'
import SponsorPulse from './components/SponsorPulse'

interface Route {
  screen: 'picker' | 'committee' | 'scout' | 'explorer'
  nation: string
  forceReplay: boolean
}

function parseRoute(): Route {
  const hash = window.location.hash.replace(/^#/, '') || '/'
  const [path, hashQuery] = hash.split('?')
  const replay =
    new URLSearchParams(window.location.search).get('replay') === '1' ||
    new URLSearchParams(hashQuery ?? '').get('replay') === '1'
  if (/^\/scout\/?$/.test(path)) return { screen: 'scout', nation: '', forceReplay: replay }
  if (/^\/explorer\/?$/.test(path)) return { screen: 'explorer', nation: '', forceReplay: replay }
  // nation codes from the backend may be short ("USA") or full names ("England")
  const m = path.match(/^\/committee\/([^/?]+)/)
  if (m) return { screen: 'committee', nation: decodeURIComponent(m[1]), forceReplay: replay }
  return { screen: 'picker', nation: '', forceReplay: replay }
}

export function navigate(to: string) {
  window.location.hash = to
}

const MODE_FOR_SCREEN: Record<Route['screen'], Mode> = {
  picker: 'committee',
  committee: 'committee',
  scout: 'scout',
  explorer: 'explorer',
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseRoute)

  useEffect(() => {
    const onHash = () => setRoute(parseRoute())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const isLanding = route.screen === 'picker'

  return (
    <div className={isLanding ? 'flex min-h-screen flex-col' : 'pitch-bg flex min-h-screen flex-col'}>
      {/* landing brings its own nav + inline videos; war-room chrome elsewhere */}
      {!isLanding && <BackgroundVideo variant="ambient" />}
      {/* SHOWTIME layer (demo-director agent) — portal into #demo-slot / #sponsor-slot */}
      <DemoDirector />
      <AgentRoster />
      <SponsorPulse />

      {!isLanding && <ModeNav active={MODE_FOR_SCREEN[route.screen]} />}

      {isLanding && <Landing />}
      {route.screen === 'committee' && (
        <CommitteeRoom
          key={route.nation + String(route.forceReplay)}
          nation={route.nation}
          forceReplay={route.forceReplay}
          onBack={() => navigate('/')}
        />
      )}
      {route.screen === 'scout' && <ScoutScreen />}
      {route.screen === 'explorer' && <ExplorerScreen />}

      {/* mount point for the SponsorPulse agent — do not remove */}
      <div id="sponsor-slot" />
    </div>
  )
}
