import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Cpu, KeyRound, Users, Server, Info, Plus, Trash2, Zap, Download, Copy, Check } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toasts'
import * as ai from '../api/ai'
import * as admin from '../api/admin'
import Modal from '../components/Modal'
import ConfirmDialog from '../components/ConfirmDialog'
import Spinner, { PageSpinner } from '../components/Spinner'
import { dash, errMsg, relTime, timeTitle } from '../lib/format'

const TABS = [['ai', 'AI Model', Cpu], ['keys', 'API Keys', KeyRound], ['users', 'Users', Users], ['system', 'System', Server]]
const PROVIDERS = [['nvidia', 'NVIDIA NIM'], ['ollama', 'Ollama'], ['vllm', 'vLLM'], ['openai_compatible', 'OpenAI-compatible']]

function ReadOnly() {
  return <div className="mb-4 flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-500"><Info size={15} />Read-only: only admins can change these settings.</div>
}

function AiTab() {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const [cfg, setCfg] = useState(null)
  const [f, setF] = useState(null)
  const [models, setModels] = useState(null)
  const [busy, setBusy] = useState('')
  const [result, setResult] = useState(null)
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))

  const load = () => ai.getLlm().then((d) => { setCfg(d); setF({ provider: d.provider, base_url: d.base_url || '', model: d.model || '', api_key: '', temperature: d.temperature ?? 0.3, max_tokens: d.max_tokens ?? 2048 }) })
  useEffect(() => { load().catch((e) => toast.error(errMsg(e))) }, []) // eslint-disable-line

  if (!f) return <PageSpinner />
  const pickProvider = (p) => {
    const preset = cfg.presets?.[p] || {}
    setF((s) => ({ ...s, provider: p, base_url: preset.base_url ?? s.base_url, model: preset.model ?? s.model }))
    setModels(null)
  }
  const save = async (e) => {
    e.preventDefault()
    setBusy('save')
    try {
      const body = { provider: f.provider, base_url: f.base_url, model: f.model, temperature: Number(f.temperature), max_tokens: Number(f.max_tokens) }
      if (f.api_key) body.api_key = f.api_key
      const d = await ai.saveLlm(body)
      setCfg(d); setF((s) => ({ ...s, api_key: '' }))
      toast.success('AI settings saved')
    } catch (ex) { toast.error(errMsg(ex)) } finally { setBusy('') }
  }
  const clearKey = async () => {
    try { setCfg(await ai.saveLlm({ provider: f.provider, base_url: f.base_url, model: f.model, api_key: '__clear__' })); toast.success('API key removed') } catch (ex) { toast.error(errMsg(ex)) }
  }
  const test = async () => {
    setBusy('test'); setResult(null)
    try { setResult(await ai.testLlm()) } catch (ex) { setResult({ ok: false, error: errMsg(ex) }) } finally { setBusy('') }
  }
  const fetchModels = async () => {
    setBusy('models')
    try {
      const r = await ai.listLlmModels()
      if (r.error) toast.error(`Could not fetch models: ${r.error}`)
      setModels(r.models || [])
    } catch (ex) { toast.error(errMsg(ex)) } finally { setBusy('') }
  }

  return (
    <div className="max-w-2xl">
      {!isAdmin && <ReadOnly />}
      <form onSubmit={save} className="card space-y-4 p-5">
        <fieldset disabled={!isAdmin} className="space-y-4">
          <div>
            <label className="label">Provider</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PROVIDERS.map(([k, label]) => (
                <button type="button" key={k} onClick={() => pickProvider(k)} className={`rounded-lg border px-3 py-2 text-sm ${f.provider === k ? 'border-indigo-500 bg-indigo-500/10 text-indigo-500' : 'border-slate-300 text-slate-600 dark:border-slate-700 dark:text-slate-300'}`}>{label}</button>
              ))}
            </div>
          </div>
          <div><label className="label">Base URL</label><input className="input font-mono" value={f.base_url} onChange={(e) => set('base_url', e.target.value)} placeholder="https://integrate.api.nvidia.com/v1" /></div>
          <div>
            <label className="label">Model</label>
            <div className="flex gap-2">
              <input className="input font-mono" value={f.model} onChange={(e) => set('model', e.target.value)} />
              <button type="button" className="btn shrink-0" onClick={fetchModels} disabled={busy === 'models'}><Download size={14} />{busy === 'models' ? 'Fetching…' : 'Fetch models'}</button>
            </div>
            {models && (models.length ? (
              <select className="input mt-2" value={models.includes(f.model) ? f.model : ''} onChange={(e) => set('model', e.target.value)}>
                <option value="">Select from {models.length} models…</option>
                {models.map((m) => <option key={m}>{m}</option>)}
              </select>
            ) : <p className="mt-1 text-xs text-slate-500">No models returned.</p>)}
          </div>
          <div>
            <label className="label">API key {cfg.api_key_set && <span className="ml-1 font-mono text-emerald-500">current: {cfg.api_key_masked}</span>}</label>
            <div className="flex gap-2">
              <input className="input font-mono" type="password" autoComplete="new-password" value={f.api_key} onChange={(e) => set('api_key', e.target.value)} placeholder={cfg.api_key_set ? 'leave blank to keep current key' : 'paste API key'} />
              {cfg.api_key_set && isAdmin && <button type="button" className="btn shrink-0 text-red-500" onClick={clearKey}>Remove</button>}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label">Temperature: {Number(f.temperature).toFixed(2)}</label><input type="range" min="0" max="1.5" step="0.05" className="w-full accent-indigo-500" value={f.temperature} onChange={(e) => set('temperature', e.target.value)} /></div>
            <div><label className="label">Max tokens</label><input className="input" type="number" min="64" max="32768" value={f.max_tokens} onChange={(e) => set('max_tokens', e.target.value)} /></div>
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          {isAdmin && <button className="btn btn-primary" disabled={busy === 'save'}>Save</button>}
          {isAdmin && <button type="button" className="btn" onClick={test} disabled={busy === 'test'}><Zap size={14} />{busy === 'test' ? 'Testing…' : 'Test connection'}</button>}
          {busy === 'test' && <Spinner />}
        </div>
        {result && (
          <div className={`rounded-lg border p-3 text-sm ${result.ok ? 'border-emerald-500/30 bg-emerald-500/10' : 'border-red-500/30 bg-red-500/10'}`}>
            <div className={`font-medium ${result.ok ? 'text-emerald-500' : 'text-red-500'}`}>{result.ok ? 'Connection OK' : 'Connection failed'}{result.latency_ms != null && <span className="ml-2 text-xs font-normal text-slate-500">{Math.round(result.latency_ms)} ms</span>}</div>
            <div className="mt-1 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">{result.ok ? result.reply : result.error}</div>
          </div>
        )}
      </form>
    </div>
  )
}

