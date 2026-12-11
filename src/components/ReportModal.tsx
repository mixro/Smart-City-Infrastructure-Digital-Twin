import { X, Download } from 'lucide-react'
import { useSim, useWorld } from '../store/sim'
import { currentRecord, STEPS } from '../lib/scenarioTracker'
import { MODEL_VERSION, activeAlerts } from '../engine/model'
import { REACHES, FLOOD_CELLS } from '../engine/city'
import { fmtClock, fmtDate } from '../lib/format'
import { generatePdf } from './Reports'

function download(name: string, text: string, type: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export default function ReportModal() {
  const w = useWorld()
  const setOpen = useSim((s) => s.setReportOpen)
  const rec = currentRecord()
  if (!rec) return null
  const i = rec.inputs
  const rows: [string, string][] = [
    ['Peak modelled rainfall', `${rec.peakRain.toFixed(1)} mm/h`],
    ['Rain depth so far', `${(w.rain.accumMm - rec.accumAtStart).toFixed(1)} mm`],
    ...REACHES.map((r) => [`Peak capacity used · ${r.id}`, `${(rec.maxFill[r.id] ?? 0).toFixed(0)} %`] as [string, string]),
    ...FLOOD_CELLS.map((f) => [`Peak flood depth · ${f.id}`, `${(rec.maxDepth[f.id] ?? 0).toFixed(2)} m`] as [string, string]),
    ['Road segments made impassable', `${rec.closedRoads.size}${rec.closedRoads.size ? ` (${[...rec.closedRoads].join(', ')})` : ''}`],
    ['Max cross-town trip delay', `+${rec.maxDelayMin.toFixed(1)} min (baseline ${rec.baseTripMin.toFixed(1)} min)`],
    ['TX-04 isolated (simulated)', `${rec.txIsolatedMin.toFixed(0)} min`],
    ['Minimum zone B pressure', `${isFinite(rec.minPressureB) ? rec.minPressureB.toFixed(0) : '—'} kPa`],
  ]
  const generated = `${fmtDate(w.t)} ${fmtClock(w.t)} EAT (simulation time)`
  const md = [
    '# Heavy rainfall scenario report',
    '',
    '> **All results are SIMULATED** with a simplified illustrative model on sample data. They are not forecasts and do not represent real infrastructure.',
    '',
    `- Generated: ${generated}`,
    `- Model: ${MODEL_VERSION}, seed ${w.seed0}`,
    `- Scenario start: ${fmtClock(rec.startedAt)} EAT`,
    `- Inputs: peak ${i.peakIntensity} mm/h, ${i.durationMin} min, ${i.profile} profile, drain blockage ${i.blockagePct} %`,
    `- Geographic scope: central Dar es Salaam demonstration zone (OpenStreetMap geometry, simulated data)`,
    '',
    '## Results',
    '',
    '| Metric | Value |', '|---|---|',
    ...rows.map(([k, v]) => `| ${k} | ${v} |`),
    '',
    '## Cascade',
    '',
    ...STEPS.map((s) => `- ${rec.reached[s.id] ? `T+${Math.round((rec.reached[s.id]! - rec.startedAt) / 60000)} min` : 'not reached'}: ${s.label}`),
    '',
    `## Active alarms at generation (${activeAlerts(w).length})`,
    '',
    ...activeAlerts(w).map((a) => `- [${a.severity}] ${a.title}: ${a.assetId}`),
    '',
    '## Methods and limitations',
    '',
    '- Runoff by rational method (Q = C·i·A/360), first-order channel routing, depth ∝ Q^0.6.',
    '- Flood depth = overtopping volume / sample storage area. Not based on surveyed terrain.',
    '- Traffic: BPR link function; flooded links lose capacity from 0.10 m and close at 0.30 m.',
    '- Missing data: none modelled; RG-02 may show stale readings by design.',
  ].join('\n')
  const csv = ['metric,value', ...rows.map(([k, v]) => `"${k}","${v.replace(/"/g, "'")}"`)].join('\n')
  return (
    <div className="modal-bg" onClick={() => setOpen(false)}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Scenario report" onClick={(e) => e.stopPropagation()}>
        <header><h2>Heavy rainfall scenario report</h2><button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close"><X size={16} /></button></header>
        <div className="banner-sim">SIMULATED RESULTS · illustrative model on sample data · not a forecast</div>
        <p className="meta">Generated {generated} · {MODEL_VERSION} · inputs: {i.peakIntensity} mm/h, {i.durationMin} min, {i.profile}, blockage {i.blockagePct} %</p>
        <table className="tbl"><tbody>{rows.map(([k, v]) => <tr key={k} className="nohover"><td>{k}</td><td className="num">{v}</td></tr>)}</tbody></table>
        <footer>
          <button className="btn" onClick={() => download('rainfall-scenario-report.md', md, 'text/markdown')}><Download size={14} /> Markdown</button>
          <button className="btn" onClick={() => download('rainfall-scenario-results.csv', csv, 'text/csv')}><Download size={14} /> CSV</button>
          <button className="btn primary" onClick={() => generatePdf('rain')}><Download size={14} /> PDF report</button>
        </footer>
      </div>
    </div>
  )
}
