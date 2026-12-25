import { useMemo } from 'react'
import { useSim, useWorld, type Page } from '../store/sim'
import { ASSETS, ROADS, DEPT_LABEL, type Dept } from '../engine/city'
import { readingsFor } from '../engine/telemetry'
import { activeAlerts, type World } from '../engine/model'
import { SEVERITY_ORDER } from '../engine/alerts'
import { Section, StatusChip, ModeBadge } from './common'
import EChart, { tsOption } from './EChart'
import { CONGESTION_COLOR, DEPT_COLOR } from '../lib/theme'
import { fmtNum } from '../lib/format'
import type { History } from '../engine/history'

/** First lesson about each system. */
const LESSON: Partial<Record<Dept, string>> = { electrical: 'substation-to-street', water: 'pumps-and-energy', drainage: 'rain-to-runoff', transport: 'congestion', buildings: 'resilience' }

const NOTES: Record<Dept, string> = {
  electrical: 'Loads follow diurnal residential/commercial profiles. Current, loading and top-oil temperature are calculated from simulated load. No switching or protection functions are provided.',
  water: 'Zone-based mass balance: reservoir volume changes with pump inflow minus zone demand. Pressures use a lumped head-loss model, not a pipe network solver.',
  drainage: 'Rational-method runoff per catchment, lagged channel routing, Manning-type depth relation. Overtopping fills flood cells. Illustrative only; not a flood forecast.',
  transport: 'Segment demand from diurnal profiles; speeds from the BPR function. Flooded segments lose capacity; displaced flow loads adjacent roads. Signalised junctions add Webster delay; a signal without power works as an all-way stop. Street geometry is real (OpenStreetMap); flows are not.',
  environment: 'PM2.5 rises with nearby modelled traffic and falls with rain washout. Temperature and humidity follow diurnal curves and respond to rainfall.',
  waste: 'Bins fill with a diurnal generation profile. Vehicles work a 06:00–18:00 shift, drive the road graph using current modelled travel times (so congestion, closures and flooding slow or divert them), collect for 4 minutes per stop and unload at TS-01. Positions are modelled, not GPS.',
  buildings: 'Facility demand follows use-type profiles. Each facility depends on its transformer and water zone: if the transformer is out it runs on a documented backup generator or loses power; low zone pressure degrades water supply. Occupancy and ownership are not inferred.',
}

