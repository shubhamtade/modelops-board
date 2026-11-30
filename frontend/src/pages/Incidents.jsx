import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCheck, Eye, PartyPopper } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toasts'
import { ackIncident, getIncident, listIncidents, resolveIncident } from '../api/alerts'
import { IncidentStatusBadge, SeverityBadge } from '../components/Badges'
import Drawer from '../components/Drawer'
import Modal from '../components/Modal'
import EmptyState from '../components/EmptyState'
import { PageSpinner } from '../components/Spinner'
import AnimatedTabs from '../components/fx/AnimatedTabs'
import { TableSkeleton } from '../components/fx/Skeleton'
import { motion } from 'framer-motion'
import { dash, duration, errMsg, fmtNum, localTime, relTime, timeTitle } from '../lib/format'

const TABS = [['open', 'Open'], ['acked', 'Acknowledged'], ['resolved', 'Resolved']]
const UNIT = { p50: 'ms', p95: 'ms', p99: 'ms', error_rate: '%', rps: 'rps', down: '' }
const peak = (i) => (i.peak_value == null ? dash : `${fmtNum(i.peak_value, 2)} ${UNIT[i.metric] || ''}`.trim())

function IncidentDrawer({ id, onClose }) {
  const { data } = usePolling(() => getIncident(id), 15000, [id])
  return (
    <Drawer open title="Incident details" onClose={onClose}>
      {!data ? <PageSpinner /> : (
        <div className="space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold text-slate-900 dark:text-white">{data.rule_name}</h2><SeverityBadge severity={data.severity} /><IncidentStatusBadge status={data.status} /></div>
            <Link to={`/models/${data.model_slug}`} className="text-sm text-indigo-500 hover:underline">{data.model_name || data.model_slug}</Link>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[['Metric', `${data.metric} (threshold ${data.threshold})`], ['Peak value', peak(data)], ['Started', localTime(data.opened_at)], ['Duration', duration(data.opened_at, data.resolved_at)], ['Acknowledged by', data.acked_by || dash], ['Resolved', data.resolved_at ? localTime(data.resolved_at) : dash]].map(([k, v]) => (
              <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="font-medium text-slate-800 dark:text-slate-100">{v}</dd></div>
            ))}
          </dl>
          {data.note && <div className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">{data.note}</div>}
          <div>
            <h3 className="mb-3 text-sm font-semibold">Timeline</h3>
            <ol className="relative space-y-4 border-l border-slate-300 pl-5 dark:border-slate-700">
              {(data.events || []).slice().reverse().map((e, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full bg-indigo-500 ring-4 ring-white dark:ring-slate-900" />
                  <div className="flex items-center gap-2 text-xs text-slate-500"><span className="badge bg-slate-500/15 uppercase">{e.type}</span><span title={timeTitle(e.ts)}>{relTime(e.ts)}</span></div>
                  <div className="mt-0.5 text-sm text-slate-700 dark:text-slate-200">{e.message}</div>
                </li>
              ))}
              {!data.events?.length && <li className="text-sm text-slate-500">No events recorded.</li>}
            </ol>
          </div>
        </div>
      )}
    </Drawer>
  )
}

export default function Incidents() {
  const [sp, setSp] = useSearchParams()
  const tab = TABS.some((t) => t[0] === sp.get('status')) ? sp.get('status') : 'open'
  const { canEdit } = useAuth()
  const toast = useToast()
  const { data, loading, reload } = usePolling(() => listIncidents({ status: tab }), 15000, [tab])
  const [sel, setSel] = useState(null)
  const [action, setAction] = useState(null) // {type, incident}
  const [note, setNote] = useState('')

  const run = async () => {
    try {
      const fn = action.type === 'ack' ? ackIncident : resolveIncident
      await fn(action.incident.id, note.trim())
      toast.success(action.type === 'ack' ? 'Incident acknowledged' : 'Incident resolved')
      reload()
    } catch (ex) { toast.error(errMsg(ex)) }
    setAction(null)
    setNote('')
  }

  return (
    <div className="space-y-5">
      <div><h1 className="page-title">Incidents</h1><p className="text-sm text-slate-500">Alerts that fired, and what happened next.</p></div>
      <AnimatedTabs id="incident-tabs" tabs={TABS} value={tab} onChange={(k) => setSp({ status: k })} />

      {loading && !data ? <TableSkeleton rows={5} cols={6} /> : !data?.length ? (
        <EmptyState icon={PartyPopper} title={`No ${tab === 'acked' ? 'acknowledged' : tab} incidents`}>{tab === 'open' ? 'All quiet. Everything is running within its alert thresholds.' : 'Nothing to show here yet.'}</EmptyState>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full">
            <thead><tr><th className="th">Model</th><th className="th">Rule</th><th className="th">Severity</th><th className="th">Started</th><th className="th">Duration</th><th className="th">Peak</th><th className="th" /></tr></thead>
            <tbody>
              {data.map((i, idx) => (
                <motion.tr key={i.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: Math.min(idx * 0.03, 0.3) }} className="tr cursor-pointer hover:bg-slate-100/60 dark:hover:bg-white/5" onClick={() => setSel(i.id)}>
                  <td className="td font-medium text-slate-900 dark:text-slate-100">{i.model_name || i.model_slug}</td>
                  <td className="td">{i.rule_name}</td>
                  <td className="td"><SeverityBadge severity={i.severity} /></td>
                  <td className="td text-slate-500" title={timeTitle(i.opened_at)}>{relTime(i.opened_at)}</td>
                  <td className="td tabular-nums">{duration(i.opened_at, i.resolved_at)}</td>
                  <td className="td tabular-nums">{peak(i)}</td>
                  <td className="td text-right" onClick={(e) => e.stopPropagation()}>
                    {canEdit && i.status === 'open' && <button className="btn btn-sm mr-1" onClick={() => setAction({ type: 'ack', incident: i })}><Eye size={12} />Ack</button>}
                    {canEdit && i.status !== 'resolved' && <button className="btn btn-sm" onClick={() => setAction({ type: 'resolve', incident: i })}><CheckCheck size={12} />Resolve</button>}
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sel && <IncidentDrawer id={sel} onClose={() => setSel(null)} />}
      <Modal open={!!action} title={action?.type === 'ack' ? 'Acknowledge incident' : 'Resolve incident'} onClose={() => setAction(null)}
        footer={<><button className="btn" onClick={() => setAction(null)}>Cancel</button><button className="btn btn-primary" onClick={run}>{action?.type === 'ack' ? 'Acknowledge' : 'Resolve'}</button></>}>
        <p className="mb-2 text-sm text-slate-500">{action?.incident?.rule_name} · {action?.incident?.model_name || action?.incident?.model_slug}</p>
        <label className="label">Note (optional)</label>
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you find or do?" />
      </Modal>
    </div>
  )
}
