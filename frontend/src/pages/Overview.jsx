import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Search, Siren, Boxes, Plus, Terminal, Copy, Check, Clock } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import useNow from '../hooks/useNow'
import { getOverview } from '../api/overview'
import { listIncidents } from '../api/alerts'
import { onRefresh } from '../lib/events'
import { seedActivity } from '../lib/activity'
import ModelCard from '../components/ModelCard'
import EmptyState from '../components/EmptyState'
import HealthRing from '../components/fx/HealthRing'
import AnimatedNumber from '../components/fx/AnimatedNumber'
import ActivityFeed from '../components/fx/ActivityFeed'
import { OverviewSkeleton } from '../components/fx/Skeleton'
import { STATUS, STATUS_ORDER } from '../lib/status'
import { errMsg } from '../lib/format'

function LiveBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-500">
      <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-70" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" /></span>
      Live
    </span>
  )
}

function CopyCmd({ text }) {
  const [done, setDone] = useState(false)
  const copy = async () => {
    try { await navigator.clipboard.writeText(text) } catch { /* clipboard unavailable */ }
    setDone(true)
    setTimeout(() => setDone(false), 1500)
  }
  return (
    <button onClick={copy} title="Copy command" className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 font-mono text-xs text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700">
      <Terminal size={13} />{text}{done ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} className="opacity-60" />}
    </button>
  )
}

export default function Overview() {
  const nav = useNavigate()
  const { data, error, loading } = usePolling(getOverview, 15000)
  const [env, setEnv] = useState('')
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [flash, setFlash] = useState({})
  const [updatedAt, setUpdatedAt] = useState(null)
  const now = useNow(1000)
  const timers = useRef([])

  useEffect(() => { if (data) setUpdatedAt(Date.now()) }, [data])

  // seed the activity feed with currently open incidents
  useEffect(() => {
    let alive = true
    listIncidents({ status: 'open' }).then((l) => { if (alive && Array.isArray(l)) seedActivity(l) }).catch(() => {})
    return () => { alive = false }
  }, [])

  // briefly flash cards whose status changed over the WebSocket
  useEffect(() => {
    const off = onRefresh((evt) => {
      if (evt?.type !== 'status_change' || !evt.data?.slug) return
      const slug = evt.data.slug
      setFlash((f) => ({ ...f, [slug]: Date.now() }))
      const t = setTimeout(() => setFlash((f) => { const n = { ...f }; delete n[slug]; return n }), 1800)
      timers.current.push(t)
    })
    return () => { off(); timers.current.forEach(clearTimeout) }
  }, [])

  const models = data?.models || []
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return models.filter((m) =>
      (!env || m.environment === env) && (!status || m.status === status) &&
      (!t || `${m.name} ${m.slug} ${m.owner || ''} ${m.team || ''} ${(m.tags || []).join(' ')}`.toLowerCase().includes(t)))
  }, [models, env, status, q])

  if (loading && !data) return <OverviewSkeleton />
  const counts = data?.counts || {}
  const ago = updatedAt ? Math.max(0, Math.floor((now - updatedAt) / 1000)) : null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3"><h1 className="page-title">Overview</h1><LiveBadge /></div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-slate-500 dark:text-slate-400">
            <span>{counts.total ?? 0} models monitored</span><span className="opacity-40">·</span>
            <span className="inline-flex items-center gap-1"><Clock size={12} />{ago == null ? 'loading…' : ago < 2 ? 'updated just now' : `updated ${ago}s ago`}</span>
            <span className="opacity-40">·</span><span>refreshes every 15 s</span>
          </p>
        </div>
        <Link to="/models/new" className="btn btn-primary"><Plus size={15} />Register model</Link>
      </div>

      {error && !data && <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500">Failed to load overview: {errMsg(error)}</div>}

      <AnimatePresence initial={false}>
        {data?.open_incidents > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <Link to="/incidents" className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-500 transition hover:bg-red-500/15">
              <span className="relative flex h-6 w-6 items-center justify-center"><span className="absolute inset-0 animate-ringpulse rounded-full border border-red-500/60" /><Siren size={18} /></span>
              <span className="font-medium"><AnimatedNumber value={data.open_incidents} /> open incident{data.open_incidents > 1 ? 's' : ''}</span>
              <span className="ml-auto text-xs underline">View incidents</span>
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      <section className="card relative overflow-hidden p-5">
        <div className="pointer-events-none absolute -left-10 -top-16 h-48 w-48 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-6 lg:flex-nowrap">
          <div className="mx-auto sm:mx-0"><HealthRing counts={counts} size={156} /></div>
          <div className="min-w-0 flex-1">
            <div className="mb-3 text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">Fleet health</div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {STATUS_ORDER.map((k, i) => {
                const m = STATUS[k]
                const Icon = m.icon
                const active = status === k
                return (
                  <motion.button
                    key={k}
                    initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * i, duration: 0.3, ease: 'easeOut' }}
                    whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}
                    onClick={() => setStatus(active ? '' : k)}
                    aria-pressed={active}
                    className={`flex items-center gap-3 rounded-xl border bg-white/50 p-3 text-left transition-colors dark:bg-slate-950/30 ${active ? 'border-indigo-500 ring-2 ring-indigo-500/40' : 'border-slate-200/80 hover:border-slate-400 dark:border-white/10 dark:hover:border-white/25'}`}
                  >
                    <span className={`rounded-lg border p-2 ${m.bg} ${m.text}`}><Icon size={18} /></span>
                    <span>
                      <span className="block text-2xl font-semibold leading-none text-slate-900 dark:text-white"><AnimatedNumber value={counts[k] ?? 0} /></span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">{m.label}</span>
                    </span>
                  </motion.button>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input data-search className="input pl-8 pr-8" placeholder="Search models…" value={q} onChange={(e) => setQ(e.target.value)} />
          {!q && <span className="kbd absolute right-2.5 top-1/2 -translate-y-1/2">/</span>}
        </div>
        <select className="input w-auto" value={env} onChange={(e) => setEnv(e.target.value)}>
          <option value="">All environments</option>
          <option value="prod">prod</option><option value="staging">staging</option><option value="dev">dev</option>
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {STATUS_ORDER.map((k) => <option key={k} value={k}>{STATUS[k].label}</option>)}
        </select>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div>
          {models.length === 0 ? (
            <EmptyState icon={Boxes} title="No models registered yet" action={<button className="btn btn-primary" onClick={() => nav('/models/new')}><Plus size={15} />Register model</button>}>
              Register a model or start the demo models to see live data.
              <div><CopyCmd text="python demo/run_all.py" /></div>
            </EmptyState>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">No models match your filters.</div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3">
              {filtered.map((m, i) => <ModelCard key={m.slug} model={m} index={i} flash={!!flash[m.slug]} />)}
            </div>
          )}
        </div>
        <ActivityFeed className="xl:sticky xl:top-0" maxHeight={560} />
      </div>
    </div>
  )
}
