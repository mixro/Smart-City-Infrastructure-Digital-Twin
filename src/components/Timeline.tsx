import { useMemo, useRef, useState } from 'react'
import { Play, Pause, SkipBack, SkipForward, Radio, History as HistoryIcon } from 'lucide-react'
import { useSim } from '../store/sim'
import { snapshotRange } from '../lib/snapshots'
import { SEVERITY_COLOR } from '../lib/theme'
import { fmtClock } from '../lib/format'

const SPAN_MS = 6 * 3600_000

export default function Timeline() {
  useSim((s) => s.tick)
  const w = useSim((s) => s.world) // the timeline always spans the live clock
  const history = useSim((s) => s.history)
  const select = useSim((s) => s.select)
  const { playbackT, playbackPlaying, startPlayback, setPlaybackPlaying, stepPlayback, exitPlayback, resumeFromPlayback } = useSim()
  const trackRef = useRef<HTMLDivElement>(null)
  const range = snapshotRange()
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
  const onScrub = (e: React.MouseEvent) => {
    if ((e.target as Element).tagName === 'rect') return
    const r = trackRef.current!.getBoundingClientRect()
    const t = t0 + ((e.clientX - r.left) / r.width) * SPAN_MS
    if (range && t >= range[0] - 60000) startPlayback(t)
  }
  return (
    <div className={`timeline ${playbackT != null ? 'is-playback' : ''}`}>
      <div className="tl-label">
        {playbackT == null ? (
          <>
            <span className="live-tag"><Radio size={12} /> LIVE</span>
            <small>Click the timeline to replay recorded states</small>
          </>
        ) : (
          <>
            <span className="pb-tag"><HistoryIcon size={12} /> PLAYBACK {fmtClock(playbackT, false)}</span>
            <div className="pb-ctrl">
              <button onClick={() => stepPlayback(-600)} title="Back 10 min" aria-label="Back 10 minutes"><SkipBack size={13} /></button>
              <button onClick={() => setPlaybackPlaying(!playbackPlaying)} aria-label={playbackPlaying ? 'Pause playback' : 'Play'}>{playbackPlaying ? <Pause size={13} /> : <Play size={13} />}</button>
              <button onClick={() => stepPlayback(600)} title="Forward 10 min" aria-label="Forward 10 minutes"><SkipForward size={13} /></button>
            </div>
            <div className="pb-ctrl wide">
              <button onClick={exitPlayback}>Live</button>
              <button onClick={resumeFromPlayback} title="Rewind the live simulation to this moment and continue from here">Resume here</button>
            </div>
          </>
        )}
      </div>
      <div className="tl-track" ref={trackRef} onClick={onScrub} style={{ cursor: 'crosshair' }}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="tl-svg" role="img" aria-label="Rainfall and event timeline">
          {hours.map((t) => <line key={t} x1={x(t)} x2={x(t)} y1={0} y2={H} style={{ stroke: 'var(--track)' }} />)}
          {area && <polygon points={area} fill="#38bdf833" stroke="#38bdf8" strokeWidth={1} vectorEffect="non-scaling-stroke" />}
          {range && <rect x={0} y={0} width={Math.max(0, x(range[0]))} height={H} style={{ fill: 'var(--tl-past)' }} />}
          {playbackT != null && <line x1={x(playbackT)} x2={x(playbackT)} y1={0} y2={H} style={{ stroke: 'var(--amber)' }} strokeWidth={2} vectorEffect="non-scaling-stroke" />}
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
