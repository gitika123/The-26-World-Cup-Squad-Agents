/**
 * SponsorsSection — the featured stack (Lyzr, Qdrant, Enkrypt AI) as the
 * brain / memory / shield of the committee. Monochrome, centered, staggered.
 */
import { motion } from 'framer-motion'
import { fadeUp } from './motion'

const STACK = [
  {
    img: '/landing/icon-lyzr.png',
    name: 'Lyzr — The Brain',
    desc: 'Multi-agent orchestration. Five scouts with five agendas, arguing in structured rounds.',
  },
  {
    img: '/landing/icon-qdrant.png',
    name: 'Qdrant — The Memory',
    desc: 'Vector search over match events and scouting reports. Every claim pulls its receipts.',
  },
  {
    img: '/landing/icon-enkrypt.png',
    name: 'Enkrypt AI — The Shield',
    desc: 'Guardrails on every verdict. Injected nonsense gets caught before it reaches the sheet.',
  },
]

export default function SponsorsSection() {
  return (
    <section id="stack" className="border-t border-pitch-700/70 bg-pitch-900 px-6 py-16 text-center md:py-20">
      <motion.p {...fadeUp(0)} className="text-xs uppercase tracking-[3px] text-gold">
        POWERED BY
      </motion.p>
      <div className="mx-auto mt-9 grid max-w-4xl gap-8 sm:grid-cols-3">
        {STACK.map((s, i) => (
          <motion.div key={s.name} {...fadeUp(0.05 + i * 0.08)} className="flex flex-col items-center">
            <img src={s.img} alt={s.name} className="h-20 w-20 object-contain" />
            <h3 className="mt-4 text-sm font-semibold text-ink">{s.name}</h3>
          </motion.div>
        ))}
      </div>
    </section>
  )
}
