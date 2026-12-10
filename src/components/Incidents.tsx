import { useState } from 'react'
import { X, ClipboardList, Wrench, MapPin, Plus } from 'lucide-react'
import { useSim, useWorld } from '../store/sim'
import { useOps, INCIDENT_FLOW, WO_FLOW, TEAMS, type Priority, type WorkOrder, type Incident } from '../store/ops'
import { Section, StatusChip } from './common'
import { SEVERITY_COLOR, SEVERITY_LABEL } from '../lib/theme'
import { fmtClock, fmtDate } from '../lib/format'
import { kindOf } from '../lib/locate'

const incTone = (s: Incident['status']) => (s === 'Closed' ? 'muted' : s === 'Resolved' ? 'ok' : s === 'Open' || s === 'Reopened' ? 'alarm' : 'warn')
const woTone = (s: WorkOrder['status']) => (s === 'Closed' ? 'muted' : s === 'Completed' ? 'ok' : s === 'Open' ? 'alarm' : 'warn')

export default function IncidentsPage() {
  const ops = useOps()
  const select = useSim((s) => s.select)
  const w = useWorld()
  const [showClosed, setShowClosed] = useState(false)
  const incidents = Object.values(ops.incidents).filter((i) => showClosed || i.status !== 'Closed').sort((a, b) => b.createdAt - a.createdAt)
  const wos = Object.values(ops.workOrders).filter((o) => showClosed || o.status !== 'Closed').sort((a, b) => a.dueAt - b.dueAt)
  return (
    <div className="page">
      <div className="page-h"><h2>Incidents &amp; maintenance</h2><p>Demonstration records for this session · times are simulation time</p></div>
      <div className="row gap">
        <label className="toggle inline"><input type="checkbox" checked={ops.autoFromAlarms} onChange={(e) => ops.setAutoFromAlarms(e.target.checked)} /><span className="sw" />Auto-create from critical alarms</label>
      </div>
      <div className="row gap" style={{ marginTop: 6 }}>
        <label className="lp-row"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Show closed</label>
        <span className="spacer" />
        <button className="link" onClick={() => ops.clearAll()}>Clear demo records</button>
      </div>
      <Section title={`Incidents (${incidents.length})`} right={<ClipboardList size={14} />}>
        {incidents.length === 0 ? <p className="empty">No incidents. Run the heavy rainfall scenario, or report one from an asset panel.</p> : (
          <ul className="alarm-list">
            {incidents.map((i) => (
              <li key={i.id} onClick={() => select({ kind: 'incident', id: i.id })}>
                <span className="sev" style={{ background: SEVERITY_COLOR[i.severity] }}>{SEVERITY_LABEL[i.severity]}</span>
                <span className="al-t">{i.title}<small>{i.id} · {fmtClock(i.createdAt, false)} · {i.team ?? 'unassigned'} · {i.workOrders.length} WO</small></span>
                <StatusChip tone={incTone(i.status)}>{i.status}</StatusChip>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title={`Work orders (${wos.length})`} right={<Wrench size={14} />}>
        {wos.length === 0 ? <p className="empty">No work orders. Create one from an incident or an asset.</p> : (
          <table className="tbl">
            <thead><tr><th>Work order</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>
              {wos.map((o) => (
                <tr key={o.id} onClick={() => select({ kind: 'wo', id: o.id })}>
                  <td><b>{o.id} · {o.priority}</b><small>{o.assetId} · {o.description}</small></td>
                  <td className={`num ${o.status !== 'Closed' && o.status !== 'Completed' && o.dueAt < w.t ? 'overdue' : ''}`}>{fmtClock(o.dueAt, false)}</td>
                  <td><StatusChip tone={woTone(o.status)}>{o.status}</StatusChip></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      <Section title="Workflow">
        <p className="note">Incident: Open → Acknowledged → Assigned → In progress → Resolved → Closed (can be reopened). Work order: Open → Assigned → In progress → Completed (needs completion notes) → Closed. Closing a work order does not mark the asset repaired: condition changes need a separate authorised review.</p>
      </Section>
    </div>
  )
}

export function IncidentPanel({ id }: { id: string }) {
  const ops = useOps()
  const w = useWorld()
  const select = useSim((s) => s.select)
  const inc = ops.incidents[id]
  const [note, setNote] = useState('')
  const [woDesc, setWoDesc] = useState('')
  const [prio, setPrio] = useState<Priority>('P2')
  if (!inc) return <div className="page"><p className="empty">Incident not found.</p></div>
  const next = INCIDENT_FLOW[inc.status]
  return (
    <div className="page asset-panel" style={{ ['--c' as string]: SEVERITY_COLOR[inc.severity] }}>
      <div className="ap-h">
        <div>
          <div className="ap-dept"><i className="dept-dot" />Incident · {inc.category} · {SEVERITY_LABEL[inc.severity]}</div>
          <h2>{inc.title}</h2>
          <code className="ap-id">{inc.id} · reported {fmtDate(inc.createdAt)} {fmtClock(inc.createdAt, false)}</code>
        </div>
        <button className="icon-btn" onClick={() => select(null)} aria-label="Close"><X size={16} /></button>
      </div>
      <div className="ap-meta">
        <div><span>Status</span><StatusChip tone={incTone(inc.status)}>{inc.status}</StatusChip></div>
        <div><span>Team</span><em>{inc.team ?? 'Unassigned'}</em></div>
        <div><span>Source</span><em>{inc.source === 'alarm' ? 'Simulated alarm' : 'Manual report'}</em></div>
        <div><span>Data mode</span><span className="mode mode-simulated">SIMULATED</span></div>
        <div className="full"><span><MapPin size={11} /> Linked assets</span><div className="chips">{inc.assetIds.map((a) => <button key={a} className="rel" onClick={() => select({ kind: kindOf(a), id: a })}>{a}</button>)}</div></div>
      </div>
      <Section title="Workflow">
        <div className="row gap wrap">
          {next.map((s) => <button key={s} className="btn primary" disabled={s === 'Assigned' && !inc.team} onClick={() => ops.setIncidentStatus(id, s, w.t)}>Mark {s.toLowerCase()}</button>)}
          <select value={inc.team ?? ''} onChange={(e) => e.target.value && ops.assignIncident(id, e.target.value, w.t)} aria-label="Assign team">
            <option value="">Assign team…</option>
            {TEAMS.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
        {next.includes('Assigned') && !inc.team && <p className="hint">Assign a team to move to Assigned.</p>}
      </Section>
      <Section title={`Work orders (${inc.workOrders.length})`}>
        {inc.workOrders.map((wid) => { const o = ops.workOrders[wid]; return o && (
          <button key={wid} className="wo-row" onClick={() => select({ kind: 'wo', id: wid })}><b>{wid}</b><span>{o.description}</span><StatusChip tone={woTone(o.status)}>{o.status}</StatusChip></button>
        ) })}
        <div className="new-wo">
          <input placeholder="New work order description" value={woDesc} onChange={(e) => setWoDesc(e.target.value)} />
          <select value={prio} onChange={(e) => setPrio(e.target.value as Priority)} aria-label="Priority">{(['P1', 'P2', 'P3', 'P4'] as const).map((p) => <option key={p}>{p}</option>)}</select>
          <button className="btn" disabled={!woDesc.trim()} onClick={() => { ops.createWorkOrder({ assetId: inc.assetIds[0], incidentId: id, description: woDesc.trim(), priority: prio }, w.t); setWoDesc('') }}><Plus size={13} /> Create</button>
        </div>
      </Section>
      <Section title="Audit timeline">
        <ul className="event-log">{[...inc.log].reverse().map((l, k) => <li key={k} className="nohover"><time>{fmtClock(l.t, false)}</time><i style={{ background: '#64748b' }} /><span className="ev-d" /><span>{l.text}</span></li>)}</ul>
        <div className="new-wo">
          <input placeholder="Add a note" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { ops.addIncidentNote(id, note, w.t); setNote('') } }} />
          <button className="btn" disabled={!note.trim()} onClick={() => { ops.addIncidentNote(id, note, w.t); setNote('') }}>Add</button>
        </div>
      </Section>
    </div>
  )
}

export function WorkOrderPanel({ id }: { id: string }) {
  const ops = useOps()
  const w = useWorld()
  const select = useSim((s) => s.select)
  const o = ops.workOrders[id]
  if (!o) return <div className="page"><p className="empty">Work order not found.</p></div>
  const next = WO_FLOW[o.status]
  const overdue = o.status !== 'Closed' && o.status !== 'Completed' && o.dueAt < w.t
  return (
    <div className="page asset-panel" style={{ ['--c' as string]: '#94a3b8' }}>
      <div className="ap-h">
        <div>
          <div className="ap-dept"><Wrench size={11} /> Work order · priority {o.priority}</div>
          <h2>{o.description}</h2>
          <code className="ap-id">{o.id} · created {fmtClock(o.createdAt, false)}</code>
        </div>
        <button className="icon-btn" onClick={() => select(null)} aria-label="Close"><X size={16} /></button>
      </div>
      <div className="ap-meta">
        <div><span>Status</span><StatusChip tone={woTone(o.status)}>{o.status}</StatusChip></div>
        <div><span>Due</span><em className={overdue ? 'overdue' : ''}>{fmtDate(o.dueAt)} {fmtClock(o.dueAt, false)}{overdue ? ' · overdue' : ''}</em></div>
        <div><span>Asset</span><button className="rel" onClick={() => select({ kind: kindOf(o.assetId), id: o.assetId })}>{o.assetId}</button></div>
        <div><span>Incident</span>{o.incidentId ? <button className="rel" onClick={() => select({ kind: 'incident', id: o.incidentId! })}>{o.incidentId}</button> : <em>None</em>}</div>
        <div className="full"><span>Team</span>
          <select value={o.team ?? ''} onChange={(e) => e.target.value && ops.assignWO(id, e.target.value, w.t)} disabled={o.status === 'Closed'} aria-label="Assign team">
            <option value="">Assign team…</option>{TEAMS.map((t) => <option key={t}>{t}</option>)}
          </select>
        </div>
      </div>
      <Section title="Inspection findings">
        <textarea rows={3} value={o.findings} disabled={o.status === 'Closed'} onChange={(e) => ops.updateWO(id, { findings: e.target.value })} placeholder="What the crew found on site" />
      </Section>
      <Section title="Completion notes">
        <textarea rows={3} value={o.completionNotes} disabled={o.status === 'Closed'} onChange={(e) => ops.updateWO(id, { completionNotes: e.target.value })} placeholder="Required before the work order can be completed" />
      </Section>
      <Section title="Workflow">
        <div className="row gap wrap">
          {next.map((s) => <button key={s} className="btn primary" disabled={(s === 'Assigned' && !o.team) || (s === 'Completed' && !o.completionNotes.trim())} onClick={() => ops.setWOStatus(id, s, w.t)}>Mark {s.toLowerCase()}</button>)}
          {next.length === 0 && <p className="empty">Closed. Asset condition is unchanged until an authorised condition review is recorded on the asset.</p>}
        </div>
      </Section>
      <Section title="Audit timeline">
        <ul className="event-log">{[...o.log].reverse().map((l, k) => <li key={k} className="nohover"><time>{fmtClock(l.t, false)}</time><i style={{ background: '#64748b' }} /><span className="ev-d" /><span>{l.text}</span></li>)}</ul>
      </Section>
    </div>
  )
}
