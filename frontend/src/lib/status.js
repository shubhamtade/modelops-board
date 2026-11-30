import { CheckCircle2, AlertTriangle, XCircle, HelpCircle, Wrench } from 'lucide-react'

export const STATUS = {
  healthy: { label: 'Healthy', icon: CheckCircle2, color: '#10b981', text: 'text-emerald-500', bg: 'bg-emerald-500/10 border-emerald-500/30' },
  degraded: { label: 'Degraded', icon: AlertTriangle, color: '#f59e0b', text: 'text-amber-500', bg: 'bg-amber-500/10 border-amber-500/30' },
  down: { label: 'Down', icon: XCircle, color: '#ef4444', text: 'text-red-500', bg: 'bg-red-500/10 border-red-500/30' },
  unknown: { label: 'Unknown', icon: HelpCircle, color: '#94a3b8', text: 'text-slate-400', bg: 'bg-slate-500/10 border-slate-500/30' },
  maintenance: { label: 'Maintenance', icon: Wrench, color: '#38bdf8', text: 'text-sky-500', bg: 'bg-sky-500/10 border-sky-500/30' },
}
export const STATUS_ORDER = ['healthy', 'degraded', 'down', 'unknown', 'maintenance']
export const statusMeta = (s) => STATUS[s] || STATUS.unknown

export const SEVERITY = {
  info: 'bg-sky-500/15 text-sky-500',
  warning: 'bg-amber-500/15 text-amber-500',
  critical: 'bg-red-500/15 text-red-500',
}
export const ENV_STYLE = {
  prod: 'bg-indigo-500/15 text-indigo-500',
  staging: 'bg-violet-500/15 text-violet-400',
  dev: 'bg-slate-500/15 text-slate-400',
}
export const RANGES = ['15m', '1h', '6h', '24h', '7d', '30d']
export const RANGE_MS = { '15m': 9e5, '1h': 36e5, '6h': 216e5, '24h': 864e5, '7d': 6048e5, '30d': 25920e5 }
