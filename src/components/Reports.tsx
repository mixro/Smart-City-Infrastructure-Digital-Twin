import { useState } from 'react'
import { FileDown, CloudRain, Building2, ShieldCheck } from 'lucide-react'
import { useSim, useWorld } from '../store/sim'
import { currentRecord } from '../lib/scenarioTracker'
import { Section } from './common'

type Kind = 'rain' | 'overview' | 'quality'

export async function generatePdf(kind: Kind) {
  const pdf = await import('../lib/pdf') // jsPDF is loaded only when a report is generated
  const { world, history } = useSim.getState()
  if (kind === 'rain') pdf.rainfallReportPdf(world, history)
  if (kind === 'overview') pdf.overviewReportPdf(world, history)
  if (kind === 'quality') pdf.dataQualityReportPdf(world, history)
}

const REPORTS: { kind: Kind; title: string; desc: string; icon: typeof FileDown }[] = [
  { kind: 'overview', title: 'City infrastructure overview', desc: 'Asset inventory with current readings, load and reservoir trends, active alarms, incidents and work orders.', icon: Building2 },
  { kind: 'rain', title: 'Heavy rainfall scenario', desc: 'Scenario inputs, peak results, rainfall/flow and flood-depth charts, cross-department cascade, methods.', icon: CloudRain },
  { kind: 'quality', title: 'Data quality and source coverage', desc: 'Source register, telemetry quality flags (stale/suspect), freshness thresholds and history retained.', icon: ShieldCheck },
]

export default function Reports() {
  useWorld()
  const [busy, setBusy] = useState<Kind | null>(null)
  const hasRain = !!currentRecord()
  return (
    <div className="page">
      <div className="page-h"><h2>Reports</h2><p>PDF exports generated in your browser · every page marked SIMULATED</p></div>
      {REPORTS.map((r) => {
        const disabled = r.kind === 'rain' && !hasRain
        return (
          <Section key={r.kind} title={r.title} right={<r.icon size={14} />}>
            <p className="note">{r.desc}</p>
            <button className="btn primary" style={{ marginTop: 8 }} disabled={disabled || busy !== null} onClick={async () => { setBusy(r.kind); try { await generatePdf(r.kind) } finally { setBusy(null) } }}>
              <FileDown size={14} /> {busy === r.kind ? 'Generating…' : 'Download PDF'}
            </button>
            {disabled && <p className="hint">Run the heavy rainfall scenario with the live city controls first.</p>}
          </Section>
        )
      })}
      <Section title="What every report includes">
        <ul className="bullets small">
          <li>Reporting period, geographic scope, sources and data modes</li>
          <li>Units, calculation methods and model version with seed</li>
          <li>Missing-data notes and generation timestamp (simulation time, EAT)</li>
        </ul>
      </Section>
    </div>
  )
}
