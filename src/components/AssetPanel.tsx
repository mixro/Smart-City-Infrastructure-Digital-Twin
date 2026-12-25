import { useMemo, useState } from 'react'
import { useOps, type Condition, type Priority } from '../store/ops'
import { X, MapPin, Link2, FlaskConical, Wrench, ShieldAlert, Construction } from 'lucide-react'
import { useSim, useWorld, type Selection } from '../store/sim'
import { ASSET_BY_ID, DEPT_LABEL, FLOOD_CELLS, HW_LABEL, ROAD_BY_ID, ROADS, roadMid, type Attr, type Dept } from '../engine/city'
import { readingsFor } from '../engine/telemetry'
import { activeAlerts } from '../engine/model'
import { toLngLat, polygonArea } from '../engine/geo'
import { ModeBadge, QualityBadge, Section, StatusChip } from './common'
import EChart, { tsOption } from './EChart'
import { DEPT_COLOR, SEVERITY_COLOR, SEVERITY_LABEL } from '../lib/theme'
import { fmtAgo, fmtClock, fmtNum } from '../lib/format'

interface Info { id: string; name: string; type: string; dept: Dept; pos: [number, number]; attrs: Attr[]; related: string[]; description: string }

function infoFor(sel: NonNullable<Selection>): Info | null {
  if (sel.kind === 'asset') {
    const a = ASSET_BY_ID.get(sel.id)
    return a ? { ...a, pos: a.pos as [number, number] } : null
  }
  if (sel.kind === 'road') {
    const r = ROAD_BY_ID.get(sel.id)
    if (!r) return null
    return {
      id: r.id, name: r.name, type: `${HW_LABEL[r.hw]} · ${r.cls}`, dept: 'transport', pos: roadMid(r),
      attrs: [{ label: 'Length', value: Math.round(r.length), unit: 'm' }, { label: 'Traffic', value: r.oneway ? 'One-way' : 'Two-way' }, { label: 'Lanes (assumed)', value: r.lanes }, { label: 'Design capacity (sample)', value: r.capacity, unit: 'veh/h' }, { label: 'Free-flow speed', value: r.freeSpeed, unit: 'km/h' }, { label: 'In flood-prone cell', value: r.floodCell ?? 'No' }],
      related: r.floodCell ? [r.floodCell] : [], description: 'Real street geometry from OpenStreetMap. Lanes, capacity, speeds and flows are assumed or modelled, not measured.',
    }
  }
  const f = FLOOD_CELLS.find((x) => x.id === sel.id)
  if (!f) return null
  return {
    id: f.id, name: f.name, type: 'Flood-prone cell (illustrative)', dept: 'drainage', pos: f.center,
    attrs: [{ label: 'Mapped area', value: Math.round(polygonArea(f.poly)), unit: 'm²' }, { label: 'Effective storage area (sample)', value: f.storageArea, unit: 'm²' }, { label: 'Roads crossing', value: ROADS.filter((r) => r.floodCell === f.id).length }],
    related: ROADS.filter((r) => r.floodCell === f.id).map((r) => r.id), description: 'Low-lying area that receives channel overtopping in the model. Not based on surveyed terrain.',
  }
}

const SIMS: Record<string, { label: string; page: 'simlab' }[]> = {
  electrical: [{ label: 'Feeder outage impact', page: 'simlab' }],
  water: [{ label: 'Pump failure', page: 'simlab' }],
  drainage: [{ label: 'Heavy rainfall', page: 'simlab' }],
  transport: [{ label: 'Road closure & rerouting', page: 'simlab' }, { label: 'Heavy rainfall (road accessibility)', page: 'simlab' }],
  environment: [],
  waste: [{ label: 'Heavy rainfall (route disruption)', page: 'simlab' }, { label: 'Road closure (route disruption)', page: 'simlab' }],
  buildings: [{ label: 'Feeder outage impact', page: 'simlab' }],
}

