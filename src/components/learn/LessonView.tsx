import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, FlaskConical, MapPin } from 'lucide-react'
import { LESSONS, moduleOf } from '../../learn/lessons'
import { ACTIVITIES } from '../../learn/activities'
import { SCENARIOS } from '../../learn/scenarios'
import { useGuide } from '../../store/guide'
import type { Lesson } from '../../learn/types'
import { useLearn } from '../../store/learn'
import { useSim } from '../../store/sim'
import { DEPT_COLOR } from '../../lib/theme'
import { BlockView, Quiz } from './Blocks'

export default function LessonView({ lesson }: { lesson: Lesson }) {
  const setPage = useSim((s) => s.setPage)
  const { opened, complete, lessons } = useLearn()
  const [score, setScore] = useState<number | null>(null)
  useEffect(() => { opened(lesson.id) }, [lesson.id, opened])
  const i = LESSONS.indexOf(lesson)
  const prev = LESSONS[i - 1], next = LESSONS[i + 1]
  const mod = moduleOf(lesson.id)
  const activities = ACTIVITIES.filter((a) => a.lesson === lesson.id)
  const scenarios = SCENARIOS.filter((s) => s.lesson === lesson.id)
  return (
    <div className="lx" style={{ ['--c' as string]: DEPT_COLOR[mod.dept] }}>
      <nav className="lx-side" aria-label="Lessons in this module">
        <button className="link" onClick={() => setPage('learn')}><ArrowLeft size={14} /> All lessons</button>
        <h2>{mod.title}</h2>
        <ol>
          {mod.lessons.map((l) => (
            <li key={l.id}>
              <button className={l.id === lesson.id ? 'on' : ''} aria-current={l.id === lesson.id ? 'page' : undefined} onClick={() => setPage('learn', l.id)}>
                {l.title}{lessons[l.id]?.done && <CheckCircle2 size={14} aria-label="completed" />}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <article className="lx-body">
        <header>
          <p className="lx-meta">Lesson {i + 1} of {LESSONS.length} <Clock size={13} aria-hidden /> {lesson.minutes} min</p>
          <h1>{lesson.title}</h1>
          <div className="lx-goals">
            <h2>After this lesson you can</h2>
            <ul>{lesson.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
          </div>
        </header>
        {lesson.blocks.map((b, k) => <BlockView key={k} b={b} />)}
        {activities.length + scenarios.length > 0 && (
          <section className="lx-try">
            <h2>Try it on the city</h2>
            {activities.map((a) => <button key={a.id} onClick={() => useGuide.getState().start(a.id)}><MapPin size={18} aria-hidden /><span><b>{a.title}</b><span>{a.intro}</span></span><ArrowRight size={16} aria-hidden /></button>)}
            {scenarios.map((s) => <button key={s.id} onClick={() => setPage('simulate', s.id)}><FlaskConical size={18} aria-hidden /><span><b>Scenario: {s.title}</b><span>{s.question}</span></span><ArrowRight size={16} aria-hidden /></button>)}
          </section>
        )}
        <section className="lx-check">
          <h2>Check your understanding</h2>
          <Quiz questions={lesson.quiz} onDone={(s) => { setScore(s); complete(lesson.id, s, lesson.quiz.length) }} />
          {score != null && (
            <div className="lx-done" role="status">
              <CheckCircle2 size={20} aria-hidden />
              <p><b>Lesson complete.</b> You got {score} of {lesson.quiz.length} right at the first try.</p>
            </div>
          )}
        </section>
        <footer className="lx-foot">
          {prev ? <button className="btn" onClick={() => setPage('learn', prev.id)}><ArrowLeft size={15} /> {prev.title}</button> : <span />}
          {next ? <button className="btn primary" onClick={() => setPage('learn', next.id)}>{next.title} <ArrowRight size={15} /></button>
            : <button className="btn primary" onClick={() => setPage('learn')}>Back to all lessons</button>}
        </footer>
      </article>
    </div>
  )
}
