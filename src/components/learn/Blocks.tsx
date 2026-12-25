/** Renders lesson content blocks. */
import { useState } from 'react'
import { ArrowDown, Check, Lightbulb, X } from 'lucide-react'
import type { Block, Question } from '../../learn/types'
import { DEPT_LABEL } from '../../engine/city'
import { hashRandom } from '../../engine/rng'
import { readingsFor } from '../../engine/telemetry'
import { useWorld } from '../../store/sim'
import { DEPT_COLOR } from '../../lib/theme'
import { fmtClock, fmtNum } from '../../lib/format'
import { ModeBadge, QualityBadge } from '../common'
import CalcLab from './CalcLab'

/** Turns S_rated into S with a subscript. */
function Sym({ text }: { text: string }) {
  return <>{text.split(/(_[A-Za-z]+)/).map((s, i) => (s.startsWith('_') ? <sub key={i}>{s.slice(1)}</sub> : s))}</>
}

export function BlockView({ b }: { b: Block }) {
  switch (b.k) {
    case 'p': return <p>{b.text}</p>
    case 'h': return <h3>{b.text}</h3>
    case 'list': return <ul>{b.items.map((t) => <li key={t}>{t}</li>)}</ul>
    case 'key': return <div className="lx-key"><Lightbulb size={18} aria-hidden /><p>{b.text}</p></div>
    case 'formula': return (
      <figure className="lx-formula">
        <div className="lx-expr"><Sym text={b.expr} /></div>
        <dl>{b.where.map(([s, m, u]) => <div key={s}><dt><Sym text={s} /></dt><dd>{m}{u && <> <span>({u})</span></>}</dd></div>)}</dl>
      </figure>
    )
    case 'example': return (
      <div className="lx-example">
        <h4>{b.title}</h4>
        <ol>{b.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </div>
    )
    case 'chain': return (
      <figure className="lx-chain">
        <ol>
          {b.steps.map((s, i) => (
            <li key={s.text} style={{ ['--c' as string]: DEPT_COLOR[s.dept] }}>
              <span className="lx-chain-d">{DEPT_LABEL[s.dept]}</span>{s.text}
              {i < b.steps.length - 1 && <ArrowDown size={14} aria-hidden />}
            </li>
          ))}
        </ol>
        {b.caption && <figcaption>{b.caption}</figcaption>}
      </figure>
    )
    case 'live': return <LiveReadings title={b.title} keys={b.keys} />
    case 'lab': return <CalcLab id={b.id} />
  }
}

function LiveReadings({ title, keys }: { title: string; keys: string[] }) {
  const w = useWorld()
  return (
    <div className="lx-live">
      <h4>{title} <time>{fmtClock(w.t, false)} simulation time</time></h4>
      <dl>
        {keys.map((k) => {
          const [id, p] = k.split(':')
          const r = readingsFor(w, id).find((x) => x.param === p)
          return r && (
            <div key={k}>
              <dt>{id} · {r.label}</dt>
              <dd>{fmtNum(r.value, r.decimals ?? 1)} <small>{r.unit}</small> <ModeBadge mode={r.mode} /> <QualityBadge q={r.quality} /></dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

/** Display order for answers: numbers stay in order, sentences are mixed so the right one has no usual place. */
function optionOrder(q: Question): number[] {
  const idx = q.options.map((_, i) => i)
  if (q.options.every((o) => /^\d/.test(o))) return idx
  const salt = [...q.q].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7)
  return idx.sort((a, b) => hashRandom(a + 1, salt) - hashRandom(b + 1, salt))
}

export function Quiz({ questions, onDone }: { questions: Question[]; onDone: (score: number) => void }) {
  // wrong picks stay visible so the student can try again
  const [tries, setTries] = useState<number[][]>(() => questions.map(() => []))
  const solved = (i: number, t = tries) => t[i].includes(questions[i].answer)
  const pick = (i: number, o: number) => {
    if (solved(i) || tries[i].includes(o)) return
    const next = tries.map((t, j) => (j === i ? [...t, o] : t))
    setTries(next)
    if (questions.every((_, j) => solved(j, next))) onDone(questions.filter((q, j) => next[j][0] === q.answer).length)
  }
  return (
    <ol className="lx-quiz">
      {questions.map((q, i) => (
        <li key={q.q}>
          <p id={`q${i}`}>{q.q}</p>
          <div className="lx-opts" role="group" aria-labelledby={`q${i}`}>
            {optionOrder(q).map((o) => {
              const picked = tries[i].includes(o), right = o === q.answer
              return (
                <button key={o} className={picked ? (right ? 'right' : 'wrong') : ''} disabled={!picked && solved(i)} aria-pressed={picked} onClick={() => pick(i, o)}>
                  {q.options[o]}
                  {picked && (right ? <Check size={16} aria-label="correct" /> : <X size={16} aria-label="not correct" />)}
                </button>
              )
            })}
          </div>
          <div aria-live="polite">
            {solved(i) ? <p className="lx-why">{q.why}</p> : tries[i].length > 0 && <p className="lx-retry">Not quite. Try another answer.</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}