function KeysTab() {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const { data, loading, reload } = usePolling(admin.listApiKeys, 0, [], { live: false })
  const [name, setName] = useState('')
  const [created, setCreated] = useState(null)
  const [revoke, setRevoke] = useState(null)
  const [copied, setCopied] = useState(false)
  if (!isAdmin) return <ReadOnly />
  if (loading && !data) return <PageSpinner />

  const create = async (e) => {
    e.preventDefault()
    try { setCreated(await admin.createApiKey(name.trim() || 'key')); setName(''); reload() } catch (ex) { toast.error(errMsg(ex)) }
  }
  const doRevoke = async () => {
    try { await admin.revokeApiKey(revoke.id); reload() } catch (ex) { toast.error(errMsg(ex)) }
    setRevoke(null)
  }
  const copy = async () => { try { await navigator.clipboard.writeText(created.key); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* noop */ } }

  return (
    <div className="space-y-4">
      <form onSubmit={create} className="flex max-w-lg gap-2"><input className="input" placeholder="Key name (e.g. ci-pipeline)" value={name} onChange={(e) => setName(e.target.value)} required /><button className="btn btn-primary shrink-0"><Plus size={14} />Create key</button></form>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="th">Name</th><th className="th">Prefix</th><th className="th">Created</th><th className="th">Last used</th><th className="th">Status</th><th className="th" /></tr></thead>
          <tbody>
            {(data || []).map((k) => (
              <tr key={k.id} className="tr">
                <td className="td font-medium">{k.name}</td>
                <td className="td font-mono text-xs">{k.prefix}…</td>
                <td className="td text-slate-500" title={timeTitle(k.created_at)}>{relTime(k.created_at)}</td>
                <td className="td text-slate-500" title={timeTitle(k.last_used_at)}>{k.last_used_at ? relTime(k.last_used_at) : 'never'}</td>
                <td className="td">{k.revoked ? <span className="badge bg-red-500/15 text-red-500">revoked</span> : <span className="badge bg-emerald-500/15 text-emerald-500">active</span>}</td>
                <td className="td text-right">{!k.revoked && <button className="btn btn-sm text-red-500" onClick={() => setRevoke(k)}><Trash2 size={12} />Revoke</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Modal open={!!created} title="API key created" onClose={() => setCreated(null)} footer={<button className="btn btn-primary" onClick={() => setCreated(null)}>Done</button>}>
        <p className="mb-2 text-sm text-amber-500">Copy this key now. It will not be shown again.</p>
        <div className="flex items-center gap-2 rounded-lg bg-slate-100 p-2 dark:bg-slate-800"><code className="min-w-0 flex-1 break-all font-mono text-xs">{created?.key}</code><button className="btn btn-sm" onClick={copy}>{copied ? <Check size={12} /> : <Copy size={12} />}{copied ? 'Copied' : 'Copy'}</button></div>
      </Modal>
      <ConfirmDialog open={!!revoke} danger title="Revoke API key" message={`Revoke "${revoke?.name}"? Services using it will stop reporting.`} confirmLabel="Revoke" onConfirm={doRevoke} onCancel={() => setRevoke(null)} />
    </div>
  )
}

function UsersTab() {
  const { isAdmin, user: me } = useAuth()
  const toast = useToast()
  const { data, loading, reload } = usePolling(admin.listUsers, 0, [], { live: false })
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'viewer' })
  if (!isAdmin) return <ReadOnly />
  if (loading && !data) return <PageSpinner />

  const create = async (e) => {
    e.preventDefault()
    try { await admin.createUser(f); toast.success('User created'); setAdding(false); setF({ name: '', email: '', password: '', role: 'viewer' }); reload() } catch (ex) { toast.error(errMsg(ex)) }
  }
  const patch = async (u, body) => { try { await admin.updateUser(u.id, body); reload() } catch (ex) { toast.error(errMsg(ex)) } }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">{!adding && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={14} />Add user</button>}</div>
      {adding && (
        <form onSubmit={create} className="card grid gap-3 p-4 sm:grid-cols-4">
          <div><label className="label">Name</label><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div><label className="label">Email</label><input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div><label className="label">Password</label><input className="input" type="password" required minLength={6} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
          <div><label className="label">Role</label><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option>viewer</option><option>editor</option><option>admin</option></select></div>
          <div className="flex justify-end gap-2 sm:col-span-4"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Create user</button></div>
        </form>
      )}
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="th">Name</th><th className="th">Email</th><th className="th">Role</th><th className="th">Status</th><th className="th" /></tr></thead>
          <tbody>
            {(data || []).map((u) => (
              <tr key={u.id} className="tr">
                <td className="td font-medium">{u.name}{u.id === me?.id && <span className="ml-2 text-xs text-slate-400">(you)</span>}</td>
                <td className="td text-slate-500">{u.email}</td>
                <td className="td"><select className="input !w-auto !py-1" value={u.role} disabled={u.id === me?.id} onChange={(e) => patch(u, { role: e.target.value })}><option>viewer</option><option>editor</option><option>admin</option></select></td>
                <td className="td">{u.is_active ? <span className="badge bg-emerald-500/15 text-emerald-500">active</span> : <span className="badge bg-slate-500/15 text-slate-500">inactive</span>}</td>
                <td className="td text-right">{u.id !== me?.id && <button className="btn btn-sm" onClick={() => patch(u, { is_active: !u.is_active })}>{u.is_active ? 'Deactivate' : 'Activate'}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SystemTab() {
  const { data, loading } = usePolling(admin.systemHealth, 10000, [], { live: false })
  if (loading && !data) return <PageSpinner />
  const d = data || {}
  const Row = ({ k, v, ok }) => <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2.5 text-sm first:border-0 dark:border-slate-800"><span className="text-slate-500">{k}</span><span className={`font-medium ${ok === true ? 'text-emerald-500' : ok === false ? 'text-red-500' : ''}`}>{v}</span></div>
  return (
    <div className="max-w-xl space-y-4">
      <div className="card">
        <Row k="Overall status" v={d.status || dash} ok={d.status === 'ok'} />
        <Row k="Database" v={d.db ? 'connected' : 'unreachable'} ok={!!d.db} />
        <Row k="Registered models" v={d.models ?? dash} />
        <Row k="Events (last 5 min)" v={d.events_last_5m ?? dash} />
      </div>
      <div className="card">
        <div className="px-4 pt-3 text-xs font-medium uppercase tracking-wide text-slate-400">Background workers (last run)</div>
        {Object.entries(d.workers || {}).map(([k, v]) => <Row key={k} k={k} v={v ? relTime(v) : 'never'} ok={!!v && Date.now() - new Date(v) < 120000} />)}
      </div>
    </div>
  )
}

export default function Settings() {
  const [sp, setSp] = useSearchParams()
  const tab = TABS.some((t) => t[0] === sp.get('tab')) ? sp.get('tab') : 'ai'
  return (
    <div className="space-y-5">
      <h1 className="page-title">Settings</h1>
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {TABS.map(([k, label, Icon]) => (
          <button key={k} onClick={() => setSp({ tab: k })} className={`-mb-px inline-flex items-center gap-1.5 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${tab === k ? 'border-indigo-500 text-indigo-500' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}><Icon size={15} />{label}</button>
        ))}
      </div>
      {tab === 'ai' && <AiTab />}
      {tab === 'keys' && <KeysTab />}
      {tab === 'users' && <UsersTab />}
      {tab === 'system' && <SystemTab />}
    </div>
  )
}
