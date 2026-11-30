import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import { createRule, deleteRule, listChannels, listRules, updateRule } from '../api/alerts'
import { listModels } from '../api/models'
import { useAuth } from '../context/AuthContext'
import { useToast } from './Toasts'
import { SeverityBadge } from './Badges'
import ConfirmDialog from './ConfirmDialog'
import { PageSpinner } from './Spinner'
import { errMsg } from '../lib/format'

const METRICS = ['p50', 'p95', 'p99', 'error_rate', 'rps', 'down']
const OPS = ['>', '<', '>=', '<=']
const METRIC_UNIT = { p50: 'ms', p95: 'ms', p99: 'ms', error_rate: '%', rps: 'rps', down: '' }

function RuleBuilder({ models, channels, fixedSlug, onCreated, onCancel }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', model_slug: fixedSlug || '', metric: 'p95', operator: '>', threshold: 500, duration_s: 300, severity: 'warning', channel_ids: [] })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await createRule({ ...f, model_slug: f.model_slug || null, threshold: Number(f.threshold), duration_s: Number(f.duration_s), enabled: true })
      toast.success('Alert rule created')
      onCreated()
    } catch (ex) { toast.error(errMsg(ex)) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2"><label className="label">Name</label><input className="input" required value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="High p95 latency" /></div>
      <div className="sm:col-span-2">
        <label className="label">Model</label>
        <select className="input" value={f.model_slug} disabled={!!fixedSlug} onChange={(e) => set('model_slug', e.target.value)}>
          <option value="">All models</option>
          {models.map((m) => <option key={m.slug} value={m.slug}>{m.name}</option>)}
        </select>
      </div>
      <div><label className="label">Metric</label><select className="input" value={f.metric} onChange={(e) => set('metric', e.target.value)}>{METRICS.map((m) => <option key={m}>{m}</option>)}</select></div>
      <div><label className="label">Operator</label><select className="input" value={f.operator} onChange={(e) => set('operator', e.target.value)}>{OPS.map((m) => <option key={m}>{m}</option>)}</select></div>
      <div><label className="label">Threshold {METRIC_UNIT[f.metric] && `(${METRIC_UNIT[f.metric]})`}</label><input className="input" type="number" step="any" required value={f.threshold} onChange={(e) => set('threshold', e.target.value)} /></div>
      <div><label className="label">For (seconds)</label><input className="input" type="number" min="0" required value={f.duration_s} onChange={(e) => set('duration_s', e.target.value)} /></div>
      <div><label className="label">Severity</label><select className="input" value={f.severity} onChange={(e) => set('severity', e.target.value)}><option>info</option><option>warning</option><option>critical</option></select></div>
      <div className="sm:col-span-2 lg:col-span-3">
        <label className="label">Notify channels</label>
        <div className="flex flex-wrap gap-2">
          {channels.length === 0 && <span className="text-xs text-slate-400">No channels configured yet (see Channels below).</span>}
          {channels.map((c) => {
            const on = f.channel_ids.includes(c.id)
            return (
              <button type="button" key={c.id} onClick={() => set('channel_ids', on ? f.channel_ids.filter((x) => x !== c.id) : [...f.channel_ids, c.id])}
                className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-indigo-500 bg-indigo-500/15 text-indigo-500' : 'border-slate-300 text-slate-500 dark:border-slate-700'}`}>
                {c.name} <span className="opacity-60">({c.type})</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex items-end justify-end gap-2 sm:col-span-2 lg:col-span-1">
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={busy}>Create rule</button>
      </div>
    </form>
  )
}

export default function RulesPanel({ modelSlug }) {
  const { canEdit } = useAuth()
  const toast = useToast()
  const rules = usePolling(() => listRules(modelSlug), 30000, [modelSlug])
  const meta = usePolling(() => Promise.all([listModels(), listChannels()]), 0, [], { live: false })
  const [adding, setAdding] = useState(false)
  const [delRule, setDelRule] = useState(null)

  if (rules.loading && !rules.data) return <PageSpinner />
  const [models, channels] = meta.data || [[], []]
  const chName = (id) => channels.find((c) => c.id === id)?.name || id

  const toggle = async (r) => {
    try { await updateRule(r.id, { enabled: !r.enabled }); rules.reload() } catch (ex) { toast.error(errMsg(ex)) }
  }
  const remove = async () => {
    try { await deleteRule(delRule.id); toast.success('Rule deleted'); rules.reload() } catch (ex) { toast.error(errMsg(ex)) }
    setDelRule(null)
  }

  return (
    <div>
      {canEdit && (
        <div className="mb-3 flex justify-end">{!adding && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={14} />New rule</button>}</div>
      )}
      {adding && <RuleBuilder models={models} channels={channels} fixedSlug={modelSlug} onCancel={() => setAdding(false)} onCreated={() => { setAdding(false); rules.reload() }} />}
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="th">Enabled</th><th className="th">Name</th>{!modelSlug && <th className="th">Model</th>}<th className="th">Condition</th><th className="th">Severity</th><th className="th">Channels</th><th className="th" /></tr></thead>
          <tbody>
            {(rules.data || []).map((r) => (
              <tr key={r.id} className="tr">
                <td className="td">
                  <button disabled={!canEdit} onClick={() => toggle(r)} className={`relative h-5 w-9 rounded-full transition ${r.enabled ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700'} disabled:opacity-60`} title={r.enabled ? 'Enabled' : 'Disabled'}>
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${r.enabled ? 'left-[18px]' : 'left-0.5'}`} />
                  </button>
                </td>
                <td className="td font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                {!modelSlug && <td className="td text-slate-500">{r.model_slug || <em>all models</em>}</td>}
                <td className="td font-mono text-xs">{r.metric} {r.operator} {r.threshold}{METRIC_UNIT[r.metric] ? ` ${METRIC_UNIT[r.metric]}` : ''} for {r.duration_s}s</td>
                <td className="td"><SeverityBadge severity={r.severity} /></td>
                <td className="td text-xs text-slate-500">{(r.channel_ids || []).map(chName).join(', ') || '—'}</td>
                <td className="td text-right">{canEdit && <button className="btn btn-ghost btn-sm text-red-500" onClick={() => setDelRule(r)}><Trash2 size={14} /></button>}</td>
              </tr>
            ))}
            {rules.data?.length === 0 && <tr><td className="td text-center text-slate-500" colSpan={7}>No alert rules.</td></tr>}
          </tbody>
        </table>
      </div>
      <ConfirmDialog open={!!delRule} danger title="Delete alert rule" message={`Delete "${delRule?.name}"? This cannot be undone.`} confirmLabel="Delete" onConfirm={remove} onCancel={() => setDelRule(null)} />
    </div>
  )
}
