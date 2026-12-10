import { useMemo, useState } from 'react'
import { useSim, useWorld } from '../store/sim'
import { SEVERITY_COLOR } from '../lib/theme'
import { fmtClock } from '../lib/format'

const SPAN_MS = 6 * 3600_000

export default function Timeline() {
  const w = useWorld()
  const history = useSim((s) => s.history)
  const select = useSim((s) => s.select)
  const [hover, setHover] = useState<number | null>(null)
  const t1 = w.t, t0 = t1 - SPAN_MS
  const rain = history.get('RG-01:intensity')
  const W = 1000, H = 56
  const x = (t: number) => ((t - t0) / SPAN_MS) * W
  const area = useMemo(() => {
    const pts = rain.filter(([t]) => t >= t0).map(([t, v]) => `${x(t).toFixed(1)},${(H - Math.min(1, (isFinite(v) ? v : 0) / 100) * (H - 8)).toFixed(1)}`)
    return pts.length ? `${pts[0].split(',')[0]},${H} ${pts.join(' ')} ${pts[pts.length - 1].split(',')[0]},${H}` : ''
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rain.length, t1])
  const events = w.events.filter((e) => e.t >= t0 && e.severity !== 'info').slice(-120)
  const hours: number[] = []
  for (let t = Math.ceil(t0 / 3600_000) * 3600_000; t <= t1; t += 3600_000) hours.push(t)
  const hv = hover != null ? events.find((e) => e.id === hover) : null
  const recent = [...w.events].reverse().slice(0, 4)
  return (
    <div className="timeline">
      <div className="tl-label">Event timeline<small>last 6 h · sim time</small></div>
      <div className="tl-track">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="tl-svg" role="img" aria-label="Rainfall and event timeline">
          {hours.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H} stroke="#1e293b" />)}
          {area && <polygon points={area} fill="#38bdf833" stroke="#38bdf8" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          {events.map((e) => (
            <rect key={e.id} x={x(e.t) - 1.5} y={6} width={3} height={H - 12} rx={1} fill={SEVERITY_COLOR[e.severity]} opacity={hover === e.id ? 1 : 0.8}
              onMouseEnter={() => setHover(e.id)} onMouseLeave={() => setHover(null)} onClick={() => e.assetId && select({ kind: e.assetId.startsWith('FC-') ? 'flood' : /^[HV]\d/.test(e.assetId) ? 'road' : 'asset', id: e.assetId })} style={{ cursor: 'pointer' }} />
          ))}
        </svg>
        <div className="tl-hours">{hours.map((t) => <span key={t} style={{ left: `${(x(t) / W) * 100}%` }}>{fmtClock(t, false)}</span>)}</div>
        {hv && <div className="tl-tip" style={{ left: `${Math.min(80, (x(hv.t) / W) * 100)}%` }}><b>{fmtClock(hv.t, false)}</b> {hv.text}</div>}
      </div>
      <ul className="tl-recent" aria-live="polite">
        {recent.map((e) => (
          <li key={e.id}><i style={{ background: SEVERITY_COLOR[e.severity] }} /><time>{fmtClock(e.t, false)}</time>{e.text}</li>
        ))}
      </ul>
    </div>
  )
}
