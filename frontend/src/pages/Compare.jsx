import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import usePolling from '../hooks/usePolling'
import * as api from '../api/models'
import MetricChart from '../components/MetricChart'
import TimeRangePicker from '../components/TimeRangePicker'
import { PageSpinner } from '../components/Spinner'
import { dash, fmtMs, fmtNum, fmtPct } from '../lib/format'

// lowerIsBetter: true -> decrease is good; false -> increase is good; null -> neutral
const ROWS = [
  { key: 'requests', label: 'Requests', fmt: (v) => fmtNum(v), better: null },
  { key: 'error_rate', label: 'Error rate', fmt: fmtPct, better: 'lower' },
  { key: 'p50', label: 'p50 latency', fmt: fmtMs, better: 'lower' },
  { key: 'p95', label: 'p95 latency', fmt: fmtMs, better: 'lower' },
  { key: 'p99', label: 'p99 latency', fmt: fmtMs, better: 'lower' },
  { key: 'avg_ms', label: 'Avg latency', fmt: fmtMs, better: 'lower' },
  { key: 'rps', label: 'Throughput (rps)', fmt: (v) => (v == null ? dash : Number(v).toFixed(2)), better: 'higher' },
  { key: 'uptime', label: 'Uptime', fmt: fmtPct, better: 'higher' },
]

function Change({ a, b, better }) {
  if (a == null || b == null) return <span className="text-slate-400">{dash}</span>
  const diff = b - a
  const pct = a === 0 ? (b === 0 ? 0 : null) : (diff / Math.abs(a)) * 100
  if (diff === 0) return <span className="text-slate-400">0%</span>
  const good = better == null ? null : better === 'lower' ? diff < 0 : diff > 0
  const cls = good == null ? 'text-slate-400' : good ? 'text-emerald-500' : 'text-red-500'
  return <span className={`font-medium tabular-nums ${cls}`}>{diff > 0 ? '▲' : '▼'} {pct == null ? 'new' : `${Math.abs(pct).toFixed(1)}%`}</span>
}

export default function Compare() {
  const { slug } = useParams()
  const [range, setRange] = useState('7d')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const versions = usePolling(() => api.getVersions(slug), 0, [slug], { live: false })
  const cmp = usePolling(() => api.getCompare(slug, a, b, range), 60000, [slug, a, b, range])

  const series = useMemo(() => (cmp.data?.series || []).map((p) => ({ ...p, ts: new Date(p.t).getTime() })), [cmp.data])
  const vs = versions.data || []
  const A = cmp.data?.a, B = cmp.data?.b

  return (
    <div className="space-y-5">
      <Link to={`/models/${slug}`} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-indigo-500"><ArrowLeft size={14} />Back to {slug}</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title">Compare versions</h1>
        <TimeRangePicker value={range} onChange={setRange} />
      </div>

      <div className="card grid gap-3 p-4 sm:grid-cols-2">
        <div>
          <label className="label">Version A (baseline)</label>
          <select className="input" value={a || A?.version || ''} onChange={(e) => setA(e.target.value)}>
            {!a && !A && <option value="">previous (default)</option>}
            {vs.map((v) => <option key={v.id} value={v.version}>{v.version}{v.is_live ? ' (live)' : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Version B (candidate)</label>
          <select className="input" value={b || B?.version || ''} onChange={(e) => setB(e.target.value)}>
            {!b && !B && <option value="">live (default)</option>}
            {vs.map((v) => <option key={v.id} value={v.version}>{v.version}{v.is_live ? ' (live)' : ''}</option>)}
          </select>
        </div>
      </div>

      {cmp.loading && !cmp.data ? <PageSpinner /> : cmp.error && !cmp.data ? (
        <div className="rounded-lg border border-slate-300 p-6 text-center text-sm text-slate-500 dark:border-slate-700">Not enough versions to compare yet. Add or deploy at least two versions.</div>
      ) : cmp.data && (
        <>
          <div className="card overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="th">Metric</th><th className="th">A · {A?.version}</th><th className="th">B · {B?.version}</th><th className="th">Change</th></tr></thead>
              <tbody>
                {ROWS.map((r) => (
                  <tr key={r.key} className="tr">
                    <td className="td font-medium">{r.label}</td>
                    <td className="td tabular-nums">{r.fmt(A?.[r.key])}</td>
                    <td className="td tabular-nums">{r.fmt(B?.[r.key])}</td>
                    <td className="td"><Change a={A?.[r.key]} b={B?.[r.key]} better={r.better} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <MetricChart title="p95 latency overlay" unit="ms" data={series} height={280}
            series={[{ key: 'a_p95', label: `A · ${A?.version || ''}`, color: '#94a3b8' }, { key: 'b_p95', label: `B · ${B?.version || ''}`, color: '#818cf8' }]} />
        </>
      )}
    </div>
  )
}
