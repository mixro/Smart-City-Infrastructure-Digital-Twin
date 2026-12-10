import { useSim, useWorld } from '../store/sim'
import { Section, Sparkline, ModeBadge } from './common'
import { activeAlerts } from '../engine/model'
import { DEPT_COLOR, SEVERITY_COLOR, SEVERITY_LABEL } from '../lib/theme'
import { fmtNum, fmtClock } from '../lib/format'
import { ROADS, TRANSFORMERS, DEPT_LABEL, type DataMode, type Dept } from '../engine/city'
import type { Selection } from '../store/sim'

interface Kpi { dept: Dept; label: string; value: number | string; unit: string; dec?: number; mode: DataMode; key?: string; sel?: Selection; tone?: 'ok' | 'warn' | 'alarm'; sub?: string }

export default function Overview() {
  const w = useWorld()
  const history = useSim((s) => s.history)
  const select = useSim((s) => s.select)
  const setPage = useSim((s) => s.setPage)
  const maxTx = Math.max(...TRANSFORMERS.map((t) => w.tx[t.id].loading))
  const energized = TRANSFORMERS.filter((t) => w.tx[t.id].energized).length
  const maxFlood = Math.max(...Object.values(w.flood).map((f) => f.depth))
  const closed = ROADS.filter((s) => w.segs[s.id].level === 'closed').length
  const delay = w.corridor.nowMin - w.corridor.baseMin
  const kpis: Kpi[] = [
    { dept: 'electrical', label: 'Substation SS-01 load', value: w.substation.P, unit: 'MW', dec: 2, mode: 'simulated', key: 'SS-01:P', sel: { kind: 'asset', id: 'SS-01' } },
    { dept: 'electrical', label: 'Highest transformer loading', value: maxTx, unit: '%', dec: 0, mode: 'calculated', tone: maxTx > 95 ? 'alarm' : maxTx > 85 ? 'warn' : 'ok' },
    { dept: 'electrical', label: 'Transformers energized', value: `${energized} / ${TRANSFORMERS.length}`, unit: '', mode: 'simulated', tone: energized < TRANSFORMERS.length ? 'alarm' : 'ok' },
    { dept: 'water', label: 'Reservoir R-01 level', value: w.reservoir.levelPct, unit: '%', dec: 1, mode: 'simulated', key: 'R-01:levelPct', sel: { kind: 'asset', id: 'R-01' }, tone: w.reservoir.levelPct < 20 ? 'warn' : 'ok' },
    { dept: 'water', label: 'Zone B supply pressure', value: w.zones['WZ-B'].pressure, unit: 'kPa', dec: 0, mode: 'calculated', key: 'WZ-B:pressure', sel: { kind: 'asset', id: 'WZ-B' }, tone: w.zones['WZ-B'].pressure < 150 ? 'alarm' : 'ok' },
    { dept: 'water', label: 'PS-01 specific energy', value: w.ps01.kWhPerM3, unit: 'kWh/m³', dec: 3, mode: 'calculated', key: 'PS-01:kWhm3', sel: { kind: 'asset', id: 'PS-01' } },
    { dept: 'drainage', label: 'Rainfall at RG-01', value: w.gauges['RG-01'].value, unit: 'mm/h', dec: 1, mode: 'simulated', key: 'RG-01:intensity', sel: { kind: 'asset', id: 'RG-01' } },
    { dept: 'drainage', label: 'Channel D1 middle reach', value: w.reaches['D1-M'].fill, unit: '% cap.', dec: 0, mode: 'calculated', key: 'D1-M:fill', sel: { kind: 'asset', id: 'D1-M' }, tone: w.reaches['D1-M'].fill >= 100 ? 'alarm' : w.reaches['D1-M'].fill > 80 ? 'warn' : 'ok' },
    { dept: 'drainage', label: 'Deepest surface flooding', value: maxFlood, unit: 'm', dec: 2, mode: 'calculated', key: 'FC-2:depth', tone: maxFlood > 0.3 ? 'alarm' : maxFlood > 0.15 ? 'warn' : 'ok' },
    { dept: 'transport', label: 'Route trip time (Sim Lab)', value: w.corridor.nowMin, unit: 'min', dec: 1, mode: 'calculated', sub: delay > 0.2 ? `+${delay.toFixed(1)} min vs. no-flood baseline` : 'no diversion', tone: delay > 1 ? 'warn' : 'ok' },
    { dept: 'transport', label: 'Counter TC-02 flow', value: w.counters['TC-02']?.flow ?? 0, unit: 'veh/h', dec: 0, mode: 'simulated', key: 'TC-02:flow', sel: { kind: 'asset', id: 'TC-02' } },
    { dept: 'transport', label: 'Road segments impassable', value: closed, unit: '', dec: 0, mode: 'calculated', tone: closed ? 'alarm' : 'ok' },
    { dept: 'environment', label: 'PM2.5 at ENV-01', value: w.env['ENV-01'].pm25, unit: 'µg/m³', dec: 1, mode: 'simulated', key: 'ENV-01:pm25', sel: { kind: 'asset', id: 'ENV-01' }, tone: w.env['ENV-01'].pm25 > 35 ? 'warn' : 'ok' },
    { dept: 'waste', label: 'Bins at or over capacity', value: Object.values(w.waste.bins).filter((b) => b.fill >= 100).length, unit: `of ${Object.keys(w.waste.bins).length}`, dec: 0, mode: 'simulated', tone: Object.values(w.waste.bins).some((b) => b.fill >= 100) ? 'warn' : 'ok' },
    { dept: 'waste', label: 'Collected today (TS-01)', value: w.waste.tonnesToday, unit: 't', dec: 1, mode: 'calculated', key: 'TS-01:tonnes', sel: { kind: 'asset', id: 'TS-01' } },
    { dept: 'buildings', label: 'Hospital supply', value: w.facilities['BLD-HOSP'].supply === 'grid' ? 'Grid' : w.facilities['BLD-HOSP'].supply === 'backup' ? 'Backup gen.' : 'No power', unit: '', mode: 'simulated', key: 'BLD-HOSP:kW', sel: { kind: 'asset', id: 'BLD-HOSP' }, tone: w.facilities['BLD-HOSP'].supply === 'grid' ? 'ok' : 'alarm' },
    { dept: 'buildings', label: 'Facilities without grid power', value: Object.values(w.facilities).filter((f) => f.supply !== 'grid').length, unit: `of ${Object.keys(w.facilities).length}`, dec: 0, mode: 'simulated', tone: Object.values(w.facilities).some((f) => f.supply === 'none') ? 'alarm' : Object.values(w.facilities).some((f) => f.supply !== 'grid') ? 'warn' : 'ok' },
    { dept: 'environment', label: 'Air temperature ENV-02', value: w.env['ENV-02'].temp, unit: '°C', dec: 1, mode: 'simulated', key: 'ENV-02:temp', sel: { kind: 'asset', id: 'ENV-02' } },
  ]
  const alerts = activeAlerts(w).filter((a) => a.severity !== 'info').slice(0, 6)
  return (
    <div className="page">
      <div className="page-h">
        <h2>City overview</h2>
        <p>Demonstration zone · 7 departments · sample assets only</p>
      </div>
      <div className="kpi-grid">
        {kpis.map((k) => (
          <button key={k.label} className={`kpi tone-${k.tone ?? 'none'}`} style={{ ['--c' as string]: DEPT_COLOR[k.dept] }} onClick={() => (k.sel ? select(k.sel) : setPage(k.dept))}>
            <div className="kpi-top"><span className="kpi-dept">{DEPT_LABEL[k.dept]}</span><ModeBadge mode={k.mode} /></div>
            <div className="kpi-l">{k.label}</div>
            <div className="kpi-v">{typeof k.value === 'number' ? fmtNum(k.value, k.dec) : k.value}<small>{k.unit}</small></div>
            {k.sub && <div className="kpi-sub">{k.sub}</div>}
            {k.key && <Sparkline data={history.get(k.key, 180)} color={DEPT_COLOR[k.dept]} />}
          </button>
        ))}
      </div>
      <Section title="Active alarms" right={<button className="link" onClick={() => setPage('alarms')}>View all</button>}>
        {alerts.length === 0 ? <p className="empty">No active alarms. Run a scenario in the Sim Lab to see the alarm workflow.</p> : (
          <ul className="alarm-list">
            {alerts.map((a) => (
              <li key={a.id} onClick={() => select({ kind: a.assetId.startsWith('FC-') ? 'flood' : /^[HV]\d/.test(a.assetId) ? 'road' : 'asset', id: a.assetId })}>
                <span className="sev" style={{ background: SEVERITY_COLOR[a.severity] }}>{SEVERITY_LABEL[a.severity]}</span>
                <span className="al-t">{a.title}<small>{a.assetId} · since {fmtClock(a.raisedAt, false)}</small></span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
