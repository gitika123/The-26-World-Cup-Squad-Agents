/**
 * LandingHero — full-viewport cinematic hero for the monochrome landing.
 * Dribbling-drill video background, serif-accented headline, glass CTA pill.
 */
import { motion } from 'framer-motion'
import { runGuidedDemo } from './GuidedDemoPrompt'
import { fadeUp } from './motion'

function scrollToNations() {
  document.getElementById('nations')?.scrollIntoView({ behavior: 'smooth' })
}

export default function LandingHero() {
  return (
    <section id="home" className="relative flex min-h-screen items-center justify-center overflow-hidden">
      {/* cinematic background */}
      <video
        src="/bg/drill.mp4"
        autoPlay
        loop
        muted
        playsInline
        aria-hidden
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0 bg-pitch-950/65" aria-hidden />
      <div className="absolute inset-0 bg-gradient-to-b from-pitch-950/35 via-transparent to-pitch-950" aria-hidden />
      <div className="absolute inset-x-[8%] bottom-[12%] top-[18%] border border-pitch-500/40" aria-hidden />
      <div className="absolute left-1/2 top-[18%] h-[70%] w-px bg-pitch-500/30" aria-hidden />

      <div className="relative z-10 w-full px-6 pt-24 text-center md:pt-28">
        {/* scout avatars */}
        <motion.p {...fadeUp(0)} className="kicker text-[10px] text-gold">
          THE FEDERATION WAR ROOM
        </motion.p>

        {/* headline */}
        <motion.h1
          {...fadeUp(0.08)}
          className="display-title gold-foil mt-3 text-[21vw] leading-[0.78] tracking-[-0.075em] sm:text-[18vw] lg:text-[15rem]"
        >
          THE 26
        </motion.h1>

        {/* subtitle */}
        <motion.p {...fadeUp(0.16)} className="mx-auto mt-8 max-w-xl text-base text-ink md:text-lg">
          Evidence in. Noise out. A squad your federation can defend.
        </motion.p>

        {/* CTA pill */}
        <motion.div {...fadeUp(0.24)} className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.98 }}
            onClick={scrollToNations}
            className="border border-ink bg-ink px-7 py-3.5 font-heading text-xs font-bold uppercase tracking-broad text-pitch-950 transition hover:bg-white"
          >
            PICK A NATION
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.98 }}
            onClick={runGuidedDemo}
            className="border border-gold bg-gold px-7 py-3.5 font-heading text-xs font-bold uppercase tracking-broad text-pitch-950 shadow-glow-gold transition hover:bg-gold-soft"
          >
            ▶ GUIDED DEMO
          </motion.button>
        </motion.div>
      </div>
    </section>
  )
}
