import { ArrowLeft, BookOpen, Check, MapPin, Play, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import type { Scenario } from '../../learn/scenarios'
import { LESSON_BY_ID } from '../../learn/lessons'
import { DEPT_LABEL } from '../../engine/city'
import { useLab } from '../../store/lab'
import { useSim } from '../../store/sim'
import LabReport from './LabReport'
import Results from './Results'
import RunBar from './RunBar'

export default function ScenarioView({ s }: { s: Scenario }) {
  const setPage = useSim((x) => x.setPage)
  const runLive = useSim((x) => x.runLive)
  const { predictions, setPrediction, results, runScenario, clearScenario, setConfig, clearCustom, job } = useLab()
  const picked = predictions[s.id]
  const set = results[s.id]
  const answer = set ? s.predict.answer(set.runs.map((r) => r.result), set.base) : null
  const last = s.runs[s.runs.length - 1]
  const tryOwn = () => { clearCustom(); setConfig(structuredClone(last.config)); setPage('simulate', 'custom') }
  return (
    <article className="fp sc">
      <button className="link" onClick={() => setPage('simulate')}><ArrowLeft size={14} /> Simulation center</button>
      <header>
        <h1>{s.title}</h1>
        <p className="sc-q">{s.question}</p>
        <p className="sc-meta">{s.level} · {s.systems.map((d) => DEPT_LABEL[d]).join(', ')}</p>
      </header>
      <div className="sc-top">
        <section>
          <h2>The situation</h2>
          {s.story.map((t) => <p key={t}>{t}</p>)}
          <h3>What will be simulated</h3>
          <ul className="sc-runs">
            <li><b>Ordinary day</b><span>for comparison</span></li>
            {s.runs.map((r) => <li key={r.label}><b>{r.label}</b><span>{r.detail}</span></li>)}
          </ul>
        </section>
        <section className="sc-predict">
          <h2>Predict first</h2>
          <p id="pq">{s.predict.q}</p>
          <div className="lx-opts" role="group" aria-labelledby="pq">
            {s.predict.options.map((o, i) => {
              const state = answer == null ? (picked === i ? 'picked' : '') : i === answer ? 'right' : picked === i ? 'wrong' : ''
              return (
                <button key={o} className={state} aria-pressed={picked === i} disabled={job != null || answer != null} onClick={() => setPrediction(s.id, i)}>
                  {o}{state === 'right' ? <Check size={16} aria-label="what happened" /> : state === 'wrong' ? <X size={16} aria-label="your prediction, not what happened" /> : null}
                </button>
              )
            })}
          </div>
          {answer == null
            ? job?.for === s.id ? <RunBar what={s.id} /> : (
              <button className="btn primary big" disabled={picked == null} onClick={() => runScenario(s.id)}>{picked == null ? 'Choose an answer to run' : 'Run the simulation'} <Play size={16} /></button>
            ) : (
              <div className="sc-verdict" role="status">
                <b>{picked === answer ? 'Your prediction was right.' : 'The model says otherwise.'}</b>
                <p>{s.predict.why}</p>
              </div>
            )}
        </section>
      </div>
      {set && (
        <>
          <h2 className="sc-h">Results</h2>
          <Results set={set} charts={s.charts} />
          <section className="sc-discuss">
            <h2>Discuss</h2>
            <ol>{s.discuss.map((d) => <li key={d}>{d}</li>)}</ol>
          </section>
          <LabReport set={set} info={{ title: s.title, question: `${s.question} ${s.predict.q}`, prediction: s.predict.options[picked], outcome: s.predict.options[answer!], charts: s.charts }} />
          <div className="sc-next">
            <button className="btn" onClick={tryOwn}><SlidersHorizontal size={15} /> Change the settings</button>
            <button className="btn" onClick={() => runLive(last.config, `${s.title} (${last.label})`)}><MapPin size={15} /> Watch "{last.label}" on the map</button>
            <button className="btn" onClick={() => setPage('learn', s.lesson)}><BookOpen size={15} /> Lesson: {LESSON_BY_ID.get(s.lesson)!.title}</button>
            <button className="btn" onClick={() => clearScenario(s.id)}><RotateCcw size={15} /> Start again</button>
          </div>
        </>
      )}
    </article>
  )
}
