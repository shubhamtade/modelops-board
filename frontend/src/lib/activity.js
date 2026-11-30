import { useSyncExternalStore } from 'react'

// Tiny in-memory store of recent live events (WebSocket + seeded open incidents).
const MAX = 20
let live = []
let seeded = []
let snapshot = []
let uid = 0
const subs = new Set()

const rebuild = () => {
  snapshot = [...live, ...seeded].slice(0, MAX)
  subs.forEach((f) => f())
}

/** Convert a WebSocket message into a feed item (or null if unknown). */
function toItem(msg) {
  const { type, data } = msg || {}
  if (!data) return null
  const name = data.name || data.model_name || data.slug || data.model_slug || 'model'
  const base = { id: `e${++uid}`, kind: type, ts: new Date().toISOString(), slug: data.slug || data.model_slug }
  if (type === 'status_change') return { ...base, title: `${name} is now ${data.status}`, detail: data.reason || (data.previous ? `was ${data.previous}` : ''), status: data.status }
  if (type === 'incident_opened') return { ...base, title: `Incident opened · ${name}`, detail: data.rule_name, severity: data.severity }
  if (type === 'incident_resolved') return { ...base, title: `Incident resolved · ${name}`, detail: data.rule_name }
  if (type === 'deployment') return { ...base, title: `${name} deployed ${data.to_version}`, detail: data.from_version ? `from ${data.from_version}` : 'first deployment' }
  return null
}

export function pushActivity(msg) {
  const item = toItem(msg)
  if (!item) return
  live = [item, ...live].slice(0, MAX)
  rebuild()
}

/** Seed with already-open incidents (idempotent; live events stay on top). */
export function seedActivity(incidents = []) {
  seeded = incidents.slice(0, MAX).map((i) => ({
    id: `s-${i.id}`,
    kind: 'incident_opened',
    ts: i.opened_at,
    slug: i.model_slug,
    title: `Incident open · ${i.model_name || i.model_slug}`,
    detail: i.rule_name,
    severity: i.severity,
    seed: true,
  }))
  rebuild()
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f) }
const getSnapshot = () => snapshot

export function useActivity() {
  return useSyncExternalStore(subscribe, getSnapshot)
}
