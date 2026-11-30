import { motion } from 'framer-motion'

export default function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="flex flex-col items-center rounded-xl border border-dashed border-slate-300 bg-white/30 px-6 py-12 text-center backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/20"
    >
      {Icon && (
        <div className="relative mb-4 flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 animate-ringpulse rounded-full border border-indigo-500/40" />
          <span className="absolute inset-2 animate-ringpulse rounded-full border border-indigo-500/30" style={{ animationDelay: '.8s' }} />
          <div className="relative animate-float rounded-full bg-gradient-to-br from-indigo-500/20 to-violet-500/20 p-3.5 text-indigo-500"><Icon size={26} /></div>
        </div>
      )}
      <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-sm text-slate-500 dark:text-slate-400">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </motion.div>
  )
}
