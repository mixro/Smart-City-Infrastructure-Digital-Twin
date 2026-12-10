import { useState } from 'react'
import { useSim, useWorld } from '../store/sim'
import { activeAlerts } from '../engine/model'
import { RULES } from '../engine/alerts'
import { Section } from './common'
import { SEVERITY_COLOR, SEVERITY_LABEL, DEPT_COLOR } from '../lib/theme'
import { fmtClock } from '../lib/format'

const selFor = (id: string) => ({ kind: (id.startsWith('FC-') ? 'flood' : /^[HV]\d/.test(id) ? 'road' : 'asset') as 'flood' | 'road' | 'asset', id })

export default function Alarms() {
  const w = useWorld()
  const { select, acknowledge } = useSim()
  const [showRules, setShowRules] = useState(false)
  const alerts = activeAlerts(w)
  const events = [...w.events].reverse().slice(0, 80)
  return (
    <div className="page">
      <div className="page-h"><h2>Alarms &amp; events</h2><p>Threshold rules with hysteresis, evaluated on simulated data</p></div>
      <Section title={`Active alarms (${alerts.length})`}>
        {alerts.length === 0 ? <p className="empty">No active alarms.</p> : (
          <ul className="alarm-list">
            {alerts.map((a) => (
              <li key={a.id} className={a.acknowledged ? 'acked' : ''}>
                <span className="sev" style={{ background: SEVERITY_COLOR[a.severity] }}>{SEVERITY_LABEL[a.severity]}</span>
                <span className="al-t" onClick={() => select(selFor(a.assetId))}>{a.title}<small>{a.assetId} · since {fmtClock(a.raisedAt, false)}{a.unit ? ` · peak ${a.peak.toFixed(2)} ${a.unit}` : ''} · SIMULATED</small></span>
                {a.acknowledged ? <span className="acked-l">ACK</span> : <button className="btn-sm" onClick={() => acknowledge(a.id)}>Acknowledge</button>}
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="Event log" right={<button className="link" onClick={() => setShowRules(!showRules)}>{showRules ? 'Hide' : 'Show'} alert rules</button>}>
        {showRules && (
          <table className="tbl rules">
            <thead><tr><th>Rule</th><th>Raise</th><th>Clear</th><th>Severity</th></tr></thead>
            <tbody>{RULES.map((r) => <tr key={r.id}><td>{r.title}</td><td className="num">{r.direction === 'above' ? '≥' : '≤'} {r.raise} {r.unit}</td><td className="num">{r.direction === 'above' ? '<' : '>'} {r.clear} {r.unit}</td><td><span className="sev" style={{ background: SEVERITY_COLOR[r.severity] }}>{SEVERITY_LABEL[r.severity]}</span></td></tr>)}</tbody>
          </table>
        )}
        <ul className="event-log">
          {events.map((e) => (
            <li key={e.id} onClick={() => e.assetId && select(selFor(e.assetId))}>
              <time>{fmtClock(e.t, false)}</time>
              <i style={{ background: SEVERITY_COLOR[e.severity] }} />
              <span className="ev-d" style={{ color: DEPT_COLOR[e.dept] ?? '#94a3b8' }}>{e.dept}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}
