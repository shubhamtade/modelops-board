import AnimatedNumber from './fx/AnimatedNumber'

/**
 * `value` is the static text. Pass `num` (+ optional `fmt(n) => string`) to count up instead.
 */
export default function KpiCard({ label, value, num, fmt, sub, accent, icon: Icon }) {
  return (
    <div className="card card-hover group relative overflow-hidden p-4">
      <span className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full bg-indigo-500/10 blur-xl transition-opacity group-hover:opacity-100" />
      <div className="relative flex items-center justify-between text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
        {Icon && <Icon size={14} className="opacity-60 transition-transform duration-200 group-hover:scale-110 group-hover:opacity-90" />}
      </div>
      <div className={`relative mt-1.5 text-2xl font-semibold tabular-nums ${accent || 'text-slate-900 dark:text-white'}`}>
        {num !== undefined ? <AnimatedNumber value={num} format={fmt} /> : value}
      </div>
      {sub && <div className="relative mt-0.5 text-xs text-slate-500 dark:text-slate-400">{sub}</div>}
    </div>
  )
}
