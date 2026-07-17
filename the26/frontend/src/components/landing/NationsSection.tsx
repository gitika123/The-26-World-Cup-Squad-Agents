/**
 * NationsSection — federation picker grid. Curated nations convene the
 * committee; the rest are marked as coming soon. Monochrome cards.
 */
import { motion } from 'framer-motion'
import { navigate } from '../../App'
import { useNations } from '../../hooks/useNations'
import Flag from '../Flag'
import { fadeUp } from './motion'

export default function NationsSection() {
  const { nations, loading } = useNations()

  return (
    <section id="nations" className="border-t border-pitch-700/70 bg-pitch-950 px-6 py-24 md:py-32">
      <div className="max-w-6xl mx-auto text-center">
        <motion.p {...fadeUp(0)} className="text-xs uppercase tracking-[3px] text-gold">
          PICK A NATION
        </motion.p>
        <motion.h2 {...fadeUp(0.1)} className="mt-4 text-4xl font-medium text-ink md:text-6xl">
          Build the <span className="font-lserif italic font-normal text-gold-soft">26</span>
        </motion.h2>
        <motion.button
          {...fadeUp(0.18)}
          type="button"
          onClick={() => navigate('/committee/Argentina?guided=1')}
          className="group mt-10 w-full rounded-xl border border-gold/60 bg-gold/[0.07] px-6 py-5 text-left shadow-glow-gold transition hover:-translate-y-1 hover:bg-gold/[0.12]"
        >
          <span className="text-[10px] font-semibold uppercase tracking-[3px] text-gold">
            Guided demo · 90 seconds
          </span>
          <span className="mt-2 flex items-center justify-between gap-4">
            <span className="text-xl font-medium md:text-3xl">See the committee in motion.</span>
            <span className="text-xs uppercase tracking-widest text-gold">Enter committee →</span>
          </span>
          <span className="mt-2 block text-sm text-white/55">
            Opponent brief preselected — no setup, the director drives everything.
          </span>
        </motion.button>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 mt-8">
          {loading
            ? Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 animate-pulse rounded-xl border border-pitch-700 bg-pitch-900"
                />
              ))
            : nations.map((nation, i) => {
                const demoMatch = nation.code === 'Argentina' || nation.code === 'Spain'
                return (
                <motion.button
                  key={nation.code}
                  {...fadeUp(i * 0.03)}
                  disabled={!nation.curated}
                  title={
                    nation.curated
                      ? `Convene the ${nation.name} committee`
                      : `${nation.name} — pool coming soon`
                  }
                  onClick={() => nation.curated && navigate('/committee/' + nation.code)}
                  className={
                    'rounded-xl border px-4 pb-5 pt-6 flex flex-col items-center gap-3 transition ' +
                    (nation.curated
                      ? demoMatch
                        ? 'border-gold/70 bg-gold/[0.08] shadow-glow-gold hover:-translate-y-1 cursor-pointer'
                        : 'border-white/25 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/50 hover:-translate-y-1 cursor-pointer'
                      : 'border-white/10 opacity-40 cursor-not-allowed')
                  }
                >
                  <span
                    className={
                      'flex h-[45px] items-center justify-center' +
                      (nation.curated ? '' : ' grayscale opacity-80')
                    }
                  >
                    <Flag nation={nation.code} size={60} rounded shadow />
                  </span>
                  <span className="font-semibold text-sm uppercase tracking-widest">
                    {nation.name}
                  </span>
                  <span className="text-[10px] uppercase tracking-widest text-white/50">
                    {demoMatch ? 'Demo match' : nation.curated ? 'Convene →' : 'Pool coming soon'}
                  </span>
                </motion.button>
                )
              })}
        </div>
      </div>
    </section>
  )
}
