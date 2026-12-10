import type { ReactNode } from 'react'
import type { DataMode } from '../engine/city'
import type { Quality } from '../engine/telemetry'

const MODE_TEXT: Record<DataMode, string> = { simulated: 'SIM', calculated: 'CALC', verified: 'VERIFIED', live: 'LIVE', unknown: 'UNKNOWN' }
const MODE_TITLE: Record<DataMode, string> = {
  simulated: 'Simulated: generated in your browser for demonstration. Not a measurement.',
  calculated: 'Calculated: derived from simulated inputs with a documented formula.',
  verified: 'Verified: from an authoritative record.',
  live: 'Live: from an authorised operational system.',
  unknown: 'Unknown provenance.',
}

export function ModeBadge({ mode, long = false }: { mode: DataMode; long?: boolean }) {
  return <span className={`mode mode-${mode}`} title={MODE_TITLE[mode]}>{long ? mode.toUpperCase() : MODE_TEXT[mode]}</span>
}

export function QualityBadge({ q }: { q: Quality }) {
  if (q === 'good') return null
  return <span className={`quality q-${q}`} title={`Data quality: ${q}`}>{q.toUpperCase()}</span>
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <header className="section-h"><h3>{title}</h3>{right}</header>
      {children}
    </section>
  )
}

/** Tiny SVG sparkline; cheaper than a chart instance for tiles. */
export function Sparkline({ data, color = '#38bdf8', height = 28, max }: { data: [number, number][]; color?: string; height?: number; max?: number }) {
  const vals = data.map((d) => d[1]).filter((v) => isFinite(v))
  if (vals.length < 2) return <svg height={height} />
  const lo = Math.min(...vals), hi = max ?? Math.max(...vals)
  const span = hi - lo || 1
  const W = 100
  const pts = data.map((d, i) => `${(i / (data.length - 1)) * W},${isFinite(d[1]) ? height - 2 - ((d[1] - lo) / span) * (height - 4) : height}`).join(' ')
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" height={height} width="100%" className="spark" aria-hidden>
      <polyline points={`0,${height} ${pts} ${W},${height}`} fill={color + '22'} stroke="none" />
      <polyline points={pts} fill="none" stroke={color} strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function StatusChip({ tone, children }: { tone: 'ok' | 'warn' | 'alarm' | 'off' | 'muted'; children: ReactNode }) {
  return <span className={`chip chip-${tone}`}><i />{children}</span>
}