function charts(dept: Dept, h: History) {
  const g = (k: string) => h.get(k, 360)
  switch (dept) {
    case 'electrical': return [
      { title: 'Substation and feeder load', opt: tsOption([{ name: 'SS-01 P', data: g('SS-01:P'), color: '#f5b942', area: true }, { name: 'F1 I', data: g('SS-01:I_F1'), color: '#94a3b8', yAxisIndex: 1 }, { name: 'F2 I', data: g('SS-01:I_F2'), color: '#f97316', yAxisIndex: 1 }, { name: 'F3 I', data: g('SS-01:I_F3'), color: '#e8c35a', yAxisIndex: 1 }], { unit: 'MW', unit2: 'A' }) },
      { title: 'Transformer loading', opt: tsOption(['TX-03', 'TX-04', 'TX-05', 'TX-08'].map((id, i) => ({ name: id, data: g(`${id}:loading`), color: ['#f5b942', '#ef4444', '#a3e635', '#38bdf8'][i] })), { unit: '%', markLine: 95, markLabel: 'alarm 95 %' }) },
    ]
    case 'water': return [
      { title: 'Reservoir R-01 and pumping', opt: tsOption([{ name: 'R-01 level', data: g('R-01:levelPct'), color: '#38bdf8', area: true }, { name: 'PS-01 flow', data: g('PS-01:flow'), color: '#a78bfa', yAxisIndex: 1, step: true }, { name: 'PS-02 flow', data: g('PS-02:flow'), color: '#f472b6', yAxisIndex: 1 }], { unit: '%', unit2: 'L/s' }) },
      { title: 'Zone pressures', opt: tsOption(['WZ-A', 'WZ-B', 'WZ-C'].map((id, i) => ({ name: id, data: g(`${id}:pressure`), color: ['#38bdf8', '#f472b6', '#22d3ee'][i] })), { unit: 'kPa', markLine: 150, markLabel: 'low 150 kPa' }) },
    ]
    case 'drainage': return [
      { title: 'Rainfall and channel flow', opt: tsOption([{ name: 'RG-01 rain', data: g('RG-01:intensity'), color: '#60a5fa', area: true }, { name: 'D1-M flow', data: g('D1-M:q'), color: '#2dd4bf', yAxisIndex: 1 }, { name: 'D1-S flow', data: g('D1-S:q'), color: '#14b8a6', yAxisIndex: 1 }], { unit: 'mm/h', unit2: 'm³/s' }) },
      { title: 'Surface flood depth', opt: tsOption(['FC-1', 'FC-2', 'FC-3'].map((id, i) => ({ name: id, data: g(`${id}:depth`), color: ['#93c5fd', '#3b82f6', '#1d4ed8'][i], area: i === 1 })), { unit: 'm', min: 0, markLine: 0.3, markLabel: 'impassable 0.3 m' }) },
    ]
    case 'transport': return [
      { title: 'Counted flow', opt: tsOption(['TC-01', 'TC-02', 'TC-03', 'TC-04'].map((id, i) => ({ name: id, data: g(`${id}:flow`), color: ['#a78bfa', '#c4b5fd', '#818cf8', '#e879f9'][i] })), { unit: 'veh/h' }) },
      { title: 'Average speed', opt: tsOption(['TC-01', 'TC-02', 'TC-03'].map((id, i) => ({ name: id, data: g(`${id}:speed`), color: ['#a78bfa', '#c4b5fd', '#818cf8'][i] })), { unit: 'km/h', min: 0 }) },
    ]
    case 'waste': return [
      { title: 'Collection point fill', opt: tsOption(['CP-02', 'CP-04', 'CP-06', 'CP-08'].map((id, i) => ({ name: id, data: g(`${id}:fill`), color: ['#a3e635', '#84cc16', '#65a30d', '#facc15'][i] })), { unit: '%', markLine: 100, markLabel: 'overflow' }) },
      { title: 'Vehicle load and route completion', opt: tsOption([{ name: 'WV-01 load', data: g('WV-01:load'), color: '#a3e635', step: true }, { name: 'WV-02 load', data: g('WV-02:load'), color: '#22d3ee', step: true }, { name: 'WV-01 route %', data: g('WV-01:completion'), color: '#64748b', yAxisIndex: 1, step: true }], { unit: 't', unit2: '%' }) },
    ]
    case 'buildings': return [
      { title: 'Facility electrical demand', opt: tsOption(['BLD-HOSP', 'BLD-GOV', 'BLD-MKT', 'BLD-SCH', 'BLD-TERM'].map((id, i) => ({ name: id.replace('BLD-', ''), data: g(`${id}:kW`), color: ['#f472b6', '#c084fc', '#fb923c', '#facc15', '#38bdf8'][i] })), { unit: 'kW' }) },
      { title: 'Facility water use', opt: tsOption(['BLD-HOSP', 'BLD-MKT', 'BLD-SCH'].map((id, i) => ({ name: id.replace('BLD-', ''), data: g(`${id}:water`), color: ['#f472b6', '#fb923c', '#facc15'][i] })), { unit: 'L/s' }) },
    ]
    case 'environment': return [
      { title: 'PM2.5', opt: tsOption(['ENV-01', 'ENV-02', 'ENV-03'].map((id, i) => ({ name: id, data: g(`${id}:pm25`), color: ['#86efac', '#4ade80', '#bef264'][i] })), { unit: 'µg/m³', markLine: 35, markLabel: 'alert 35' }) },
      { title: 'Temperature and humidity', opt: tsOption([{ name: 'Temp ENV-02', data: g('ENV-02:temp'), color: '#fb923c' }, { name: 'RH ENV-02', data: g('ENV-02:rh'), color: '#38bdf8', yAxisIndex: 1 }], { unit: '°C', unit2: '%' }) },
    ]
  }
}

