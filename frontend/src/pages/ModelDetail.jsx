import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { GitCompare, ExternalLink, Wrench, Plus, Activity, Gauge, AlertOctagon, Clock, Zap, ShieldCheck } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../components/Toasts'
import * as api from '../api/models'
import StatusDot from '../components/StatusDot'
import VersionChip from '../components/VersionChip'
import KpiCard from '../components/KpiCard'
import TimeRangePicker from '../components/TimeRangePicker'
import MetricChart from '../components/MetricChart'
import RulesPanel from '../components/RulesPanel'
import { EnvBadge } from '../components/Badges'
import AnimatedTabs from '../components/fx/AnimatedTabs'
import { DetailSkeleton, ChartSkeleton, TableSkeleton } from '../components/fx/Skeleton'
import { RANGES } from '../lib/status'
import { dash, errMsg, fmtMs, fmtNum, fmtPct, localTime, relTime, timeTitle } from '../lib/format'

const TABS = [['versions', 'Versions'], ['deployments', 'Deployments'], ['health', 'Health checks'], ['errors', 'Errors'], ['alerts', 'Alert rules']]

function Time({ iso }) {
  return <span title={timeTitle(iso)}>{relTime(iso)}</span>
}

function Table({ head, rows, empty }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full">
        <thead><tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
        <tbody>
          {rows}
        </tbody>
      </table>
      {(!rows || rows.length === 0) && <div className="px-4 py-8 text-center text-sm text-slate-500">{empty}</div>}
    </div>
  )
}

function VersionsTab({ slug, model, canEdit }) {
  const toast = useToast()
  const { data, loading, reload } = usePolling(() => api.getVersions(slug), 30000, [slug])
  const [adding, setAdding] = useState(false)
  const [f, setF] = useState({ version: '', artifact_uri: '', git_sha: '', notes: '', training_metrics: '', make_live: false })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }))

  const submit = async (e) => {
    e.preventDefault()
    let tm
    if (f.training_metrics.trim()) {
      try { tm = JSON.parse(f.training_metrics) } catch { toast.error('Training metrics must be valid JSON'); return }
    }
    setBusy(true)
    try {
      await api.createVersion(slug, { version: f.version, artifact_uri: f.artifact_uri || undefined, git_sha: f.git_sha || undefined, notes: f.notes || undefined, training_metrics: tm, make_live: f.make_live })
      toast.success(`Version ${f.version} added`)
      setAdding(false)
      setF({ version: '', artifact_uri: '', git_sha: '', notes: '', training_metrics: '', make_live: false })
      reload()
    } catch (ex) { toast.error(errMsg(ex)) } finally { setBusy(false) }
  }
  if (loading && !data) return <TableSkeleton rows={4} cols={5} />
  return (
    <div>
      {canEdit && <div className="mb-3 flex justify-end">{!adding && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={14} />Add version</button>}</div>}
      {adding && (
        <form onSubmit={submit} className="card mb-4 grid gap-3 p-4 sm:grid-cols-2">
          <div><label className="label">Version *</label><input className="input" required value={f.version} onChange={(e) => set('version', e.target.value)} placeholder="v3" /></div>
          <div><label className="label">Git SHA</label><input className="input font-mono" value={f.git_sha} onChange={(e) => set('git_sha', e.target.value)} /></div>
          <div className="sm:col-span-2"><label className="label">Artifact URI</label><input className="input" value={f.artifact_uri} onChange={(e) => set('artifact_uri', e.target.value)} placeholder="s3://models/sentiment/v3.onnx" /></div>
          <div className="sm:col-span-2"><label className="label">Training metrics (JSON, optional)</label><input className="input font-mono" value={f.training_metrics} onChange={(e) => set('training_metrics', e.target.value)} placeholder='{"f1": 0.91}' /></div>
          <div className="sm:col-span-2"><label className="label">Notes</label><input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.make_live} onChange={(e) => set('make_live', e.target.checked)} /> Make live (records a manual deployment)</label>
          <div className="flex justify-end gap-2"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn btn-primary" disabled={busy}>Add version</button></div>
        </form>
      )}
      <Table
        head={['Version', 'Git SHA', 'Artifact', 'Training metrics', 'Notes', 'Created']}
        empty="No versions yet."
        rows={(data || []).map((v) => (
          <tr key={v.id} className="tr">
            <td className="td"><VersionChip version={v.version} live={v.is_live || v.version === model.live_version} /></td>
            <td className="td font-mono text-xs">{v.git_sha ? v.git_sha.slice(0, 8) : dash}</td>
            <td className="td max-w-[200px] truncate font-mono text-xs" title={v.artifact_uri}>{v.artifact_uri || dash}</td>
            <td className="td font-mono text-xs">{v.training_metrics && Object.keys(v.training_metrics).length ? Object.entries(v.training_metrics).map(([k, x]) => `${k}=${x}`).join(' ') : dash}</td>
            <td className="td max-w-[200px] truncate text-slate-500" title={v.notes}>{v.notes || dash}</td>
            <td className="td text-slate-500"><Time iso={v.created_at} /></td>
          </tr>
        ))}
      />
    </div>
  )
}

