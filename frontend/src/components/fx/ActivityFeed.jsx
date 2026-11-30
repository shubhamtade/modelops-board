import { AnimatePresence, motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { Radio, Rocket, Siren, CheckCircle2, Activity } from 'lucide-react'
import { useActivity } from '../../lib/activity'
import { statusMeta } from '../../lib/status'
import { relTime, timeTitle } from '../../lib/format'
import useNow from '../../hooks/useNow'

function iconFor(it) {
  if (it.kind === 'status_change') { const m = statusMeta(it.status); return { Icon: m.icon, color: m.color } }
  if (it.kind === 'incident_opened') return { Icon: Siren, color: '#ef4444' }
  if (it.kind === 'incident_resolved') return { Icon: CheckCircle2, color: '#10b981' }
  if (it.kind === 'deployment') return { Icon: Rocket, color: '#38bdf8' }
  return { Icon: Activity, color: '#818cf8' }
}

/** Live activity feed: newest first, animated insertion, relative timestamps. */
export default function ActivityFeed({ className = '', maxHeight = 520, compact = false }) {
  const items = useActivity()
  useNow(10000) // keep relative times fresh

  return (
    <section className={`card flex flex-col ${className}`} aria-label="Live activity">
      <header className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3 dark:border-white/10">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100"><Radio size={15} className="text-indigo-500" />Live activity</h2>
        <span className="text-[11px] text-slate-400">{items.length} recent</span>
      </header>
      <div className="overflow-y-auto" style={{ maxHeight }}>
        {items.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-10 text-center">
            <span className="relative mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-indigo-500/10 text-indigo-500">
              <span className="absolute inset-0 animate-ringpulse rounded-full border border-indigo-500/40" />
              <Radio size={18} />
            </span>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">Listening for events</p>
            <p className="mt-0.5 text-xs text-slate-500">Status changes, incidents and deployments appear here in real time.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200/60 dark:divide-white/5">
            <AnimatePresence initial={false}>
              {items.map((it) => {
                const { Icon, color } = iconFor(it)
                const body = (
                  <div className="flex items-start gap-3 px-4 py-2.5">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `${color}1f`, color }}><Icon size={15} /></span>
                    <div className="min-w-0 flex-1">
                      <div className={`truncate font-medium text-slate-800 dark:text-slate-100 ${compact ? 'text-xs' : 'text-[13px]'}`}>{it.title}</div>
                      {it.detail && <div className="truncate text-xs text-slate-500 dark:text-slate-400" title={it.detail}>{it.detail}</div>}
                    </div>
                    <span className="shrink-0 pt-0.5 text-[11px] text-slate-400" title={timeTitle(it.ts)}>{relTime(it.ts)}</span>
                  </div>
                )
                return (
                  <motion.li
                    key={it.id}
                    layout="position"
                    initial={{ opacity: 0, x: 24, height: 0 }}
                    animate={{ opacity: 1, x: 0, height: 'auto', transition: { duration: 0.3, ease: 'easeOut' } }}
                    exit={{ opacity: 0, height: 0, transition: { duration: 0.18 } }}
                    className="overflow-hidden"
                  >
                    {it.slug ? <Link to={`/models/${it.slug}`} className="block transition-colors hover:bg-slate-100/60 dark:hover:bg-white/5">{body}</Link> : body}
                  </motion.li>
                )
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </section>
  )
}
