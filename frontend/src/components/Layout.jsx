import { useState } from 'react'
import { NavLink, useLocation, Link } from 'react-router-dom'
import { AnimatePresence, LayoutGroup, motion } from 'framer-motion'
import { LayoutDashboard, Siren, BellRing, Bot, Users, Settings, Menu, X, Sun, Moon, LogOut, Activity, Plus, Wifi, WifiOff, Tv } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import useStatusSocket from '../hooks/useStatusSocket'
import useTheme from '../hooks/useTheme'
import useHotkeys from '../hooks/useHotkeys'
import AuroraBackground from './fx/AuroraBackground'
import PageTransition from './fx/PageTransition'

const NAV = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true, hint: 'g o' },
  { to: '/incidents', label: 'Incidents', icon: Siren, hint: 'g i' },
  { to: '/alerts', label: 'Alerts', icon: BellRing, hint: 'g a' },
  { to: '/ai', label: 'AI Team Chat', icon: Bot, end: true, hint: 'g c' },
  { to: '/ai/team', label: 'Team & Memory', icon: Users, hint: 'g t' },
  { to: '/settings', label: 'Settings', icon: Settings, hint: 'g s' },
]

function Sidebar({ group, onNavigate, user, logout }) {
  return (
    <LayoutGroup id={group}>
      <div className="flex h-full flex-col">
        <Link to="/" className="group flex items-center gap-2.5 px-5 py-4" onClick={onNavigate}>
          <motion.span
            whileHover={{ rotate: -8, scale: 1.08 }}
            transition={{ type: 'spring', stiffness: 400, damping: 14 }}
            className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-600/30"
          >
            <Activity size={18} />
          </motion.span>
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">ModelOps <span className="gradient-text">Board</span></span>
        </Link>
        <nav className="flex-1 space-y-0.5 px-3">
          {NAV.map(({ to, label, icon: Icon, end, hint }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${isActive ? 'text-indigo-600 dark:text-indigo-300' : 'text-slate-600 hover:bg-slate-200/50 dark:text-slate-400 dark:hover:bg-white/5'}`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-lg bg-indigo-500/10 ring-1 ring-inset ring-indigo-500/25 dark:bg-indigo-500/15"
                      transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                    >
                      <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-indigo-500" />
                    </motion.span>
                  )}
                  <Icon size={17} className="relative" />
                  <span className="relative flex-1">{label}</span>
                  <span className="kbd relative opacity-0 transition-opacity group-hover:opacity-100">{hint}</span>
                </>
              )}
            </NavLink>
          ))}
          <NavLink to="/tv" onClick={onNavigate} className="group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-200/50 dark:text-slate-400 dark:hover:bg-white/5">
            <Tv size={17} /><span className="flex-1">TV mode</span><span className="kbd opacity-0 transition-opacity group-hover:opacity-100">g v</span>
          </NavLink>
          <Link to="/models/new" onClick={onNavigate} className="btn btn-primary mt-4 w-full"><Plus size={15} />Register model</Link>
        </nav>
        <div className="px-4 pb-2 text-[11px] text-slate-400">Press <span className="kbd">/</span> to search · <span className="kbd">g</span> then a key to jump</div>
        <div className="border-t border-slate-200/70 p-3 dark:border-white/10">
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/25 to-violet-500/25 text-sm font-semibold uppercase text-indigo-500">{(user?.name || user?.email || '?')[0]}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">{user?.name || user?.email}</div>
              <div className="text-xs capitalize text-slate-500">{user?.role}</div>
            </div>
            <button onClick={logout} title="Log out" className="rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"><LogOut size={16} /></button>
          </div>
        </div>
      </div>
    </LayoutGroup>
  )
}

export default function Layout() {
  const { user, logout } = useAuth()
  const connected = useStatusSocket()
  const [dark, toggleTheme] = useTheme()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  const fullBleed = loc.pathname === '/ai'
  useHotkeys()

  return (
    <div className="relative flex h-screen overflow-hidden">
      <AuroraBackground />
      <aside className="hidden w-60 shrink-0 border-r border-slate-200/70 bg-white/60 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/40 lg:block">
        <Sidebar group="desktop" user={user} logout={logout} />
      </aside>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={() => setOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
            <motion.aside
              className="absolute left-0 top-0 h-full w-64 bg-white dark:bg-slate-900"
              initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'tween', duration: 0.22, ease: 'easeOut' }}
            >
              <Sidebar group="mobile" onNavigate={() => setOpen(false)} user={user} logout={logout} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200/70 bg-white/50 px-4 backdrop-blur-xl dark:border-white/10 dark:bg-slate-950/30">
          <button className="rounded p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 lg:hidden" onClick={() => setOpen((o) => !o)}>{open ? <X size={18} /> : <Menu size={18} />}</button>
          <div className="hidden lg:block" />
          <div className="flex items-center gap-3">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${connected ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-500' : 'border-amber-500/30 bg-amber-500/10 text-amber-500'}`} title={connected ? 'Live updates connected' : 'Reconnecting to live updates…'}>
              {connected ? <Wifi size={13} /> : <WifiOff size={13} />}
              <span className="relative flex h-2 w-2">
                {connected && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-60" />}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              </span>
              {connected ? 'Live' : 'Offline'}
            </span>
            <Link to="/tv" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-200 dark:hover:bg-slate-800" title="TV mode (g v)"><Tv size={15} /><span className="hidden sm:inline">TV</span></Link>
            <button onClick={toggleTheme} className="rounded p-1.5 text-slate-500 transition-colors hover:bg-slate-200 dark:hover:bg-slate-800" title="Toggle theme">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span key={dark ? 'sun' : 'moon'} className="block" initial={{ rotate: -60, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 60, opacity: 0 }} transition={{ duration: 0.15 }}>
                  {dark ? <Sun size={16} /> : <Moon size={16} />}
                </motion.span>
              </AnimatePresence>
            </button>
          </div>
        </header>
        <main className={`min-h-0 flex-1 ${fullBleed ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {fullBleed ? <PageTransition /> : <div className="mx-auto max-w-7xl p-4 sm:p-6"><PageTransition /></div>}
        </main>
      </div>
    </div>
  )
}