function DeploymentsTab({ slug }) {
  const { data, loading } = usePolling(() => api.getDeployments(slug), 30000, [slug])
  if (loading && !data) return <TableSkeleton rows={4} cols={5} />
  return (
    <Table
      head={['When', 'Change', 'Environment', 'Source', 'By', 'Notes']}
      empty="No deployments recorded."
      rows={(data || []).map((d) => (
        <tr key={d.id} className="tr">
          <td className="td whitespace-nowrap text-slate-500"><Time iso={d.deployed_at} /></td>
          <td className="td"><span className="inline-flex items-center gap-1.5">{d.from_version ? <VersionChip version={d.from_version} /> : <span className="text-slate-400">—</span>}<span className="text-slate-400">→</span><VersionChip version={d.to_version} /></span></td>
          <td className="td"><EnvBadge env={d.environment} /></td>
          <td className="td"><span className="badge bg-slate-500/15 text-slate-500">{d.source}</span></td>
          <td className="td text-slate-500">{d.deployed_by || dash}</td>
          <td className="td max-w-[240px] truncate text-slate-500" title={d.notes}>{d.notes || dash}</td>
        </tr>
      ))}
    />
  )
}

function HealthTab({ slug }) {
  const { data, loading } = usePolling(() => api.getHealthChecks(slug, 50), 30000, [slug])
  if (loading && !data) return <TableSkeleton rows={4} cols={5} />
  return (
    <Table
      head={['Time', 'Result', 'Response', 'HTTP', 'Error']}
      empty="No health checks yet."
      rows={(data || []).map((h, i) => (
        <tr key={i} className="tr">
          <td className="td whitespace-nowrap text-slate-500" title={timeTitle(h.ts)}>{localTime(h.ts)}</td>
          <td className="td">{h.ok ? <span className="badge bg-emerald-500/15 text-emerald-500">OK</span> : <span className="badge bg-red-500/15 text-red-500">Failed</span>}</td>
          <td className="td tabular-nums">{fmtMs(h.response_ms)}</td>
          <td className="td tabular-nums">{h.status_code ?? dash}</td>
          <td className="td max-w-[300px] truncate text-red-400" title={h.error}>{h.error || dash}</td>
        </tr>
      ))}
    />
  )
}

function ErrorsTab({ slug }) {
  const { data, loading } = usePolling(() => api.getErrors(slug, 50), 30000, [slug])
  if (loading && !data) return <TableSkeleton rows={4} cols={5} />
  return (
    <Table
      head={['Time', 'Status', 'Endpoint', 'Latency', 'Version']}
      empty="No recent errors. Nice."
      rows={(data || []).map((e, i) => (
        <tr key={i} className="tr">
          <td className="td whitespace-nowrap text-slate-500" title={timeTitle(e.ts)}>{localTime(e.ts)}</td>
          <td className="td"><span className="badge bg-red-500/15 text-red-500">{e.status_code}</span></td>
          <td className="td font-mono text-xs">{e.endpoint || dash}</td>
          <td className="td tabular-nums">{fmtMs(e.latency_ms)}</td>
          <td className="td"><VersionChip version={e.version} /></td>
        </tr>
      ))}
    />
  )
}

