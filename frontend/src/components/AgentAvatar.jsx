const COLORS = {
  senior_dev: 'bg-indigo-600',
  perf_analyst: 'bg-emerald-600',
  reliability_engineer: 'bg-rose-600',
  release_manager: 'bg-amber-600',
  integration_engineer: 'bg-sky-600',
  data_architect: 'bg-violet-600',
}
export const agentColor = (key) => COLORS[key] || 'bg-slate-600'

export default function AgentAvatar({ agentKey, name, size = 32, pulse = false }) {
  const initial = (name || agentKey || '?').trim()[0]?.toUpperCase()
  return (
    <span
      title={name}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${agentColor(agentKey)} ${pulse ? 'animate-pulse' : ''}`}
    >
      {initial}
    </span>
  )
}
