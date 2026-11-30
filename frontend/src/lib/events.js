// Tiny event emitter used to trigger refetches on live WebSocket events.
const listeners = new Set()
export function onRefresh(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function emitRefresh(evt) {
  listeners.forEach((fn) => {
    try { fn(evt) } catch (e) { /* ignore */ }
  })
}
