import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { GLOSSARY } from '../../learn/glossary'
import { LESSON_BY_ID } from '../../learn/lessons'
import { useSim } from '../../store/sim'

export default function Glossary() {
  const setPage = useSim((s) => s.setPage)
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const list = GLOSSARY.filter((t) => `${t.term} ${t.meaning}`.toLowerCase().includes(needle))
  return (
    <div className="fp narrow">
      <button className="link" onClick={() => setPage('learn')}><ArrowLeft size={14} /> Learning center</button>
      <header className="gl-top">
        <h1>Glossary</h1>
        <input type="search" placeholder="Search terms" aria-label="Search terms" value={q} onChange={(e) => setQ(e.target.value)} />
      </header>
      {list.length === 0 ? <p>No term matches "{q}". Try a shorter word.</p> : (
        <dl className="gl">
          {list.map((t) => (
            <div key={t.term}>
              <dt>{t.term}</dt>
              <dd>{t.meaning} {t.lesson && <button className="link" onClick={() => setPage('learn', t.lesson)}>{LESSON_BY_ID.get(t.lesson)!.title}</button>}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
