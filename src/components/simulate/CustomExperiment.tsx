import { useRef } from 'react'
import { ArrowLeft, MapPin, Play, X } from 'lucide-react'
import type { SeriesKey } from '../../engine/experiment'
import { FEEDERS } from '../../engine/city'
import type { ExperimentConfig } from '../../engine/experiment'
import { CLOSURES } from '../../learn/scenarios'
import { MAX_RUNS, useLab } from '../../store/lab'
import { useSim } from '../../store/sim'
import LabReport from './LabReport'
import Results from './Results'
import RunBar from './RunBar'

/** Short name built from whatever differs from an ordinary day. */
export function describe(c: ExperimentConfig): string {
  const parts: string[] = []
  if (c.rain.on) parts.push(`${c.rain.peak} mm/h, ${c.rain.durationMin} min${c.rain.profile === 'block' ? ', steady' : ''}, ${c.blockagePct} % blocked`)
  for (const f of c.feeders) parts.push(`${f} out`)
  for (const p of c.pumps) parts.push(`${p} failed`)
  if ((c.feeders.length || c.pumps.length) && c.repairMin != null) parts.push(`fixed in ${c.repairMin / 60} h`)
  if (c.trafficDemand !== 1) parts.push(`${c.trafficDemand} × traffic`)
  for (const x of CLOSURES) if (x.roads.every((r) => c.closedRoads.includes(r))) parts.push(`${x.id === 'lumumba' ? 'Lumumba Street' : 'Jangwani Road'} closed`)
  return parts.join(' · ') || 'No changes'
}

const CHARTS: SeriesKey[] = ['fill', 'flood', 'reservoir', 'pressureB', 'power', 'trip']
const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id))

