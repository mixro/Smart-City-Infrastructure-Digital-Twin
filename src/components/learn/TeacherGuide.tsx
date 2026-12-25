import { useState } from 'react'
import { ArrowLeft, Check, Link as LinkIcon } from 'lucide-react'
import { LESSON_BY_ID } from '../../learn/lessons'
import { SCENARIO_BY_ID } from '../../learn/scenarios'
import { linkTo } from '../../lib/route'
import { useSim, type Page } from '../../store/sim'

const PLAN: { title: string; time: string; aim: string; lessons: string[]; scenarios: string[]; close: string }[] = [
  { title: 'Session 1: The connected city', time: '60 min', aim: 'Students explain how one failure spreads.', lessons: ['digital-twin', 'connected-systems'], scenarios: ['morning-storm'], close: 'Each group draws the cascade as a chain and marks where they would break it.' },
  { title: 'Session 2: Water in the streets', time: '80 min', aim: 'Students calculate runoff and test drain cleaning.', lessons: ['rain-to-runoff', 'when-drains-overflow'], scenarios: ['blocked-drains'], close: 'Groups design their own experiment to find the heaviest storm that clean drains can carry.' },
  { title: 'Session 3: Keeping the lights on', time: '80 min', aim: 'Students trace a power supply and compare outages.', lessons: ['substation-to-street', 'transformer-loading'], scenarios: ['evening-blackout'], close: 'Debate: which feeder should the repair team visit first?' },
  { title: 'Session 4: Water supply', time: '80 min', aim: 'Students use a water balance to plan a repair.', lessons: ['pumps-and-energy', 'tanks-and-pressure'], scenarios: ['pump-failure'], close: 'Each group states the lowest safe reservoir level at 05:00 and defends it.' },
  { title: 'Session 5: Traffic', time: '80 min', aim: 'Students explain sudden congestion and critical roads.', lessons: ['congestion', 'traffic-signals'], scenarios: ['critical-road', 'rush-hour-growth'], close: 'Students name a critical road in their own town and suggest an alternative route.' },
  { title: 'Session 6: Designing for failure', time: '90 min', aim: 'Students recommend one improvement and support it with evidence.', lessons: ['alarms', 'resilience'], scenarios: ['double-trouble'], close: 'Each group presents a lab report with a recommendation and the limits of the model.' },
]

function CopyLink({ page, sub, label }: { page: Page; sub: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const setPage = useSim((s) => s.setPage)
  const copy = async () => {
    try { await navigator.clipboard.writeText(linkTo(page, sub)); setState('copied') } catch { setState('failed') }
    setTimeout(() => setState('idle'), 2500)
  }
  return (
    <li>
      <button className="link" onClick={() => setPage(page, sub)}>{label}</button>
      <button className="tg-copy" onClick={copy} aria-label={`Copy link to ${label}`}>{state === 'copied' ? <><Check size={14} /> Copied</> : state === 'failed' ? 'Copy blocked by browser' : <><LinkIcon size={14} /> Copy link</>}</button>
    </li>
  )
}

export default function TeacherGuide() {
  const setPage = useSim((s) => s.setPage)
  return (
    <div className="fp narrow tg">
      <button className="link" onClick={() => setPage('learn')}><ArrowLeft size={14} /> Learning center</button>
      <h1>For teachers</h1>
      <p className="tg-lead">Six ready sessions that combine lessons with a simulation. Use them in order, or pick one.</p>
      {PLAN.map((p) => (
        <section key={p.title}>
          <header><h2>{p.title}</h2><span>{p.time}</span></header>
          <p>{p.aim}</p>
          <ul>
            {p.lessons.map((id) => <CopyLink key={id} page="learn" sub={id} label={LESSON_BY_ID.get(id)!.title} />)}
            {p.scenarios.map((id) => <CopyLink key={id} page="simulate" sub={id} label={`Scenario: ${SCENARIO_BY_ID.get(id)!.title}`} />)}
          </ul>
          <p><b>To finish.</b> {p.close}</p>
        </section>
      ))}
      <section>
        <h2>Good to know</h2>
        <ul className="tg-notes">
          <li>Simulation results are identical on every device for the same settings, so you can check answers against your own run.</li>
          <li>Students choose a prediction before a scenario runs. Ask them to write down their reason too.</li>
          <li>After each run, students can write a conclusion and download a lab report as a PDF to hand in.</li>
          <li>Progress is stored in each student's browser. There are no accounts, and you cannot see their progress from here.</li>
          <li>Equipment, loads and all readings are invented for teaching. The Sources page lists what is real.</li>
        </ul>
      </section>
    </div>
  )
}