export default function AssetPanel({ sel }: { sel: NonNullable<Selection> }) {
  const w = useWorld()
  const { select, history, focusParam, setFocusParam, setPage, tick, toggleRoadClosure } = useSim()
  const info = infoFor(sel)
  const ops = useOps()
  const [woDesc, setWoDesc] = useState('')
  const [prio, setPrio] = useState<Priority>('P3')
  const readings = info ? readingsFor(w, info.id) : []
  const numeric = readings.filter((r) => typeof r.value === 'number' || r.value === null)
  const focus = focusParam && numeric.some((r) => r.param === focusParam) ? focusParam : numeric[0]?.param
  const focusR = readings.find((r) => r.param === focus)
  const chartOpt = useMemo(() => (info && focusR ? tsOption([{ name: focusR.label, data: history.get(`${info.id}:${focus}`, 360), color: DEPT_COLOR[info.dept], area: true }], { unit: focusR.unit }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [info?.id, focus, history, Math.floor(tick / 5)])
  if (!info) return <div className="page"><p className="empty">Asset not found.</p></div>
  const alerts = activeAlerts(w).filter((a) => a.assetId === info.id)
  const [lng, lat] = toLngLat(info.pos)
  const status = readings.find((r) => r.param === 'status')
  const opStatus = status ? String(status.value) : alerts.some((a) => a.severity === 'critical' || a.severity === 'high') ? 'Alarm' : w.gauges[info.id]?.stale ? 'Communications lost' : 'In service'
  const tone = /de-energized|fault|no supply|alarm/i.test(opStatus) ? 'alarm' : /stopped|lost/i.test(opStatus) ? 'warn' : 'ok'
  const goRelated = (id: string) => select(id.startsWith('FC-') ? { kind: 'flood', id } : ROAD_BY_ID.has(id) ? { kind: 'road', id } : ASSET_BY_ID.has(id) ? { kind: 'asset', id } : null)
  return (
    <div className="page asset-panel" style={{ ['--c' as string]: DEPT_COLOR[info.dept] }}>
      <div className="ap-h">
        <div>
          <div className="ap-dept"><i className="dept-dot" />{DEPT_LABEL[info.dept]} · {info.type}</div>
          <h2>{info.name}</h2>
          <code className="ap-id">{info.id}</code>
        </div>
        <button className="icon-btn" onClick={() => select(null)} aria-label="Close asset panel"><X size={16} /></button>
      </div>

      <div className="ap-meta">
        <div><span>Operational status</span><StatusChip tone={tone}>{opStatus}</StatusChip></div>
        <div><span>Condition</span><em>{ops.conditions[info.id] ? <>{ops.conditions[info.id].value} <small className="dim">· reviewed {fmtClock(ops.conditions[info.id].t, false)}</small></> : 'Not assessed (no inspection record)'}</em></div>
        <div><span>Data mode</span><ModeBadge mode="simulated" long /></div>
        <div><span>Source</span><em>Sample inventory + SIM-ENGINE</em></div>
        <div className="full"><span><MapPin size={11} /> Location</span><em>{lat.toFixed(5)}, {lng.toFixed(5)} · <b className="acc">Schematic: not surveyed</b></em></div>
      </div>

      {alerts.length > 0 && (
        <Section title="Active alarms" right={<ShieldAlert size={14} color="#f87171" />}>
          <ul className="alarm-list compact">
            {alerts.map((a) => <li key={a.id}><span className="sev" style={{ background: SEVERITY_COLOR[a.severity] }}>{SEVERITY_LABEL[a.severity]}</span><span className="al-t">{a.title}<small>since {fmtClock(a.raisedAt, false)}</small></span></li>)}
          </ul>
        </Section>
      )}

      <Section title="Telemetry" right={<span className="hint">click a value to chart it</span>}>
        <div className="readings">
          {readings.map((r) => (
            <button key={r.key} className={`reading ${r.param === focus ? 'on' : ''}`} onClick={() => typeof r.value !== 'string' && setFocusParam(r.param)} title={r.formula ? `Formula: ${r.formula}` : undefined}>
              <div className="rd-l">{r.label}</div>
              <div className="rd-v">{typeof r.value === 'string' ? <span className="rd-s">{r.value}</span> : <>{fmtNum(r.value, r.decimals ?? 1)}<small>{r.unit}</small></>}</div>
              <div className="rd-m"><ModeBadge mode={r.mode} /><QualityBadge q={r.quality} /><span>{r.quality === 'stale' ? `last ${fmtAgo(w.t - r.observedAt)}` : fmtClock(r.observedAt)}</span></div>
            </button>
          ))}
          {readings.length === 0 && <p className="empty">No telemetry is defined for this asset.</p>}
        </div>
        {chartOpt && <EChart option={chartOpt} height={150} />}
        {focusR?.formula && <p className="formula">ƒ {focusR.formula} · model {focusR.model}</p>}
      </Section>

      <Section title="Engineering attributes" right={<span className="mode mode-unknown" title="Sample attributes, not verified records">SAMPLE</span>}>
        <dl className="attrs">
          {info.attrs.map((a) => <div key={a.label}><dt>{a.label}</dt><dd>{typeof a.value === 'number' ? a.value.toLocaleString() : a.value}{a.unit ? ` ${a.unit}` : ''}</dd></div>)}
        </dl>
        <p className="note">{info.description}</p>
      </Section>

      {info.related.length > 0 && (
        <Section title="Related assets" right={<Link2 size={13} />}>
          <div className="chips">{info.related.map((r) => <button key={r} className="rel" onClick={() => goRelated(r)}>{r}</button>)}</div>
        </Section>
      )}

      {sel.kind === 'road' && (
        <Section title="Road closure scenario" right={<Construction size={13} />}>
          <button className={`btn ${w.inputs.roadClosures[info.id] ? '' : 'danger'}`} onClick={() => toggleRoadClosure(info.id)}>
            {w.inputs.roadClosures[info.id] ? 'Reopen this road' : 'Close this road (scenario)'}
          </button>
          <p className="note">Closures are scenario inputs only. Traffic reroutes in the model; see the route comparison in the live city controls.</p>
        </Section>
      )}

      <Section title="Available simulations" right={<FlaskConical size={13} />}>
        {(SIMS[info.dept] ?? []).length ? <div className="chips">{SIMS[info.dept].map((s) => <button key={s.label} className="rel" onClick={() => setPage(s.page)}>{s.label} →</button>)}</div> : <p className="empty">None configured for this asset type.</p>}
      </Section>

      <Section title="Incidents & maintenance" right={<Wrench size={13} />}>
        {(() => {
          const incs = Object.values(ops.incidents).filter((i) => i.assetIds.includes(info.id))
          const wos = Object.values(ops.workOrders).filter((o) => o.assetId === info.id)
          return (
            <>
              {incs.map((i) => <button key={i.id} className="wo-row" onClick={() => select({ kind: 'incident', id: i.id })}><b>{i.id}</b><span>{i.title}</span><StatusChip tone={i.status === 'Closed' ? 'muted' : 'warn'}>{i.status}</StatusChip></button>)}
              {wos.map((o) => <button key={o.id} className="wo-row" onClick={() => select({ kind: 'wo', id: o.id })}><b>{o.id}</b><span>{o.description}</span><StatusChip tone={o.status === 'Closed' ? 'muted' : o.status === 'Completed' ? 'ok' : 'warn'}>{o.status}</StatusChip></button>)}
              {!incs.length && !wos.length && <p className="empty">No incidents or work orders for this asset yet.</p>}
            </>
          )
        })()}
        <div className="row gap wrap" style={{ marginTop: 8 }}>
          <button className="btn" onClick={() => {
            const id = ops.createIncident({ title: `Reported issue at ${info.id}`, description: 'Manual report (demo).', category: info.dept === 'electrical' || info.dept === 'buildings' ? 'power' : info.dept === 'water' ? 'water' : info.dept === 'drainage' ? 'flooding' : info.dept === 'transport' ? 'traffic' : 'environment', severity: 'medium', assetIds: [info.id], pos: info.pos, createdAt: w.t, source: 'manual' }, w.t)
            select({ kind: 'incident', id })
          }}><ShieldAlert size={13} /> Report incident</button>
        </div>
        <div className="new-wo">
          <input placeholder="New work order for this asset" value={woDesc} onChange={(e) => setWoDesc(e.target.value)} />
          <select value={prio} onChange={(e) => setPrio(e.target.value as Priority)} aria-label="Priority">{(['P1', 'P2', 'P3', 'P4'] as const).map((p) => <option key={p}>{p}</option>)}</select>
          <button className="btn" disabled={!woDesc.trim()} onClick={() => { ops.createWorkOrder({ assetId: info.id, incidentId: null, description: woDesc.trim(), priority: prio }, w.t); setWoDesc('') }}>Create</button>
        </div>
        <div className="cond-row">
          <span>Authorised condition review</span>
          <select value="" onChange={(e) => e.target.value && ops.recordCondition(info.id, e.target.value as Condition, 'Recorded in demo', w.t)} aria-label="Record condition">
            <option value="">Record condition…</option>{(['Good', 'Fair', 'Poor', 'Critical'] as const).map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </Section>
    </div>
  )
}