export default function CustomExperiment() {
  const setPage = useSim((s) => s.setPage)
  const runLive = useSim((s) => s.runLive)
  const { config: c, setConfig, custom, runCustom, removeRun, clearCustom, job } = useLab()
  const locked = !!custom
  const out = useRef<HTMLDivElement>(null)
  const go = async () => {
    const before = useLab.getState().custom
    await runCustom(label)
    // in one column the results are below the form
    if (useLab.getState().custom !== before && window.matchMedia('(max-width: 1100px)').matches) out.current?.scrollIntoView({ behavior: 'smooth' })
  }
  const label = describe(c)
  const runs = custom?.runs ?? []
  const dup = runs.some((r) => r.label === label)
  const full = runs.length >= MAX_RUNS
  const rain = (r: Partial<ExperimentConfig['rain']>) => setConfig({ rain: { ...c.rain, ...r } })
  const faults = c.feeders.length + c.pumps.length > 0
  const hint = label === 'No changes' ? 'Change at least one setting. The ordinary day is always included.' : dup ? 'You already ran these settings. Change one and run again.' : full ? `Remove a run to add another. You can compare ${MAX_RUNS} at a time.` : ''
  return (
    <div className="fp sc">
      <button className="link" onClick={() => setPage('simulate')}><ArrowLeft size={14} /> Simulation center</button>
      <header>
        <h1>Your own experiment</h1>
        <p className="sc-q">Set up the city, run it, then change one thing and run it again.</p>
      </header>
      <div className="cx">
        <div className="cx-form">
          <fieldset disabled={locked}>
            <legend>Clock</legend>
            <div className="cx-row">
              <label>Start at<select value={c.startHour} onChange={(e) => setConfig({ startHour: +e.target.value })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
              <label>Run for<select value={c.hours} onChange={(e) => setConfig({ hours: +e.target.value })}>{[1, 2, 3, 4, 6, 8, 12].map((h) => <option key={h} value={h}>{h} {h === 1 ? 'hour' : 'hours'}</option>)}</select></label>
            </div>
            {locked && <p>Runs are compared on the same clock. Clear the runs to change it.</p>}
          </fieldset>
          <fieldset>
            <legend>Rain and drains</legend>
            <label className="toggle inline neutral"><input type="checkbox" checked={c.rain.on} onChange={(e) => rain({ on: e.target.checked })} /><span className="sw" />A storm starts at the beginning</label>
            {c.rain.on && (
              <div className="form">
                <label>Heaviest rain<output>{c.rain.peak} mm/h</output><input type="range" min={10} max={120} step={5} value={c.rain.peak} onChange={(e) => rain({ peak: +e.target.value })} /></label>
                <label>Duration<output>{c.rain.durationMin} min</output><input type="range" min={15} max={180} step={15} value={c.rain.durationMin} onChange={(e) => rain({ durationMin: +e.target.value })} /></label>
                <label>Drains blocked<output>{c.blockagePct} %</output><input type="range" min={0} max={60} step={5} value={c.blockagePct} onChange={(e) => setConfig({ blockagePct: +e.target.value })} /></label>
                <div className="cx-row"><label>Storm shape<select value={c.rain.profile} onChange={(e) => rain({ profile: e.target.value as 'block' | 'triangular' })}><option value="triangular">Builds up, then fades</option><option value="block">Steady</option></select></label></div>
              </div>
            )}
          </fieldset>
          <fieldset>
            <legend>Failures at the start</legend>
            <div className="cx-checks">
              {FEEDERS.map((f) => <label key={f.id}><input type="checkbox" checked={c.feeders.includes(f.id)} onChange={(e) => setConfig({ feeders: toggle(c.feeders, f.id, e.target.checked) })} />{f.name}</label>)}
              <label><input type="checkbox" checked={c.pumps.includes('PS-01')} onChange={(e) => setConfig({ pumps: toggle(c.pumps, 'PS-01', e.target.checked) })} />Pumping station PS-01, fills the reservoir</label>
              <label><input type="checkbox" checked={c.pumps.includes('PS-02')} onChange={(e) => setConfig({ pumps: toggle(c.pumps, 'PS-02', e.target.checked) })} />Booster PS-02, serves zone B</label>
            </div>
            {faults && <div className="cx-row"><label>Repaired<select value={c.repairMin ?? ''} onChange={(e) => setConfig({ repairMin: e.target.value === '' ? null : +e.target.value })}><option value="">Not during the run</option>{[1, 2, 3, 4, 6].map((h) => <option key={h} value={h * 60}>After {h} {h === 1 ? 'hour' : 'hours'}</option>)}</select></label></div>}
          </fieldset>
          <fieldset>
            <legend>Roads</legend>
            <div className="form"><label>Traffic<output>{c.trafficDemand.toFixed(1)} × normal</output><input type="range" min={0.5} max={2} step={0.1} value={c.trafficDemand} onChange={(e) => setConfig({ trafficDemand: +e.target.value })} /></label></div>
            <div className="cx-checks">
              {CLOSURES.map((x) => <label key={x.id}><input type="checkbox" checked={x.roads.every((r) => c.closedRoads.includes(r))} onChange={(e) => setConfig({ closedRoads: x.roads.reduce((l, r) => toggle(l.filter((q) => q !== r), r, e.target.checked), c.closedRoads) })} />Close {x.name}</label>)}
            </div>
          </fieldset>
          <div className="cx-go">
            {job?.for === 'custom' ? <RunBar what="custom" /> : (
              <button className="btn primary big" disabled={!!hint || job != null} onClick={go}>{runs.length ? 'Run and compare' : 'Run the simulation'} <Play size={16} /></button>
            )}
            {hint && <p>{hint}</p>}
            <button className="link" onClick={() => runLive(c, 'own experiment')}><MapPin size={14} /> Watch these settings on the map</button>
          </div>
        </div>
        <div className="cx-out" ref={out}>
          {custom ? (
            <>
              <ul className="cx-runs">
                {runs.map((r) => <li key={r.id}>{r.label}<button onClick={() => removeRun(r.id)} aria-label={`Remove run ${r.label}`}><X size={14} /></button></li>)}
                <li className="cx-clear"><button className="link" onClick={clearCustom}>Clear all runs</button></li>
              </ul>
              <Results set={custom} charts={CHARTS} />
              <LabReport set={custom} info={{ title: 'Own experiment', question: 'Settings compared with an ordinary day', charts: CHARTS }} />
            </>
          ) : (
            <div className="cx-empty">
              <h2>A good experiment</h2>
              <ol>
                <li>Ask a question, such as "how much rain can the drains take?"</li>
                <li>Write down what you expect.</li>
                <li>Run the simulation.</li>
                <li>Change one setting only, and run again.</li>
                <li>Compare the runs and say what caused the difference.</li>
              </ol>
              <p>Your results appear here, next to an ordinary day.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
