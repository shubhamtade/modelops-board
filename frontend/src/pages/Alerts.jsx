import { useState } from 'react'
import { Send, Trash2, Plus } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toasts'
import { createChannel, deleteChannel, listChannels, testChannel } from '../api/alerts'
import RulesPanel from '../components/RulesPanel'
import ConfirmDialog from '../components/ConfirmDialog'
import { errMsg } from '../lib/format'

const TYPES = {
  slack: [['url', 'Webhook URL']],
  webhook: [['url', 'Webhook URL']],
  telegram: [['bot_token', 'Bot token'], ['chat_id', 'Chat ID']],
  email: [['to', 'Recipient email']],
}

function Channels() {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const { data, reload } = usePolling(listChannels, 0, [], { live: false })
  const [adding, setAdding] = useState(false)
  const [type, setType] = useState('slack')
  const [name, setName] = useState('')
  const [cfg, setCfg] = useState({})
  const [del, setDel] = useState(null)
  const [testing, setTesting] = useState(null)

  const add = async (e) => {
    e.preventDefault()
    try {
      await createChannel({ type, name: name || type, config: cfg, enabled: true })
      toast.success('Channel added')
      setAdding(false); setName(''); setCfg({})
      reload()
    } catch (ex) { toast.error(errMsg(ex)) }
  }
  const test = async (c) => {
    setTesting(c.id)
    try {
      const r = await testChannel(c.id)
      r.ok ? toast.success(`Test sent to ${c.name}`) : toast.error(`Test failed: ${r.error || 'unknown error'}`)
    } catch (ex) { toast.error(errMsg(ex)) } finally { setTesting(null) }
  }
  const remove = async () => {
    try { await deleteChannel(del.id); reload() } catch (ex) { toast.error(errMsg(ex)) }
    setDel(null)
  }

  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Notification channels</h2>
        {isAdmin && !adding && <button className="btn" onClick={() => setAdding(true)}><Plus size={14} />Add channel</button>}
      </div>
      {adding && (
        <form onSubmit={add} className="card mb-4 grid gap-3 p-4 sm:grid-cols-3">
          <div><label className="label">Type</label><select className="input" value={type} onChange={(e) => { setType(e.target.value); setCfg({}) }}>{Object.keys(TYPES).map((t) => <option key={t}>{t}</option>)}</select></div>
          <div><label className="label">Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="#ml-alerts" /></div>
          <div className="hidden sm:block" />
          {TYPES[type].map(([k, label]) => (
            <div key={k}><label className="label">{label}</label><input className="input" required value={cfg[k] || ''} onChange={(e) => setCfg({ ...cfg, [k]: e.target.value })} /></div>
          ))}
          <div className="flex items-end justify-end gap-2 sm:col-span-3"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary">Add channel</button></div>
        </form>
      )}
      <div className="card divide-y divide-slate-200 dark:divide-slate-800">
        {(data || []).map((c) => (
          <div key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <span className="badge bg-indigo-500/15 uppercase text-indigo-500">{c.type}</span>
            <span className="font-medium text-slate-900 dark:text-slate-100">{c.name}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-slate-500">{Object.values(c.config || {}).join(' · ')}</span>
            {isAdmin && <>
              <button className="btn btn-sm" disabled={testing === c.id} onClick={() => test(c)}><Send size={12} />{testing === c.id ? 'Sending…' : 'Test'}</button>
              <button className="btn btn-ghost btn-sm text-red-500" onClick={() => setDel(c)}><Trash2 size={14} /></button>
            </>}
          </div>
        ))}
        {data?.length === 0 && <div className="px-4 py-6 text-center text-sm text-slate-500">No channels configured. {isAdmin ? 'Add one to receive notifications.' : 'Ask an admin to add one.'}</div>}
      </div>
      <ConfirmDialog open={!!del} danger title="Delete channel" message={`Delete channel "${del?.name}"?`} confirmLabel="Delete" onConfirm={remove} onCancel={() => setDel(null)} />
    </section>
  )
}

export default function Alerts() {
  return (
    <div className="space-y-8">
      <div><h1 className="page-title">Alerts</h1><p className="text-sm text-slate-500">Rules are evaluated every 30 s. Incidents open when a condition holds for the full duration.</p></div>
      <section>
        <h2 className="mb-3 text-base font-semibold text-slate-900 dark:text-white">Alert rules</h2>
        <RulesPanel />
      </section>
      <Channels />
    </div>
  )
}
