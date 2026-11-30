import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Brain, Crown, Star, Trash2, X, Plus } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import * as ai from '../api/ai'
import { useToast } from '../components/Toasts'
import AgentAvatar from '../components/AgentAvatar'
import { PageSpinner } from '../components/Spinner'
import TiltCard from '../components/fx/TiltCard'
import AnimatedNumber from '../components/fx/AnimatedNumber'
import { AgentsSkeleton } from '../components/fx/Skeleton'
import { errMsg, relTime, timeTitle } from '../lib/format'

const KIND = {
  fact: 'bg-sky-500/15 text-sky-500',
  insight: 'bg-amber-500/15 text-amber-500',
  preference: 'bg-emerald-500/15 text-emerald-500',
  decision: 'bg-violet-500/15 text-violet-400',
}

function Stars({ n = 1 }) {
  return <span className="inline-flex" title={`importance ${n}/5`}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} size={12} className={i <= n ? 'fill-amber-400 text-amber-400' : 'text-slate-300 dark:text-slate-700'} />)}</span>
}

function AgentCard({ a, onClick, active, lead }) {
  return (
    <TiltCard className="h-full">
      <button onClick={onClick} className={`card relative h-full w-full overflow-hidden p-4 text-left transition-shadow hover:border-indigo-500/50 hover:shadow-xl hover:shadow-indigo-500/10 ${active ? 'ring-2 ring-indigo-500' : ''} ${lead ? 'border-indigo-500/40 bg-gradient-to-br from-indigo-500/10 to-transparent' : ''}`}>
        <div className="relative flex items-start gap-3">
          <AgentAvatar agentKey={a.key} name={a.name} size={lead ? 48 : 38} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">{a.name}{lead && <Crown size={14} className="text-amber-400" />}</div>
            <div className="text-xs font-medium text-indigo-500">{a.role}</div>
            <p className="mt-1.5 line-clamp-3 text-xs text-slate-500 dark:text-slate-400">{a.specialty || a.description}</p>
            <div className="mt-2 inline-flex items-center gap-1 text-xs text-violet-500"><Brain size={12} /><AnimatedNumber value={a.memory_count ?? 0} /> memories</div>
          </div>
        </div>
      </button>
    </TiltCard>
  )
}

/** Animated connector lines from the lead down to each specialist (lg+ only). */
function OrgChart({ lead, rest, sel, setSel }) {
  const n = rest.length
  return (
    <div>
      {lead && (
        <div className="mx-auto max-w-md">
          <motion.div initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: 'easeOut' }}>
            <AgentCard a={lead} lead active={sel === lead.key} onClick={() => setSel(lead.key)} />
          </motion.div>
        </div>
      )}
      {lead && n > 0 && (
        <motion.div className="mx-auto hidden h-8 w-px origin-top bg-gradient-to-b from-indigo-500 to-indigo-500/40 lg:block" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.3, delay: 0.3, ease: 'easeOut' }} />
      )}
      {n > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:mt-0 lg:flex lg:gap-3">
          {rest.map((a, i) => (
            <div key={a.key} className="relative min-w-0 lg:flex-1 lg:pt-8">
              <span className="pointer-events-none absolute inset-x-0 top-0 hidden h-8 lg:block">
                <motion.span
                  className="absolute top-0 h-px bg-indigo-500/50"
                  style={{ left: i === 0 ? '50%' : '-0.375rem', right: i === n - 1 ? '50%' : '-0.375rem', originX: i === 0 ? 0 : i === n - 1 ? 1 : 0.5 }}
                  initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.35, delay: 0.55, ease: 'easeOut' }}
                />
                <motion.span
                  className="absolute left-1/2 top-0 h-8 w-px origin-top bg-gradient-to-b from-indigo-500/50 to-indigo-500"
                  initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.25, delay: 0.85 + i * 0.06, ease: 'easeOut' }}
                />
                <motion.span className="absolute left-1/2 top-8 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-indigo-500" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.05 + i * 0.06 }} />
              </span>
              <motion.div className="h-full" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.7 + i * 0.07, ease: 'easeOut' }}>
                <AgentCard a={a} active={sel === a.key} onClick={() => setSel(a.key)} />
              </motion.div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function MemoryPanel({ agent, onClose, onChanged }) {
  const toast = useToast()
  const { data, loading, reload } = usePolling(() => ai.listMemories(agent.key), 0, [agent.key], { live: false })
  const [content, setContent] = useState('')
  const [kind, setKind] = useState('fact')
  const [importance, setImportance] = useState(3)

  const add = async (e) => {
    e.preventDefault()
    if (!content.trim()) return
    try { await ai.addMemory(agent.key, { content: content.trim(), kind, importance: Number(importance) }); setContent(''); reload(); onChanged() } catch (ex) { toast.error(errMsg(ex)) }
  }
  const remove = async (id) => {
    try { await ai.deleteMemory(agent.key, id); reload(); onChanged() } catch (ex) { toast.error(errMsg(ex)) }
  }

  return (
    <motion.div className="card p-4" initial={{ opacity: 0, y: 28 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.3, ease: 'easeOut' }}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Brain size={16} className="text-violet-500" />{agent.name} · memories</h2>
        <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={16} /></button>
      </div>
      <form onSubmit={add} className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
        <input className="input" placeholder="Teach this agent something…" value={content} onChange={(e) => setContent(e.target.value)} />
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.keys(KIND).map((k) => <option key={k}>{k}</option>)}</select>
        <select className="input" value={importance} onChange={(e) => setImportance(e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}</select>
        <button className="btn btn-primary"><Plus size={14} />Add</button>
      </form>
      {loading && !data ? <PageSpinner /> : (
        <ul className="space-y-2">
          <AnimatePresence initial={false}>
          {(data || []).map((m) => (
            <motion.li key={m.id} layout="position" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.22 }} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-800 dark:text-slate-200">{m.content}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className={`badge ${KIND[m.kind] || KIND.fact}`}>{m.kind}</span><Stars n={m.importance} />
                  <span>{m.hits ?? 0} hits</span><span title={timeTitle(m.updated_at)}>updated {relTime(m.updated_at)}</span>
                </div>
              </div>
              <button className="btn btn-ghost btn-sm text-red-500" onClick={() => remove(m.id)} title="Delete memory"><Trash2 size={14} /></button>
            </motion.li>
          ))}
          </AnimatePresence>
          {data?.length === 0 && <li className="py-6 text-center text-sm text-slate-500">No memories yet. They accumulate as you chat.</li>}
        </ul>
      )}
    </motion.div>
  )
}

export default function AiTeam() {
  const { data, loading, reload } = usePolling(ai.listAgents, 0, [], { live: false })
  const [sel, setSel] = useState(null)
  if (loading && !data) return <AgentsSkeleton />
  const agents = data || []
  const lead = agents.find((a) => a.is_lead)
  const rest = agents.filter((a) => !a.is_lead)
  const selected = agents.find((a) => a.key === sel)

  return (
    <div className="space-y-6">
      <div><h1 className="page-title">AI Team</h1><p className="text-sm text-slate-500">A tech lead and five specialists, each with persistent memory. Select an agent to inspect or edit what it remembers.</p></div>
      <OrgChart lead={lead} rest={rest} sel={sel} setSel={setSel} />
      <AnimatePresence mode="wait">
      {selected && <MemoryPanel key={selected.key} agent={selected} onClose={() => setSel(null)} onChanged={reload} />}
      </AnimatePresence>
    </div>
  )
}
