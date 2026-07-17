/**
 * SolutionSection — "The War Room": cinematic drill footage plus the four
 * pillars of a defensible squad verdict. Monochrome feature grid.
 */
import { motion } from 'framer-motion'
import { fadeUp } from './motion'

const FEATURES = [
  {
    title: 'Five scouts',
    desc: 'Gaffer, Tactician, Analyst, Physio, Advocate — each argues its own corner.',
  },
  {
    title: 'Cited claims',
    desc: 'Every assertion carries a source chip. Unverified means flagged, not hidden.',
  },
  {
    title: 'Dissent log',
    desc: "Disagreements aren't smoothed over — they're stamped into the record.",
  },
  {
    title: 'What-if replays',
    desc: 'Swap a name, rerun the room, watch the verdict shift in real time.',
  },
]

export default function SolutionSection() {
  return (
    <section className="border-t border-pitch-700/70 bg-pitch-950 px-6 py-32 md:py-44">
      <div className="max-w-6xl mx-auto">
        <motion.p {...fadeUp(0)} className="text-xs uppercase tracking-[3px] text-gold">
          THE WAR ROOM
        </motion.p>
        <motion.h2 {...fadeUp(0.1)} className="text-4xl md:text-6xl font-medium tracking-[-1px] mt-4">
          The committee for <span className="font-lserif italic font-normal">defensible</span>{' '}
          squads
        </motion.h2>
        <motion.video
          {...fadeUp(0.2)}
          src="/bg/drill.mp4"
          autoPlay
          loop
          muted
          playsInline
          className="w-full rounded-2xl aspect-[3/1] object-cover mt-14"
        />
        <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-8 mt-14">
          {FEATURES.map((f, i) => (
            <motion.div key={f.title} {...fadeUp(0.1 + i * 0.1)}>
              <h3 className="font-semibold text-base">{f.title}</h3>
              <p className="text-ink-muted text-sm mt-2">{f.desc}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
