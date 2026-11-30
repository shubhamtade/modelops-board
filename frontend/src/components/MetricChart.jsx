import { useEffect, useId, useMemo, useState } from 'react'
import { ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, Legend } from 'recharts'

const pad = (n) => String(n).padStart(2, '0')
function tickFmt(spanMs) {
  return (ts) => {
    const d = new Date(ts)
    if (spanMs > 36 * 3600e3) return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:00`
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
}
const fullFmt = (ts) => new Date(ts).toLocaleString()

function Tip({ active, payload, label, series, unit, fmt }) {
  if (!active || !payload?.length) return null
  return (
    <div className="glass rounded-xl p-2.5 text-xs shadow-xl shadow-slate-900/10">
      <div className="mb-1 font-medium text-slate-700 dark:text-slate-200">{fullFmt(label)}</div>
      {series.map((s) => {
        const p = payload.find((x) => x.dataKey === s.key)
        const v = p?.value
        return (
          <div key={s.key} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} />
            <span className="text-slate-500 dark:text-slate-400">{s.label}</span>
            <span className="ml-auto pl-3 font-mono tabular-nums text-slate-900 dark:text-white">
              {v == null ? '—' : (fmt ? fmt(v) : Number(v).toFixed(2)) + (fmt ? '' : unit ? ` ${unit}` : '')}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** Deploy marker label: a small pill centred on the line. */
function DeployPill({ viewBox, value }) {
  if (!viewBox) return null
  const w = String(value).length * 6 + 14
  return (
    <g transform={`translate(${viewBox.x - w / 2}, ${(viewBox.y ?? 0) - 18})`}>
      <rect width={w} height={16} rx={8} fill="#6366f1" fillOpacity={0.9} />
      <text x={w / 2} y={11.5} textAnchor="middle" fontSize={10} fontWeight={600} fill="#fff">{value}</text>
    </g>
  )
}

/**
 * data: [{ts:number, ...series keys}] ; series: [{key,label,color,dashed?,area?}]
 * deployments: [{t, version}] ; threshold: {value,label}
 * Series with `area: true` get a gradient fill under the line.
 */
export default function MetricChart({ title, data, series, unit = '', deployments = [], threshold, height = 220, fmt, yDomain, legend = true }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  // draw in once on mount; afterwards data refreshes update silently
  const [anim, setAnim] = useState(true)
  useEffect(() => { const t = setTimeout(() => setAnim(false), 1600); return () => clearTimeout(t) }, [])

  const spanMs = data.length ? data[data.length - 1].ts - data[0].ts : 3600e3
  const domain = useMemo(() => (data.length ? [data[0].ts, data[data.length - 1].ts] : ['dataMin', 'dataMax']), [data])
  const deps = deployments
    .map((d) => ({ ...d, ts: new Date(d.t).getTime() }))
    .filter((d) => data.length && d.ts >= domain[0] && d.ts <= domain[1])

  return (
    <div className="card card-hover p-4">
      {title && <div className="mb-2 flex items-center justify-between text-sm font-medium text-slate-700 dark:text-slate-200">{title}{unit && <span className="text-xs font-normal text-slate-400">{unit}</span>}</div>}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: deps.length ? 24 : 14, right: 14, bottom: 0, left: 0 }}>
            <defs>
              {series.filter((s) => s.area).map((s) => (
                <linearGradient key={s.key} id={`g${uid}${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.38} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid stroke="#94a3b8" strokeOpacity={0.16} vertical={false} />
            <XAxis dataKey="ts" type="number" scale="time" domain={domain} tickFormatter={tickFmt(spanMs)} tick={{ fontSize: 11, fill: '#94a3b8' }} stroke="#94a3b8" strokeOpacity={0.3} minTickGap={40} />
            <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} stroke="#94a3b8" strokeOpacity={0.3} width={46} domain={yDomain || [0, 'auto']} tickFormatter={fmt ? undefined : (v) => (Math.abs(v) >= 100 ? Math.round(v) : +v.toFixed(1))} />
            <Tooltip content={<Tip series={series} unit={unit} fmt={fmt} />} cursor={{ stroke: '#818cf8', strokeOpacity: 0.5, strokeDasharray: '3 3' }} animationDuration={150} />
            {legend && series.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 11 }} />}
            {threshold?.value != null && (
              <ReferenceLine y={threshold.value} stroke="#f59e0b" strokeDasharray="5 4" label={{ value: threshold.label, fill: '#f59e0b', fontSize: 10, position: 'insideTopRight' }} />
            )}
            {deps.map((d, i) => (
              <ReferenceLine key={i} x={d.ts} stroke="#818cf8" strokeDasharray="2 3" label={<DeployPill value={d.version} />} />
            ))}
            {series.filter((s) => s.area).map((s) => (
              <Area key={`a-${s.key}`} name={s.label} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '4 3' : undefined} fill={`url(#g${uid}${s.key})`} dot={false} activeDot={{ r: 4, strokeWidth: 0 }} connectNulls={false} isAnimationActive={anim} animationDuration={1100} animationEasing="ease-out" />
            ))}
            {series.filter((s) => !s.area).map((s) => (
              <Line key={s.key} name={s.label} type="monotone" dataKey={s.key} stroke={s.color} strokeWidth={1.8} strokeDasharray={s.dashed ? '4 3' : undefined} dot={false} activeDot={{ r: 3.5, strokeWidth: 0 }} connectNulls={false} isAnimationActive={anim} animationDuration={1100} animationEasing="ease-out" />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
