import { motion } from 'framer-motion'

/** Tab strip with a sliding underline. tabs: [[key, label], ...] */
export default function AnimatedTabs({ tabs, value, onChange, id = 'tabs', className = '' }) {
  return (
    <div className={`flex gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 ${className}`} role="tablist">
      {tabs.map(([k, label]) => (
        <button
          key={k}
          role="tab"
          aria-selected={value === k}
          onClick={() => onChange(k)}
          className={`relative -mb-px whitespace-nowrap px-3.5 py-2 text-sm font-medium transition-colors ${value === k ? 'text-indigo-500' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}
        >
          {label}
          {value === k && (
            <motion.span layoutId={`${id}-underline`} className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-indigo-500 to-violet-500" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
          )}
        </button>
      ))}
    </div>
  )
}
