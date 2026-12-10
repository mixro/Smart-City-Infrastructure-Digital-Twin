import type { CongestionLevel } from '../engine/engineering'
import type { Severity } from '../engine/alerts'

export const DEPT_COLOR: Record<string, string> = {
  electrical: '#f5b942',
  water: '#38bdf8',
  drainage: '#2dd4bf',
  transport: '#a78bfa',
  environment: '#86efac',
  waste: '#a3e635',
  buildings: '#f472b6',
  system: '#94a3b8',
}
export const CONGESTION_COLOR: Record<CongestionLevel, string> = {
  free: '#22c55e', moderate: '#eab308', heavy: '#f97316', severe: '#ef4444', closed: '#be123c',
}
export const SEVERITY_COLOR: Record<Severity, string> = {
  info: '#64748b', low: '#38bdf8', medium: '#eab308', high: '#f97316', critical: '#ef4444',
}
export const SEVERITY_LABEL: Record<Severity, string> = {
  info: 'Info', low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical',
}

/** Blue → amber → red ramp for a 0..1+ fill ratio. */
export function fillColor(f: number): string {
  if (f < 0.6) return '#2dd4bf'
  if (f < 0.8) return '#facc15'
  if (f < 1) return '#fb923c'
  return '#ef4444'
}
