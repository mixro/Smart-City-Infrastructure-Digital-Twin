import { useState } from 'react'
import { CloudRain, Play, Square, FileText, Zap, Droplets, Car, CheckCircle2, Circle, Construction, MousePointerClick, X } from 'lucide-react'
import { useSim, useWorld } from '../store/sim'
import { MODEL_VERSION, scenarioIntensity } from '../engine/model'
import { FEEDERS, ROAD_BY_ID, ROUTE_POINTS } from '../engine/city'
import { Section } from './common'
import { STEPS, currentRecord } from '../lib/scenarioTracker'
import { DEPT_COLOR } from '../lib/theme'
import { fmtClock } from '../lib/format'

export default function SimLab() {
  const w = useWorld()
  const { startRain, stopRain, setFeederTrip, setPumpFault, setTrafficDemand, setReportOpen, setSpeed, speed, setPage } = useSim()
  const r = w.inputs.rain
  const [peak, setPeak] = useState(r.peakIntensity)
  const [dur, setDur] = useState(r.durationMin)
  const [profile, setProfile] = useState(r.profile)
  const [block, setBlock] = useState(r.blockagePct)
  const rec = currentRecord()
  const elapsed = r.active ? (w.t - r.startedAt) / 60000 : 0
  const raining = r.active && scenarioIntensity(r, w.t) > 0
  const pct = r.active ? Math.min(100, (elapsed / r.durationMin) * 100) : 0
  const totalMm = profile === 'block' ? (peak * dur) / 60 : (peak * dur) / 120

  return (
    <div className="page">
      <div className="page-h"><h2>Live city controls</h2><p>Change the running city and watch the map respond. To compare results side by side, use the <button className="link" onClick={() => setPage('simulate')}>Simulation center</button></p></div>

      <Section title="Heavy rainfall · cross-department impact" right={<CloudRain size={15} color="#60a5fa" />}>
        <div className="form">
          <label>Peak intensity <output>{peak} mm/h</output>
            <input type="range" min={10} max={120} step={5} value={peak} onChange={(e) => setPeak(+e.target.value)} disabled={r.active} />
          </label>
          <label>Duration <output>{dur} min</output>
            <input type="range" min={15} max={180} step={15} value={dur} onChange={(e) => setDur(+e.target.value)} disabled={r.active} />
          </label>
          <label>Drain blockage (assumed) <output>{block} %</output>
            <input type="range" min={0} max={60} step={5} value={block} onChange={(e) => setBlock(+e.target.value)} disabled={r.active} />
          </label>
          <div className="row">
            <span className="lbl">Storm profile</span>
            <div className="seg sm">
              <button className={profile === 'triangular' ? 'on' : ''} onClick={() => setProfile('triangular')} disabled={r.active}>Triangular</button>
              <button className={profile === 'block' ? 'on' : ''} onClick={() => setProfile('block')} disabled={r.active}>Constant</button>
            </div>
          </div>
          <p className="hint">Total depth ≈ {totalMm.toFixed(0)} mm. Defaults show the full cascade; try 25 mm/h to see the network cope.</p>
          <div className="row gap">
            {!r.active ? (
              <button className="btn primary" onClick={() => { startRain({ peakIntensity: peak, durationMin: dur, profile, blockagePct: block }); if (speed < 60) setSpeed(60) }}><Play size={14} /> Start rainfall</button>
            ) : (
              <button className="btn danger" onClick={stopRain}><Square size={13} /> Stop scenario</button>
            )}
            <button className="btn" disabled={!rec} onClick={() => setReportOpen(true)}><FileText size={14} /> Scenario report</button>
          </div>
          {r.active && (
            <div className="progress">
              <div className="bar"><i style={{ width: `${pct}%` }} /></div>
              <span>{raining ? `Raining · ${w.rain.intensity.toFixed(0)} mm/h · ${elapsed.toFixed(0)} / ${r.durationMin} min` : `Rain ended · recession phase · T+${elapsed.toFixed(0)} min`}</span>
            </div>
          )}
        </div>

        <ol className="cascade">
          {STEPS.map((s, i) => {
            const at = rec && rec.startedAt === r.startedAt ? rec.reached[s.id] : undefined
            return (
              <li key={s.id} className={at ? 'done' : ''} style={{ ['--c' as string]: DEPT_COLOR[s.dept] }}>
                {at ? <CheckCircle2 size={15} /> : <Circle size={15} />}
                <span className="cs-n">{i + 1}</span>
                <span className="cs-l">{s.label}</span>
                <time>{at ? `T+${Math.round((at - (rec?.startedAt ?? 0)) / 60000)} min` : ''}</time>
              </li>
            )
          })}
        </ol>
      </Section>

      <Section title="Electrical feeder outage" right={<Zap size={14} color={DEPT_COLOR.electrical} />}>
        <p className="note">Trip a feeder to see which transformers, streetlights and pumps lose supply. Modelled impact only, not a switching instruction.</p>
        <div className="toggles">
          {FEEDERS.map((f) => (
            <label key={f.id} className="toggle">
              <input type="checkbox" checked={w.inputs.feederTrip[f.id]} onChange={(e) => setFeederTrip(f.id, e.target.checked)} />
              <span className="sw" />{f.name}<small>{f.transformers.join(', ')}</small>
            </label>
          ))}
        </div>
      </Section>

      <Section title="Water pump failure" right={<Droplets size={14} color={DEPT_COLOR.water} />}>
        <div className="toggles">
          <label className="toggle"><input type="checkbox" checked={w.inputs.pumpFault['PS-01']} onChange={(e) => setPumpFault('PS-01', e.target.checked)} /><span className="sw" />PS-01 fault<small>Reservoir R-01 drains; zones A and C lose pressure over hours</small></label>
          <label className="toggle"><input type="checkbox" checked={w.inputs.pumpFault['PS-02']} onChange={(e) => setPumpFault('PS-02', e.target.checked)} /><span className="sw" />PS-02 fault<small>Zone B drops to residual gravity pressure</small></label>
        </div>
      </Section>

      <RoadClosure />

      <Section title="Traffic demand" right={<Car size={14} color={DEPT_COLOR.transport} />}>
        <div className="form">
          <label>Demand multiplier <output>{w.inputs.trafficDemand.toFixed(2)}×</output>
            <input type="range" min={0.5} max={1.6} step={0.05} value={w.inputs.trafficDemand} onChange={(e) => setTrafficDemand(+e.target.value)} />
          </label>
        </div>
      </Section>

      <Section title="Assumptions">
        <ul className="bullets small">
          <li>Model {MODEL_VERSION}; seed {w.seed0}; started {fmtClock(w.startT, false)} EAT. Same inputs give the same results.</li>
          <li>Runoff: rational method with sample runoff coefficients; channel routing is a 14-minute first-order lag.</li>
          <li>Transformer TX-04 is isolated in the model when flood depth at its plinth exceeds 0.25 m, and restored 25 min after water recedes below 0.05 m.</li>
          <li>Roads lose capacity linearly from 0.10 m water depth and are impassable at 0.30 m.</li>
        </ul>
      </Section>
    </div>
  )
}

