import { ArrowRight, CheckCircle2, MapPin, SlidersHorizontal } from 'lucide-react'
import { SCENARIOS, SCENARIO_BY_ID } from '../../learn/scenarios'
import { DEPT_LABEL } from '../../engine/city'
import { DEPT_COLOR } from '../../lib/theme'
import { useLearn } from '../../store/learn'
import { useSim } from '../../store/sim'
import CustomExperiment from './CustomExperiment'
import ScenarioView from './ScenarioView'

export default function SimulationCenter() {
  const sub = useSim((s) => s.sub)
  const scenario = sub ? SCENARIO_BY_ID.get(sub) : undefined
  return <div className="fp-scroll" key={sub ?? 'home'}>{scenario ? <ScenarioView s={scenario} /> : sub === 'custom' ? <CustomExperiment /> : <Home />}</div>
}

function Home() {
  const setPage = useSim((s) => s.setPage)
  const ran = useLearn((s) => s.scenarios)
  return (
    <div className="fp">
      <header className="sh-top">
        <h1>Simulation center</h1>
        <p>Test what the city does when something goes wrong. Predict the outcome, run the model, and compare the result with an ordinary day.</p>
      </header>
      <section aria-labelledby="sh-g">
        <h2 id="sh-g">Guided scenarios</h2>
        <ul className="sh-list">
          {SCENARIOS.map((s) => (
            <li key={s.id}>
              <button onClick={() => setPage('simulate', s.id)}>
                <span className="sh-h"><b>{s.title}</b><span>{s.level}</span></span>
                <span className="sh-q">{s.question}</span>
                <span className="sh-f">
                  <span className="sh-sys">{s.systems.map((d) => <span key={d}><i style={{ background: DEPT_COLOR[d] }} />{DEPT_LABEL[d].split(' ')[0]}</span>)}</span>
                  {ran[s.id] && <span className="sh-done"><CheckCircle2 size={15} aria-hidden /> Done</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="sh-more" aria-label="Explore freely">
        <button onClick={() => setPage('simulate', 'custom')}>
          <SlidersHorizontal size={20} aria-hidden />
          <span><b>Design your own experiment</b><span>Choose the rain, failures, traffic and closures, then compare up to four runs.</span></span>
          <ArrowRight size={18} aria-hidden />
        </button>
        <button onClick={() => setPage('simlab')}>
          <MapPin size={20} aria-hidden />
          <span><b>Control the live city</b><span>Change the running city and watch the map and the 3D twin respond.</span></span>
          <ArrowRight size={18} aria-hidden />
        </button>
      </section>
    </div>
  )
}
