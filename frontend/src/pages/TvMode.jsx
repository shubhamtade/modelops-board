import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, Maximize2, Minimize2, X, Siren } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import useNow from '../hooks/useNow'
import useStatusSocket from '../hooks/useStatusSocket'
import { getOverview } from '../api/overview'
import AuroraBackground from '../components/fx/AuroraBackground'
import HealthRing from '../components/fx/HealthRing'
import AnimatedNumber from '../components/fx/AnimatedNumber'
import StatusDot from '../components/StatusDot'
import Sparkline from '../components/Sparkline'
import { STATUS, STATUS_ORDER, statusMeta } from '../lib/status'
import { fmtMs, fmtPct, fmtRps } from '../lib/format'

const CYCLE_MS = 8000

function TvCard({ model, highlighted, dimmed }) {
  const m = statusMeta(model.status)
  const s = model.stats || {}
  const bad = model.status === 'down' || model.status === 'degraded'
  return (
    <motion.div
      layout="position"
      animate={{ scale: highlighted ? 1.03 : 1, opacity: dimmed ? 0.6 : 1 }}
      transition={{ duration: 0.4, ease: 'easeOut' }}
      className="card relative overflow-hidden p-5"
      style={{
        borderTopColor: m.color,
        borderTopWidth: 3,
        boxShadow: highlighted ? `0 0 0 2px ${m.color}66, 0 18px 50px -12px ${m.color}99` : bad ? `0 0 0 1px ${m.color}40, 0 8px 28px -12px ${m.color}80` : undefined,
      }}
    >
      <span className="pointer-events-none absolute inset-x-0 top-0 h-20 opacity-60" style={{ background: `linear-gradient(180deg, ${m.color}22, transparent)` }} />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="truncate text-2xl font-semibold text-slate-900 dark:text-white">{model.name}</div>
          <div className="mt-1 text-sm text-slate-500">{model.live_version || '—'} · {model.environment}</div>
        </div>
        <div className="scale-125 origin-top-right"><StatusDot status={model.status} size="lg" /></div>
      </div>
      <div className="relative mt-3"><Sparkline data={model.sparkline || []} color={m.color} height={64} /></div>
      <div className="relative mt-3 grid grid-cols-4 gap-3 border-t border-slate-200/70 pt-3 dark:border-white/10">
        {[['p95', fmtMs(s.p95_ms), s.p95_ms != null && model.latency_target_ms && s.p95_ms > model.latency_target_ms], ['RPS', fmtRps(s.rps).replace(' rps', ''), false], ['Errors', fmtPct(s.error_rate), s.error_rate > 5], ['Uptime', fmtPct(s.uptime_24h, 1), false]].map(([l, v, warn]) => (
          <div key={l}>
            <div className="text-[11px] uppercase tracking-wide text-slate-400">{l}</div>
            <div className={`text-xl font-semibold tabular-nums ${warn ? 'text-red-500' : 'text-slate-800 dark:text-slate-100'}`}>{v}</div>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

export default function TvMode() {
  const nav = useNavigate()
  useStatusSocket() // live events trigger usePolling refetches
  const { data } = usePolling(getOverview, 10000)
  const now = useNow(1000)
  const [idx, setIdx] = useState(0)
  const [fs, setFs] = useState(!!document.fullscreenElement)

  const models = useMemo(() => data?.models || [], [data])
  const counts = data?.counts || {}

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') nav('/') }
    const onFs = () => setFs(!!document.fullscreenElement)
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFs)
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs) }
  }, [nav])

  useEffect(() => {
    if (models.length < 2) return undefined
    const id = setInterval(() => setIdx((i) => (i + 1) % models.length), CYCLE_MS)
    return () => clearInterval(id)
  }, [models.length])

  const exit = () => { try { if (document.fullscreenElement) document.exitFullscreen() } catch { /* noop */ } nav('/') }
  const toggleFs = () => {
    try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen() } catch { /* noop */ }
  }
  const d = new Date(now)
  const hi = models.length ? idx % models.length : -1
  const cols = models.length <= 1 ? 'grid-cols-1' : models.length <= 4 ? 'lg:grid-cols-2' : 'lg:grid-cols-2 2xl:grid-cols-3'

  return (
    <div className="relative flex min-h-screen flex-col p-5 sm:p-8">
      <AuroraBackground />
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-600/30"><Activity size={24} /></span>
          <div>
            <div className="text-2xl font-semibold text-slate-900 dark:text-white">ModelOps <span className="gradient-text">Board</span></div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-500">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" /></span>Live · auto-refresh
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="font-mono text-4xl font-semibold tabular-nums text-slate-900 dark:text-white">{d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
            <div className="text-sm text-slate-500">{d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          </div>
          <button onClick={toggleFs} className="btn btn-ghost" title="Toggle fullscreen">{fs ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
          <button onClick={exit} className="btn" title="Back to dashboard (Esc)"><X size={15} />Exit <span className="kbd">Esc</span></button>
        </div>
      </header>

      <section className="card mb-6 flex flex-wrap items-center gap-8 p-6">
        <HealthRing counts={counts} size={190} stroke={16} />
        <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {STATUS_ORDER.map((k) => {
            const m = STATUS[k]
            const Icon = m.icon
            return (
              <div key={k} className="flex items-center gap-3">
                <span className={`rounded-xl border p-2.5 ${m.bg} ${m.text}`}><Icon size={24} /></span>
                <div>
                  <div className="text-4xl font-semibold leading-none text-slate-900 dark:text-white"><AnimatedNumber value={counts[k] ?? 0} /></div>
                  <div className="mt-1 text-sm text-slate-500">{m.label}</div>
                </div>
              </div>
            )
          })}
        </div>
        {data?.open_incidents > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-red-500">
            <Siren size={26} />
            <div><div className="text-3xl font-semibold leading-none"><AnimatedNumber value={data.open_incidents} /></div><div className="text-sm">open incident{data.open_incidents > 1 ? 's' : ''}</div></div>
          </div>
        )}
      </section>

      <div className={`grid flex-1 content-start gap-5 ${cols}`}>
        <AnimatePresence initial>
          {models.map((m, i) => <TvCard key={m.slug} model={m} highlighted={i === hi} dimmed={hi >= 0 && i !== hi && models.length > 1} />)}
        </AnimatePresence>
      </div>
      {!data && <div className="py-20 text-center text-slate-500">Loading fleet…</div>}
      {models.length > 1 && (
        <div className="mt-5 flex items-center justify-center gap-1.5" aria-hidden="true">
          {models.map((m, i) => <span key={m.slug} className={`h-1.5 rounded-full transition-all duration-300 ${i === hi ? 'w-6 bg-indigo-500' : 'w-1.5 bg-slate-400/40'}`} />)}
        </div>
      )}
    </div>
  )
}
