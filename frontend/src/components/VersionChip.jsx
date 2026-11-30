import { Tag } from 'lucide-react'

export default function VersionChip({ version, live = false }) {
  if (!version) return <span className="text-xs text-slate-400">no version</span>
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-xs ${live ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500' : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
      <Tag size={10} />{version}{live && <span className="ml-0.5 font-sans text-[10px] uppercase tracking-wide">live</span>}
    </span>
  )
}
