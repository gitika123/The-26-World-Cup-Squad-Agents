/**
 * Landing — monochrome "Mindloop-style" marketing page shell for `#/`.
 * Pure black + white, Inter body, Instrument Serif accents. Composes the
 * nav/hero/CTA/footer with the section components (sponsors, mission,
 * solution, nations) built alongside.
 */
import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'

import LandingFooter from './LandingFooter'
import LandingHero from './LandingHero'
import LandingNav from './LandingNav'
import MissionSection from './MissionSection'
import NationsSection from './NationsSection'
import SponsorsSection from './SponsorsSection'

export default function Landing() {
  return (
    <div className="landing-mono font-lsans min-h-screen">
      <LandingNav />
      <LandingHero />
      <MissionSection />
      <NationsSection />
      <SponsorsSection />
      <LandingFooter />
    </div>
  )
}
