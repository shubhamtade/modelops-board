export const dash = '—'

export function fmtMs(v) {
  if (v == null || Number.isNaN(v)) return dash
  const n = Number(v)
  return (n >= 100 ? n.toFixed(0) : n.toFixed(1)) + ' ms'
}
export function fmtPct(v, digits = 2) {
  if (v == null || Number.isNaN(v)) return dash
  return Number(v).toFixed(digits) + '%'
}
export function fmtNum(v, digits = 0) {
  if (v == null || Number.isNaN(v)) return dash
  return Number(v).toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: digits })
}
export function fmtRps(v) {
  if (v == null || Number.isNaN(v)) return dash
  return Number(v).toFixed(v >= 10 ? 1 : 2) + ' rps'
}

export function relTime(iso) {
  if (!iso) return dash
  const diff = (Date.now() - new Date(iso).getTime()) / 1000
  const future = diff < 0
  const s = Math.abs(diff)
  let out
  if (s < 5) return 'just now'
  if (s < 60) out = `${Math.floor(s)} sec`
  else if (s < 3600) out = `${Math.floor(s / 60)} min`
  else if (s < 86400) out = `${Math.floor(s / 3600)} h`
  else out = `${Math.floor(s / 86400)} d`
  return future ? `in ${out}` : `${out} ago`
}
export function localTime(iso) {
  if (!iso) return dash
  return new Date(iso).toLocaleString()
}
export function timeTitle(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.toLocaleString()} (local)\n${d.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}
export function duration(startIso, endIso) {
  if (!startIso) return dash
  const s = Math.max(0, ((endIso ? new Date(endIso) : new Date()) - new Date(startIso)) / 1000)
  if (s < 60) return `${Math.floor(s)}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${Math.floor(s % 60)}s`
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`
}
export function errMsg(e, fallback = 'Something went wrong') {
  const d = e?.response?.data?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map((x) => x.msg || JSON.stringify(x)).join('; ')
  return e?.message || fallback
}
export function slugify(s) {
  return String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}
