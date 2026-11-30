import { Loader2 } from 'lucide-react'

export default function Spinner({ size = 18, label, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-2 text-slate-500 dark:text-slate-400 ${className}`}>
      <Loader2 size={size} className="animate-spin" />
      {label && <span className="text-sm">{label}</span>}
    </span>
  )
}

export function PageSpinner({ label = 'Loading…' }) {
  return <div className="flex justify-center py-20"><Spinner size={22} label={label} /></div>
}
