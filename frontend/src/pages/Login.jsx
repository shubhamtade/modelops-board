import { useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Activity, Loader2 } from 'lucide-react'
import AuroraBackground from '../components/fx/AuroraBackground'
import { useAuth } from '../context/AuthContext'
import { errMsg } from '../lib/format'

export default function Login() {
  const { login, user } = useAuth()
  const nav = useNavigate()
  const loc = useLocation()
  const [email, setEmail] = useState('admin@modelops.local')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to="/" replace />

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      await login(email, password)
      nav(loc.state?.from || '/', { replace: true })
    } catch (ex) {
      setErr(ex?.response?.status === 401 ? 'Invalid email or password' : errMsg(ex, 'Cannot reach the API'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <AuroraBackground />
      <div className="w-full max-w-sm">
        <motion.div className="mb-6 flex flex-col items-center" initial={{ opacity: 0, y: -16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: 'easeOut' }}>
          <div className="relative mb-3 h-14 w-14">
            <span className="absolute -inset-1.5 animate-spinslow rounded-[1.25rem] opacity-60 blur-sm" style={{ background: 'conic-gradient(from 0deg, #6366f1, #a855f7, #38bdf8, #6366f1)' }} />
            <motion.span
              initial={{ scale: 0.4, rotate: -90, opacity: 0 }} animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 220, damping: 14, delay: 0.1 }}
              className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-xl shadow-indigo-600/40"
            >
              <Activity size={28} />
            </motion.span>
          </div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white">ModelOps <span className="gradient-text">Board</span></h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Monitor every model in one place</p>
        </motion.div>
        <motion.form onSubmit={submit} className="glass space-y-4 rounded-2xl p-6 shadow-2xl shadow-indigo-900/10" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.15, ease: 'easeOut' }}>
          <div>
            <label className="label">Email</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </div>
          <div>
            <label className="label">Password</label>
            <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <AnimatePresence initial={false}>
            {err && <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden"><div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-500">{err}</div></motion.div>}
          </AnimatePresence>
          <button className="btn btn-primary w-full" disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />}Sign in</button>
          <div className="rounded-lg bg-slate-100/80 px-3 py-2 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
            Demo credentials: <button type="button" className="font-mono text-indigo-500 hover:underline" onClick={() => { setEmail('admin@modelops.local'); setPassword('admin123') }}>admin@modelops.local / admin123</button>
          </div>
        </motion.form>
      </div>
    </div>
  )
}
