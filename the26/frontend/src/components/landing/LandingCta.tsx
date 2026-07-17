/**
 * LandingCta — closing call-to-action band. Video wash behind a centered
 * logo + headline, with white "convene" button and glass "scout" button.
 */
import { motion } from 'framer-motion'
import { navigate } from '../../App'
import { fadeUp } from './motion'

function scrollToNations() {
  document.getElementById('nations')?.scrollIntoView({ behavior: 'smooth' })
}

export default function LandingCta() {
  return (
    <section className="relative overflow-hidden border-t border-white/10 py-32 md:py-44">
      {/* video wash */}
      <video
        src="/bg/drill.mp4"
        autoPlay
        loop
        muted
        playsInline
        aria-hidden
        className="absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0 bg-black/45" aria-hidden />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        {/* concentric logo */}
        <motion.span
          {...fadeUp(0)}
          className="grid h-10 w-10 place-items-center rounded-full border-2 border-white/60"
        >
          <span className="h-5 w-5 rounded-full border border-white/60" />
        </motion.span>

        <motion.h2 {...fadeUp(0.1)} className="mt-6 text-4xl font-medium tracking-[-1px] md:text-6xl">
          Start Your <span className="font-lserif italic font-normal">Selection</span>
        </motion.h2>

        <motion.p {...fadeUp(0.2)} className="mt-4 text-lg text-white/65">
          The committee is in session. Bring your nation.
        </motion.p>

        <motion.div {...fadeUp(0.3)} className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.98 }}
            onClick={scrollToNations}
            className="rounded-lg bg-white px-8 py-3.5 font-semibold text-black"
          >
            Convene the committee
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => navigate('/scout')}
            className="liquid-glass rounded-lg px-8 py-3.5 font-semibold text-white"
          >
            Scout a player
          </motion.button>
        </motion.div>
      </div>
    </section>
  )
}