function assetTone(w: World, id: string, sev: Map<string, number>): ['ok' | 'warn' | 'alarm' | 'off' | 'muted', string] {
  if (w.tx[id] && !w.tx[id].energized) return ['off', 'De-energized']
  if (w.signals[id]?.dark) return ['off', 'Dark (no power)']
  if (w.facilities[id]) { const f = w.facilities[id]; if (f.supply === 'none') return ['off', 'No power']; if (f.supply === 'backup') return ['warn', 'On backup'] }
  if (w.waste.vehicles[id]) { const v = w.waste.vehicles[id]; return v.status === 'blocked' ? ['alarm', 'Blocked'] : v.status === 'idle' ? ['muted', 'Idle'] : ['ok', v.status] }
  if (id === 'PS-02' && !w.ps02.running) return ['off', w.ps02.status]
  if (id === 'PS-01' && !w.ps01.running) return [w.ps01.status === 'stopped' ? 'muted' : 'off', w.ps01.status]
  if (w.gauges[id]?.stale) return ['warn', 'Stale']
  const s = sev.get(id) ?? -1
  if (s >= 3) return ['alarm', 'Alarm']
  if (s === 2) return ['warn', 'Warning']
  return ['ok', 'Normal']
}

export default function DeptPage({ dept }: { dept: Dept }) {
  const w = useWorld()
  const history = useSim((s) => s.history)
  const tick = useSim((s) => s.tick)
  const select = useSim((s) => s.select)
  const setPage = useSim((s) => s.setPage)
  // refresh charts at ~1 Hz
  const chartList = useMemo(() => charts(dept, history) ?? [], [dept, history, Math.floor(tick / 5)])
  const sev = new Map<string, number>()
  for (const a of activeAlerts(w)) sev.set(a.assetId, Math.max(sev.get(a.assetId) ?? -1, SEVERITY_ORDER.indexOf(a.severity)))
  const assets = ASSETS.filter((a) => a.dept === dept)
  return (
    <div className="page">
      <div className="page-h" style={{ ['--c' as string]: DEPT_COLOR[dept] }}>
        <h2><i className="dept-dot" />{DEPT_LABEL[dept]}</h2>
        <p>{assets.length} sample assets · simulated telemetry{LESSON[dept] && <> · <button className="link" onClick={() => setPage('learn', LESSON[dept])}>Learn how it works</button></>}</p>
      </div>
      {chartList.map((c) => (
        <Section key={c.title} title={c.title} right={<ModeBadge mode="simulated" />}>
          <EChart option={c.opt} height={170} />
        </Section>
      ))}
      <Section title="Assets">
        <table className="tbl">
          <thead><tr><th>Asset</th><th>Key value</th><th>Status</th></tr></thead>
          <tbody>
            {assets.map((a) => {
              const r = readingsFor(w, a.id).find((x) => typeof x.value === 'number')
              const [tone, label] = assetTone(w, a.id, sev)
              return (
                <tr key={a.id} onClick={() => select({ kind: 'asset', id: a.id })} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && select({ kind: 'asset', id: a.id })}>
                  <td><b>{a.id}</b><small>{a.type}</small></td>
                  <td className="num">{r ? <>{fmtNum(r.value, r.decimals ?? 1)} <small>{r.unit}</small></> : 'Unavailable'}</td>
                  <td><StatusChip tone={tone}>{label}</StatusChip></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Section>
      {dept === 'transport' && <RoadTable />}
      <Section title="Model notes"><p className="note">{NOTES[dept]}</p></Section>
    </div>
  )
}

function RoadTable() {
  const w = useWorld()
  const select = useSim((s) => s.select)
  const rows = ROADS.filter((s) => s.cls !== 'local').map((s) => ({ s, st: w.segs[s.id] })).sort((a, b) => (b.st.level === 'closed' ? 9 : b.st.vc) - (a.st.level === 'closed' ? 9 : a.st.vc)).slice(0, 10)
  return (
    <Section title="Most congested main-road segments">
      <table className="tbl">
        <thead><tr><th>Segment</th><th>Speed</th><th>v/c</th></tr></thead>
        <tbody>
          {rows.map(({ s, st }) => (
            <tr key={s.id} onClick={() => select({ kind: 'road', id: s.id })}>
              <td><b>{s.id}</b><small>{s.name}</small></td>
              <td className="num">{st.level === 'closed' ? 'Closed' : `${st.speed.toFixed(0)} km/h`}</td>
              <td><span className="vc" style={{ background: CONGESTION_COLOR[st.level] }}>{st.level === 'closed' ? '—' : st.vc.toFixed(2)}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  )
}

export const DEPT_PAGES: Page[] = ['electrical', 'water', 'drainage', 'transport', 'environment']
