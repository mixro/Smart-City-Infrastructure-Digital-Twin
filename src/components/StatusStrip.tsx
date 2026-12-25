import { isFullPage, useSim, useWorld } from '../store/sim'
import { activeAlerts, MODEL_VERSION } from '../engine/model'
import { SEVERITY_COLOR } from '../lib/theme'

export default function StatusStrip() {
  const full = useSim((s) => isFullPage(s.page))
  const w = useWorld()
  const basemap = useSim((s) => s.basemap)
  const running = useSim((s) => s.running)
  const speed = useSim((s) => s.speed)
  const al = activeAlerts(w)
  const count = (s: string) => al.filter((a) => a.severity === s).length
  const stale = Object.values(w.gauges).filter((g) => g.stale).length
  return (
    <footer className="status">
      <span className={`st-dot ${running ? 'ok' : 'paused'}`} /> Engine {running ? `running ${speed}×` : 'paused'}
      <span className="sep" />{MODEL_VERSION} · seed {w.seed0}
      <span className="sep" />Data mode: <b className="mode mode-simulated">SIMULATED</b>
      <span className="sep" />Freshness: {stale ? <b style={{ color: 'var(--amber)' }}>{stale} sensor stale</b> : 'all sensors current'}
      {!full && <><span className="sep" />Basemap: {basemap === 'ok' ? '© OpenStreetMap contributors' : basemap === 'loading' ? 'loading…' : 'offline (bundled OpenStreetMap layers only)'}</>}
      <span className="spacer" />
      {(['critical', 'high', 'medium', 'low'] as const).map((s) => (
        <span key={s} className="st-al" title={`${s} alarms`}><i style={{ background: SEVERITY_COLOR[s] }} />{count(s)} {s}</span>
      ))}
    </footer>
  )
}
