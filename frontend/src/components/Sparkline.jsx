import { useEffect, useId, useState } from 'react'
import { ResponsiveContainer, AreaChart, Area, YAxis } from 'recharts'

/** Gradient-filled area sparkline; draws in once on mount, then updates silently. */
export default function Sparkline({ data = [], dataKey = 'p95', color = '#10b981', height = 36 }) {
  const gid = 'sp' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const [anim, setAnim] = useState(true)
  useEffect(() => { const t = setTimeout(() => setAnim(false), 1400); return () => clearTimeout(t) }, [])
  const has = data.some((d) => d[dataKey] != null)
  if (!has) return <div className="flex items-center text-[11px] text-slate-400" style={{ height }}>no data in last hour</div>
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 3, right: 2, bottom: 0, left: 2 }}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.45} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <YAxis hide domain={['dataMin', 'dataMax']} />
          <Area type="monotone" dataKey={dataKey} stroke={color} strokeWidth={1.6} fill={`url(#${gid})`} dot={false} connectNulls={false} isAnimationActive={anim} animationDuration={900} animationEasing="ease-out" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
