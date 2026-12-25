import { ArrowRight, BookA, CheckCircle2, Circle, FlaskConical, Presentation } from 'lucide-react'
import { LESSONS, LESSON_BY_ID, MODULES } from '../../learn/lessons'
import { useLearn } from '../../store/learn'
import { useSim } from '../../store/sim'
import { DEPT_COLOR } from '../../lib/theme'
import Glossary from './Glossary'
import LessonView from './LessonView'
import TeacherGuide from './TeacherGuide'

export default function LearningCenter() {
  const sub = useSim((s) => s.sub)
  const lesson = sub ? LESSON_BY_ID.get(sub) : undefined
  return <div className="fp-scroll" key={sub ?? 'home'}>{lesson ? <LessonView lesson={lesson} /> : sub === 'glossary' ? <Glossary /> : sub === 'teachers' ? <TeacherGuide /> : <Home />}</div>
}

function Home() {
  const setPage = useSim((s) => s.setPage)
  const { lessons, last, resetProgress } = useLearn()
  const done = LESSONS.filter((l) => lessons[l.id]?.done).length
  const unfinished = LESSONS.find((l) => !lessons[l.id]?.done)
  // the lesson left open, otherwise the next one not yet finished
  const resume = last && LESSON_BY_ID.has(last) && !lessons[last]?.done ? LESSON_BY_ID.get(last)! : unfinished
  const started = last != null
  return (
    <div className="fp">
      <header className="lh-top">
        <div>
          <h1>Learning center</h1>
          <p>Learn how electricity, water, drainage and roads keep a city running, and what happens when one of them fails. Each lesson has something to try and three questions at the end.</p>
        </div>
        <div className="lh-next">
          <div className="lh-prog">
            <span>{done} of {LESSONS.length} lessons complete</span>
            <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={LESSONS.length} aria-valuenow={done} aria-label="Lessons complete"><div className="bar"><i style={{ width: `${(done / LESSONS.length) * 100}%` }} /></div></div>
          </div>
          {resume
            ? <button className="btn primary big" onClick={() => setPage('learn', resume.id)}>{started ? 'Continue' : 'Start'}: {resume.title} <ArrowRight size={16} /></button>
            : <p className="lh-all"><CheckCircle2 size={16} aria-hidden /> You have finished every lesson.</p>}
        </div>
      </header>
      {MODULES.map((m, i) => (
        <section key={m.id} className="lh-mod" style={{ ['--c' as string]: DEPT_COLOR[m.dept] }}>
          <div className="lh-mod-h">
            <h2><span>{i + 1}</span>{m.title}</h2>
            <p>{m.intro}</p>
          </div>
          <ul>
            {m.lessons.map((l) => {
              const p = lessons[l.id]
              return (
                <li key={l.id}>
                  <button onClick={() => setPage('learn', l.id)}>
                    {p?.done ? <CheckCircle2 size={18} className="ok" aria-label="Completed" /> : <Circle size={18} aria-label="Not completed" />}
                    <span className="lh-l"><b>{l.title}</b><span>{l.summary}</span></span>
                    <span className="lh-m">{p?.done ? `${p.score}/${p.total} first try` : `${l.minutes} min`}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <nav className="lh-more" aria-label="More for learners and teachers">
        <button onClick={() => setPage('simulate')}><FlaskConical size={18} aria-hidden /><span><b>Simulation center</b><span>Test what you learned</span></span></button>
        <button onClick={() => setPage('learn', 'glossary')}><BookA size={18} aria-hidden /><span><b>Glossary</b><span>Words used in the lessons</span></span></button>
        <button onClick={() => setPage('learn', 'teachers')}><Presentation size={18} aria-hidden /><span><b>For teachers</b><span>Six sessions and links to share</span></span></button>
      </nav>
      {started && (
        <p className="lh-reset">Progress is saved in this browser only. <button className="link" onClick={resetProgress}>Clear my progress</button></p>
      )}
    </div>
  )
}
