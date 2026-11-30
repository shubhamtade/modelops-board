import { useCallback, useEffect, useRef, useState } from 'react'
import { onRefresh } from '../lib/events'

/**
 * Fetches on mount / deps change, then every `intervalMs`.
 * Also refetches (debounced) when a live WebSocket event fires.
 */
export default function usePolling(fn, intervalMs = 15000, deps = [], { live = true } = {}) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const alive = useRef(true)
  const seq = useRef(0)

  const reload = useCallback(async () => {
    const my = ++seq.current
    try {
      const res = await fnRef.current()
      if (alive.current && my === seq.current) { setData(res); setError(null) }
    } catch (e) {
      if (alive.current && my === seq.current) setError(e)
    } finally {
      if (alive.current && my === seq.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    alive.current = true
    setLoading(true)
    reload()
    const id = intervalMs ? setInterval(reload, intervalMs) : null
    let t
    const off = live ? onRefresh(() => { clearTimeout(t); t = setTimeout(reload, 400) }) : null
    return () => {
      alive.current = false
      if (id) clearInterval(id)
      clearTimeout(t)
      if (off) off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intervalMs, live, reload, ...deps])

  return { data, error, loading, reload, setData }
}
