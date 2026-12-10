import { TZ_OFFSET_H } from '../engine/model'

export function fmtClock(t: number, seconds = true): string {
  const d = new Date(t + TZ_OFFSET_H * 3600_000)
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  const ss = String(d.getUTCSeconds()).padStart(2, '0')
  return seconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`
}
export function fmtDate(t: number): string {
  const d = new Date(t + TZ_OFFSET_H * 3600_000)
  return d.toLocaleDateString('en-GB', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })
}
export function fmtNum(v: number | string | null | undefined, decimals = 1): string {
  if (v == null) return 'Unavailable'
  if (typeof v === 'string') return v
  if (!isFinite(v)) return '—'
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}
export function fmtAgo(ms: number): string {
  const s = Math.round(ms / 1000)
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  return `${(m / 60).toFixed(1)} h ago`
}
