import { SEVERITY, ENV_STYLE } from '../lib/status'

export function EnvBadge({ env }) {
  if (!env) return null
  return <span className={`badge ${ENV_STYLE[env] || ENV_STYLE.dev}`}>{env}</span>
}
export function SeverityBadge({ severity }) {
  return <span className={`badge ${SEVERITY[severity] || SEVERITY.info}`}>{severity}</span>
}
const INC = {
  open: 'bg-red-500/15 text-red-500',
  acked: 'bg-amber-500/15 text-amber-500',
  resolved: 'bg-emerald-500/15 text-emerald-500',
}
export function IncidentStatusBadge({ status }) {
  return <span className={`badge ${INC[status] || ''}`}>{status === 'acked' ? 'acknowledged' : status}</span>
}
