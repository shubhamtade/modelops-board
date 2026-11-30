import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import StatusDot from './StatusDot'
import VersionChip from './VersionChip'
import Sparkline from './Sparkline'
import { EnvBadge } from './Badges'
import { statusMeta } from '../lib/status'
import { fmtMs, fmtPct, fmtRps } from '../lib/format'

function Stat({ label, value, warn }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`text-sm font-semibold tabular-nums ${warn ? 'text-red-500' : 'text-slate-800 dark:text-slate-100'}`}>{value}</div>
    </div>
  )
}

/** `index` drives the staggered entrance; `flash` briefly highlights the card after a live status change. */
export default function ModelCard({ model, index = 0, flash = false }) {
  const s = model.stats || {}
  const m = statusMeta(model.status)
  const bad = model.status === 'down' || model.status === 'degraded'
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut', delay: Math.min(index * 0.05, 0.4) }}
      whileHover={{ y: -4 }}
      className="relative"
    >
      <Link
        to={`/models/${model.slug}`}
        className="card group relative block overflow-hidden p-4 transition-shadow duration-200 hover:shadow-xl"
        style={{
          borderTopColor: m.color,
          borderTopWidth: 2,
          boxShadow: bad ? `0 0 0 1px ${m.color}40, 0 8px 28px -12px ${m.color}80` : `0 0 0 1px ${m.color}18, 0 6px 22px -14px ${m.color}66`,
        }}
      >
        <span className="pointer-events-none absolute inset-x-0 top-0 h-16 opacity-60" style={{ background: `linear-gradient(180deg, ${m.color}1a, transparent)` }} />
        {flash && <span className="pointer-events-none absolute inset-0 animate-flash rounded-xl" style={{ '--flash': `${m.color}99`, '--flash-bg': `${m.color}26` }} />}
        <div className="relative flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-slate-900 transition-colors group-hover:text-indigo-500 dark:text-white">{model.name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5"><VersionChip version={model.live_version} live /><EnvBadge env={model.environment} /></div>
          </div>
          <StatusDot status={model.status} />
        </div>
        {model.status_reason && model.status !== 'healthy' && <div className="relative mt-2 truncate text-xs text-slate-500" title={model.status_reason}>{model.status_reason}</div>}
        <div className="relative mt-3"><Sparkline data={model.sparkline || []} color={m.color} /></div>
        <div className="relative mt-2 grid grid-cols-4 gap-2 border-t border-slate-200/70 pt-3 dark:border-white/10">
          <Stat label="p95" value={fmtMs(s.p95_ms)} warn={s.p95_ms != null && model.latency_target_ms && s.p95_ms > model.latency_target_ms} />
          <Stat label="RPS" value={fmtRps(s.rps).replace(' rps', '')} />
          <Stat label="Errors" value={fmtPct(s.error_rate)} warn={s.error_rate > 5} />
          <Stat label="Uptime 24h" value={fmtPct(s.uptime_24h, 1)} />
        </div>
      </Link>
    </motion.div>
  )
}