export default function ModelDetail() {
  const { slug } = useParams()
  const [sp, setSp] = useSearchParams()
  const range = RANGES.includes(sp.get('range')) ? sp.get('range') : '1h'
  const tab = TABS.some((t) => t[0] === sp.get('tab')) ? sp.get('tab') : 'versions'
  const { canEdit } = useAuth()
  const toast = useToast()
  const model = usePolling(() => api.getModel(slug), 30000, [slug])
  const metrics = usePolling(() => api.getMetrics(slug, range), 30000, [slug, range])
  const summary = usePolling(() => api.getSummary(slug, range), 30000, [slug, range])

  const setParam = (k, v) => setSp((p) => { const n = new URLSearchParams(p); n.set(k, v); return n }, { replace: true })

  const points = useMemo(() => (metrics.data?.points || []).map((p) => ({ ...p, ts: new Date(p.t).getTime() })), [metrics.data])
  const deployments = metrics.data?.deployments || []

  const toggleMaint = async () => {
    try {
      await api.setMaintenance(slug, !model.data.maintenance)
      toast.success(model.data.maintenance ? 'Maintenance mode off' : 'Maintenance mode on')
      model.reload()
    } catch (ex) { toast.error(errMsg(ex)) }
  }

  if (model.loading && !model.data) return <DetailSkeleton />
  if (model.error && !model.data) {
    return <div className="py-16 text-center text-slate-500">{model.error.response?.status === 404 ? 'Model not found.' : errMsg(model.error)} <Link className="text-indigo-500 underline" to="/">Back to overview</Link></div>
  }
  const m = model.data
  const s = summary.data || {}
  const target = metrics.data?.latency_target_ms ?? m.latency_target_ms

  return (
    <div className="space-y-5">
      <div className="card relative overflow-hidden p-5">
        <span className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="page-title">{m.name}</h1>
              <StatusDot status={m.status} size="lg" />
              <VersionChip version={m.live_version} live />
              <EnvBadge env={m.environment} />
            </div>
            {m.status_reason && <p className="mt-1 text-sm text-slate-500">{m.status_reason} <span className="text-xs">· since <span title={timeTitle(m.status_changed_at)}>{relTime(m.status_changed_at)}</span></span></p>}
            {m.description && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{m.description}</p>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              <span>Owner: <b className="font-medium text-slate-700 dark:text-slate-200">{m.owner || dash}</b></span>
              <span>Team: <b className="font-medium text-slate-700 dark:text-slate-200">{m.team || dash}</b></span>
              <span>Framework: <b className="font-medium text-slate-700 dark:text-slate-200">{m.framework || dash}</b></span>
              <span>Task: <b className="font-medium text-slate-700 dark:text-slate-200">{m.task || dash}</b></span>
              {m.endpoint_url && <a href={m.endpoint_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-500 hover:underline">{m.endpoint_url}<ExternalLink size={11} /></a>}
            </div>
            {m.tags?.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{m.tags.map((t) => <span key={t} className="badge bg-slate-500/15 text-slate-500">{t}</span>)}</div>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/models/${slug}/compare`} className="btn"><GitCompare size={14} />Compare versions</Link>
            {canEdit && <button className={`btn ${m.maintenance ? 'border-sky-500 text-sky-500' : ''}`} onClick={toggleMaint}><Wrench size={14} />{m.maintenance ? 'Exit maintenance' : 'Maintenance mode'}</button>}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-slate-500 dark:text-slate-400">Metrics · last {range}</h2>
        <TimeRangePicker value={range} onChange={(r) => setParam('range', r)} />
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Requests" num={s.requests} fmt={(n) => fmtNum(n)} icon={Activity} />
        <KpiCard label="Error rate" num={s.error_rate} fmt={(n) => fmtPct(n)} icon={AlertOctagon} accent={s.error_rate > 5 ? 'text-red-500' : undefined} />
        <KpiCard label="p50" num={s.p50} fmt={fmtMs} icon={Clock} />
        <KpiCard label="p95" num={s.p95} fmt={fmtMs} icon={Gauge} accent={s.p95 != null && target && s.p95 > target ? 'text-amber-500' : undefined} sub={target ? `target ${target} ms` : undefined} />
        <KpiCard label="p99" num={s.p99} fmt={fmtMs} icon={Zap} />
        <KpiCard label="Uptime" num={s.uptime} fmt={(n) => fmtPct(n, 2)} icon={ShieldCheck} />
      </div>

      {metrics.loading && !metrics.data ? <div className="grid gap-4 lg:grid-cols-2"><div className="lg:col-span-2"><ChartSkeleton height={290} /></div><ChartSkeleton height={220} /><ChartSkeleton height={220} /></div> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="lg:col-span-2">
            <MetricChart title="Latency" unit="ms" data={points} deployments={deployments} threshold={{ value: target, label: `target ${target} ms` }}
              series={[{ key: 'p50', label: 'p50', color: '#34d399' }, { key: 'p95', label: 'p95', color: '#818cf8', area: true }, { key: 'p99', label: 'p99', color: '#f472b6' }]} />
          </div>
          <MetricChart title="Requests / s" unit="rps" data={points} deployments={deployments} height={180} series={[{ key: 'rps', label: 'rps', color: '#38bdf8', area: true }]} />
          <MetricChart title="Error rate" unit="%" data={points} deployments={deployments} height={180} series={[{ key: 'error_rate', label: 'error rate', color: '#f87171', area: true }]} />
        </div>
      )}

      <div>
        <AnimatedTabs id="detail-tabs" tabs={TABS} value={tab} onChange={(k) => setParam('tab', k)} className="mb-3" />
        {tab === 'versions' && <VersionsTab slug={slug} model={m} canEdit={canEdit} />}
        {tab === 'deployments' && <DeploymentsTab slug={slug} />}
        {tab === 'health' && <HealthTab slug={slug} />}
        {tab === 'errors' && <ErrorsTab slug={slug} />}
        {tab === 'alerts' && <RulesPanel modelSlug={slug} />}
      </div>
    </div>
  )
}
