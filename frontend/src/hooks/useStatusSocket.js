import { useEffect, useRef, useState } from 'react'
import { emitRefresh } from '../lib/events'
import { pushActivity } from '../lib/activity'
import { useToast } from '../components/Toasts'
import { getToken } from '../api/client'

export default function useStatusSocket() {
  const [connected, setConnected] = useState(false)
  const toast = useToast()
  const toastRef = useRef(toast)
  toastRef.current = toast

  useEffect(() => {
    let ws, pingId, retryId
    let attempt = 0
    let stopped = false

    const handle = (msg) => {
      const { type, data } = msg || {}
      const t = toastRef.current
      if (!data) return
      if (type === 'status_change') {
        const label = (data.status || '').replace(/^./, (c) => c.toUpperCase())
        const kind = data.status === 'down' ? 'error' : data.status === 'healthy' ? 'success' : 'warning'
        t.push(`${data.name || data.slug} is ${label}`, { type: kind, detail: data.reason })
      } else if (type === 'incident_opened') {
        t.push(`Incident opened: ${data.model_name || data.model_slug}`, { type: 'error', detail: data.rule_name })
      } else if (type === 'incident_resolved') {
        t.push(`Incident resolved: ${data.model_name || data.model_slug}`, { type: 'success', detail: data.rule_name })
      } else if (type === 'deployment') {
        t.push(`${data.name || data.slug} deployed ${data.to_version}`, { type: 'info', detail: data.from_version ? `from ${data.from_version}` : undefined })
      }
      pushActivity(msg)
      emitRefresh(msg)
    }

    const connect = () => {
      if (stopped || !getToken()) return
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${window.location.host}/ws/status`)
      ws.onopen = () => {
        attempt = 0
        setConnected(true)
        clearInterval(pingId)
        pingId = setInterval(() => { try { if (ws.readyState === 1) ws.send('ping') } catch { /* noop */ } }, 25000)
      }
      ws.onmessage = (e) => {
        try { handle(JSON.parse(e.data)) } catch { /* pong or non-JSON */ }
      }
      ws.onclose = () => {
        setConnected(false)
        clearInterval(pingId)
        if (stopped) return
        const delay = Math.min(30000, 1000 * 2 ** attempt++)
        retryId = setTimeout(connect, delay)
      }
      ws.onerror = () => { try { ws.close() } catch { /* noop */ } }
    }
    connect()
    return () => {
      stopped = true
      clearInterval(pingId)
      clearTimeout(retryId)
      try { if (ws) ws.close() } catch { /* noop */ }
    }
  }, [])

  return connected
}
