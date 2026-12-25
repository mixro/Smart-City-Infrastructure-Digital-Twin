import { useState } from 'react'
import { FileDown } from 'lucide-react'
import type { SeriesKey } from '../../engine/experiment'
import type { RunSet } from '../../store/lab'

export interface ReportInfo { title: string; question: string; prediction?: string; outcome?: string; charts: SeriesKey[] }

/** Student's own words plus the results, saved as a PDF to hand in. */
export default function LabReport({ set, info }: { set: RunSet; info: ReportInfo }) {
  const [name, setName] = useState('')
  const [observed, setObserved] = useState('')
  const [conclusion, setConclusion] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const save = async () => {
    setState('busy')
    try {
      const pdf = await import('../../lib/pdf') // jsPDF is loaded only when a report is made
      pdf.labReportPdf(set.base, set.runs, info, { name: name.trim(), observed: observed.trim(), conclusion: conclusion.trim() })
      setState('idle')
    } catch { setState('failed') }
  }
  return (
    <section className="lr">
      <h2>Lab report</h2>
      <p>Write what you found. The PDF includes your text, the charts and the table of results.</p>
      <label>Name or group<input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" /></label>
      <label>What did you observe?<textarea rows={3} value={observed} onChange={(e) => setObserved(e.target.value)} maxLength={2000} /></label>
      <label>What do you conclude, and what does the model leave out?<textarea rows={3} value={conclusion} onChange={(e) => setConclusion(e.target.value)} maxLength={2000} /></label>
      <button className="btn primary" disabled={state === 'busy'} onClick={save}><FileDown size={15} /> {state === 'busy' ? 'Preparing…' : 'Download PDF'}</button>
      {state === 'failed' && <p role="alert">The PDF could not be made. Check your connection and try again.</p>}
    </section>
  )
}