function RoadClosure() {
  const w = useWorld()
  const { pickRoads, setPickRoads, toggleRoadClosure, clearRoadClosures, setRoute, setView, view, select } = useSim()
  const closed = Object.keys(w.inputs.roadClosures)
  const c = w.corridor
  const name = (id: string) => ROUTE_POINTS.find((p) => p.id === id)?.name ?? id
  const delay = c.nowMin - c.baseMin
  const rerouted = c.path.join() !== c.basePath.join()
  return (
    <Section title="Road closure · rerouting" right={<Construction size={14} color={DEPT_COLOR.transport} />}>
      <p className="note">Close road segments and compare the modelled route against a baseline with no closures or flooding. Travel times use the BPR link model with current demand.</p>
      <div className="route-sel">
        <label>From<select value={w.inputs.route.from} onChange={(e) => setRoute(e.target.value, w.inputs.route.to)}>{ROUTE_POINTS.map((p) => <option key={p.id} value={p.id} disabled={p.id === w.inputs.route.to}>{p.name}</option>)}</select></label>
        <label>To<select value={w.inputs.route.to} onChange={(e) => setRoute(w.inputs.route.from, e.target.value)}>{ROUTE_POINTS.map((p) => <option key={p.id} value={p.id} disabled={p.id === w.inputs.route.from}>{p.name}</option>)}</select></label>
      </div>
      <div className="route-cmp">
        <div><span>Baseline</span><b>{isFinite(c.baseMin) ? c.baseMin.toFixed(1) : '—'}<small>min</small></b><em>{c.baseKm.toFixed(1)} km · {c.basePath.length} segments</em></div>
        <div className={delay > 0.3 ? 'worse' : ''}><span>Now</span><b>{isFinite(c.nowMin) ? c.nowMin.toFixed(1) : 'No route'}<small>{isFinite(c.nowMin) ? 'min' : ''}</small></b><em>{c.nowKm.toFixed(1)} km · {c.path.length} segments</em></div>
        <div className={delay > 0.3 ? 'worse' : ''}><span>Impact</span><b>{isFinite(delay) ? `${delay >= 0 ? '+' : ''}${delay.toFixed(1)}` : '∞'}<small>min</small></b><em>{rerouted ? 'diverted route' : 'same route'}</em></div>
      </div>
      <p className="hint">{name(c.from)} → {name(c.to)}. Solid outline is the current route; dotted is the baseline. Red rings mark intersections next to closed roads ({c.affectedNodes.length}).</p>
      <div className="row gap">
        <button className={`btn ${pickRoads ? 'primary' : ''}`} onClick={() => { setPickRoads(!pickRoads); if (!pickRoads && view !== 'map') setView('map') }}><MousePointerClick size={14} /> {pickRoads ? 'Done picking' : 'Pick roads to close'}</button>
        <button className="btn" disabled={!closed.length} onClick={clearRoadClosures}>Reopen all</button>
      </div>
      {closed.length > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          {closed.map((id) => (
            <span key={id} className="rel closed-chip">
              <button onClick={() => select({ kind: 'road', id })} title={ROAD_BY_ID.get(id)?.name}>{id}</button>
              <button onClick={() => toggleRoadClosure(id)} aria-label={`Reopen ${id}`}><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
    </Section>
  )
}
