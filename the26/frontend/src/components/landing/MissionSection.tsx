/**
 * MissionSection — square mission visual with a slow scale-in, followed by a
 * scroll-driven word-by-word reveal of the manifesto. Respects reduced motion.
 */
import { motion } from 'framer-motion'
import { fadeUp } from './motion'

const STEPS = [
  ['01', 'Debate', 'Independent agents challenge every name.'],
  ['02', 'Verify', 'Evidence and guardrails test each claim.'],
  ['03', 'Select', 'One defensible squad of 26 emerges.'],
]

export default function MissionSection() {
  return (
    <section id="how" className="border-t border-pitch-700/70 bg-pitch-900 px-6 py-24 md:py-32">
      <div className="mx-auto max-w-6xl">
        <motion.div {...fadeUp(0)} className="flex items-end justify-between gap-8">
          <div>
            <p className="text-xs uppercase tracking-[3px] text-gold">HOW IT WORKS</p>
            <h2 className="mt-4 text-4xl font-medium text-ink md:text-6xl">
              Debate. Verify. <span className="font-lserif italic font-normal text-gold-soft">Select.</span>
            </h2>
          </div>
          <span className="display-title hidden text-8xl leading-none text-pitch-700 md:block">26</span>
        </motion.div>
        <div className="mt-12 grid gap-px overflow-hidden border border-pitch-700 bg-pitch-700 md:grid-cols-3">
          {STEPS.map(([number, title, copy], index) => (
            <motion.div key={number} {...fadeUp(0.08 + index * 0.08)} className="bg-pitch-950 p-7 md:p-9">
              <span className="font-mono text-xs text-gold">{number}</span>
              <h3 className="display-title mt-8 text-2xl text-ink">{title}</h3>
              <p className="mt-3 text-sm text-ink-muted">{copy}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
