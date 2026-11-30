import { motion } from 'framer-motion'
import AnimatedNumber from './AnimatedNumber'
import { STATUS } from '../../lib/status'

const SEGMENTS = ['healthy', 'degraded', 'down', 'maintenance', 'unknown']

/** Fleet health donut: segmented animated stroke, % healthy in the centre. */
export default function HealthRing({ counts = {}, size = 160, stroke = 14, label = 'healthy', textClass = '' }) {
  const total = counts.total ?? SEGMENTS.reduce((a, k) => a + (counts[k] || 0), 0)
  const r = (size - stroke) / 2
  const C = 2 * Math.PI * r
  const gap = total > 1 ? 3 : 0
  let acc = 0
  const arcs = SEGMENTS.map((k) => {
    const n = counts[k] || 0
    if (!n || !total) return null
    const len = Math.max(0, (n / total) * C - gap)
    const arc = { k, len, off: -acc }
    acc += (n / total) * C
    return arc
  }).filter(Boolean)
  const pct = total ? ((counts.healthy || 0) / total) * 100 : null
  const tone = pct == null ? '#94a3b8' : pct >= 99.9 ? STATUS.healthy.color : (counts.down || 0) > 0 ? STATUS.down.color : (counts.degraded || 0) > 0 ? STATUS.degraded.color : STATUS.healthy.color

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={pct == null ? 'No models' : `${Math.round(pct)} percent of models ${label}`}>
      <div className="absolute inset-3 rounded-full opacity-30 blur-2xl transition-colors duration-700" style={{ background: tone }} />
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="relative -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-slate-200 dark:stroke-slate-800" />
        {arcs.map((a, i) => (
          <motion.circle
            key={a.k}
            cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
            stroke={STATUS[a.k].color}
            initial={{ strokeDasharray: `0 ${C}`, strokeDashoffset: a.off }}
            animate={{ strokeDasharray: `${a.len} ${C - a.len}`, strokeDashoffset: a.off }}
            transition={{ duration: 0.9, delay: 0.1 + i * 0.12, ease: 'easeOut' }}
          />
        ))}
      </svg>
      <div className={`absolute inset-0 flex flex-col items-center justify-center ${textClass}`}>
        <div className="font-semibold leading-none text-slate-900 dark:text-white" style={{ fontSize: size * 0.22 }}>
          <AnimatedNumber value={pct} decimals={0} format={(n) => `${Math.round(n)}%`} />
        </div>
        <div className="mt-1 text-slate-500 dark:text-slate-400" style={{ fontSize: Math.max(10, size * 0.075) }}>{pct == null ? 'no models' : label}</div>
      </div>
    </div>
  )
}
