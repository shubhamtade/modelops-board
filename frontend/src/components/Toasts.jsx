import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react'

const Ctx = createContext({ push: () => {} })
export const useToast = () => useContext(Ctx)

const ICON = { success: CheckCircle2, warning: AlertTriangle, error: XCircle, info: Info }
const COLOR = { success: 'text-emerald-500', warning: 'text-amber-500', error: 'text-red-500', info: 'text-indigo-400' }

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const id = useRef(0)

  const dismiss = useCallback((i) => setItems((l) => l.filter((t) => t.id !== i)), [])
  const push = useCallback((message, { type = 'info', detail, ttl = 5000 } = {}) => {
    const tid = ++id.current
    setItems((l) => [...l.slice(-4), { id: tid, message, type, detail }])
    if (ttl) setTimeout(() => dismiss(tid), ttl)
  }, [dismiss])

  const api = useMemo(() => ({
    push,
    success: (m, o) => push(m, { ...o, type: 'success' }),
    error: (m, o) => push(m, { ...o, type: 'error' }),
    info: (m, o) => push(m, { ...o, type: 'info' }),
  }), [push])

  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
        {items.map((t) => {
          const Icon = ICON[t.type] || Info
          return (
            <div key={t.id} className="pointer-events-auto flex animate-fadein items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 shadow-lg dark:border-slate-700 dark:bg-slate-800">
              <Icon size={18} className={`mt-0.5 shrink-0 ${COLOR[t.type]}`} />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{t.message}</div>
                {t.detail && <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400" title={t.detail}>{t.detail}</div>}
              </div>
              <button onClick={() => dismiss(t.id)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X size={14} /></button>
            </div>
          )
        })}
      </div>
    </Ctx.Provider>
  )
}
