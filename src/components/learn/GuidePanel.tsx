import { CheckCircle2, X } from 'lucide-react'
import { useGuide } from '../../store/guide'
import { useSim } from '../../store/sim'

/** Current hands-on task, shown above the page beside the map. */
export default function GuidePanel() {
  const { activity: a, step, stop } = useGuide()
  const setPage = useSim((s) => s.setPage)
  if (!a) return null
  const finished = step >= a.steps.length
  const back = () => { stop(); setPage('learn', a.lesson) }
  return (
    <section className="gd" aria-label="Guided task">
      <header>
        <h2>{a.title}</h2>
        <span>{finished ? 'Finished' : `Step ${step + 1} of ${a.steps.length}`}</span>
        <button className="icon-btn" onClick={stop} aria-label="Stop the guided task" title="Stop the guided task"><X size={14} /></button>
      </header>
      <div className="gd-dots" aria-hidden>{a.steps.map((s, i) => <i key={s.do} className={i < step ? 'done' : i === step ? 'now' : ''} />)}</div>
      <div aria-live="polite">
        {step > 0 && <p className="gd-learn"><CheckCircle2 size={15} aria-hidden /><span>{a.steps[step - 1].learn}</span></p>}
        {!finished && <p className="gd-do">{a.steps[step].do}</p>}
      </div>
      {finished && <button className="btn primary" onClick={back}>Back to the lesson</button>}
    </section>
  )
}
