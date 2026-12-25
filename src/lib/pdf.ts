/**
 * PDF report generation (Phase 5) with jsPDF + autoTable.
 * Every report carries: reporting period, geographic scope, sources, data modes, units, methods,
 * missing-data notes and generation timestamp, and a SIMULATED marking on every page.
 */
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import * as echarts from 'echarts/core'
import { ASSETS, DEPT_LABEL, FLOOD_CELLS, REACHES, type Dept } from '../engine/city'
import { DEFAULT_SEED as SEED, MODEL_VERSION, activeAlerts, type World } from '../engine/model'
import { readingsFor } from '../engine/telemetry'
import type { History } from '../engine/history'
import { METRICS, METRIC_KEYS, SERIES, type RunResult } from '../engine/experiment'
import type { LabRun } from '../store/lab'
import type { ReportInfo } from '../components/simulate/LabReport'
import { currentRecord, STEPS } from './scenarioTracker'
import { fmtClock, fmtDate } from './format'
import { useOps } from '../store/ops'
import '../components/EChart' // registers chart components

/** jsPDF's built-in fonts are WinAnsi only: replace symbols they cannot draw. */
export function pdfSafe(s: string): string {
  return s
    .replace(/→/g, '->').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/√/g, 'sqrt').replace(/ƒ/g, 'f')
    .replace(/[⁰-⁹]/g, (c) => String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))).replace(/₀/g, '0').replace(/·/g, '-')
    .replace(/[^\x00-\xFF–—‘’“”•…€]/g, '?')
}

const PAGE_W = 210
const M = 14
const INK: [number, number, number] = [15, 23, 42]
const MUTED: [number, number, number] = [100, 116, 139]
const AMBER: [number, number, number] = [180, 83, 9]

function chartImage(series: { name: string; data: [number, number][]; color: string }[], unit: string, w = 900, h = 300, markLine?: number, fromZero = false): string {
  const div = document.createElement('div')
  div.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${h}px`
  document.body.appendChild(div)
  const c = echarts.init(div, undefined, { renderer: 'canvas', width: w, height: h, devicePixelRatio: 2 })
  const fmt = (v: number) => fmtClock(v, false)
  c.setOption({
    animation: false, backgroundColor: '#ffffff',
    grid: { left: 56, right: 16, top: 34, bottom: 30 },
    legend: { top: 4, right: 8, textStyle: { color: '#334155', fontSize: 12 } },
    xAxis: { type: 'time', axisLabel: { color: '#475569', formatter: fmt }, axisLine: { lineStyle: { color: '#94a3b8' } } },
    yAxis: { type: 'value', name: unit, nameTextStyle: { color: '#475569' }, axisLabel: { color: '#475569' }, splitLine: { lineStyle: { color: '#e2e8f0' } }, scale: !fromZero },
    series: series.map((s, i) => ({
      name: s.name, type: 'line', showSymbol: false, data: s.data, lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color },
      markLine: i === 0 && markLine != null ? { symbol: 'none', label: { show: false }, lineStyle: { color: '#dc2626', type: 'dashed' }, data: [{ yAxis: markLine }] } : undefined,
    })),
  })
  const url = c.getDataURL({ type: 'jpeg', backgroundColor: '#ffffff', pixelRatio: 2 })
  c.dispose()
  div.remove()
  return url
}

interface Ctx { doc: jsPDF; y: number }

const simTime = (w: World) => `generated ${fmtDate(w.t)} ${fmtClock(w.t)} EAT (simulation time)`

function newDoc(title: string, w: World | null): Ctx {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setProperties({ title: pdfSafe(title), subject: 'Simulated demonstration report', creator: 'Smart City Digital Twin (demo)' })
  doc.setFillColor(11, 18, 32)
  doc.rect(0, 0, PAGE_W, 30, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold').setFontSize(16).text(pdfSafe(title), M, 13)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(203, 213, 225)
  doc.text(pdfSafe(`Smart City Infrastructure Digital Twin - Dar es Salaam demonstration zone${w ? ` - ${simTime(w)}` : ''}`), M, 20)
  doc.setFillColor(254, 243, 199)
  doc.rect(M, 34, PAGE_W - 2 * M, 9, 'F')
  doc.setTextColor(...AMBER).setFont('helvetica', 'bold').setFontSize(8.5)
  doc.text('SIMULATED DATA - illustrative models on invented sample data. Not live, not a forecast, not TANESCO/DAWASA data.', M + 3, 39.6)
  return { doc, y: 50 }
}

function heading(c: Ctx, text: string, keepWith = 14) {
  ensure(c, keepWith)
  c.doc.setTextColor(...INK).setFont('helvetica', 'bold').setFontSize(11.5).text(pdfSafe(text), M, c.y)
  c.doc.setDrawColor(226, 232, 240).line(M, c.y + 1.8, PAGE_W - M, c.y + 1.8)
  c.y += 7
}

function para(c: Ctx, text: string, size = 9, color = MUTED) {
  c.doc.setFont('helvetica', 'normal').setFontSize(size).setTextColor(...color)
  const lines = c.doc.splitTextToSize(pdfSafe(text), PAGE_W - 2 * M)
  ensure(c, lines.length * size * 0.42 + 2)
  c.doc.text(lines, M, c.y)
  c.y += lines.length * size * 0.42 + 2.5
}

function kv(c: Ctx, rows: [string, string][]) {
  table(c, [['Item', 'Value']], rows, { 0: { cellWidth: 55, fontStyle: 'bold' } })
}

function table(c: Ctx, head: string[][], body: (string | number)[][], columnStyles: Record<number, object> = {}) {
  autoTable(c.doc, {
    startY: c.y, head: head.map((r) => r.map(pdfSafe)), body: body.map((r) => r.map((v) => pdfSafe(String(v)))),
    margin: { left: M, right: M, top: 20 }, theme: 'grid',
    styles: { fontSize: 8, cellPadding: 1.6, textColor: INK, lineColor: [226, 232, 240] },
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] }, columnStyles,
  })
  c.y = (c.doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6
}

function image(c: Ctx, url: string, h = 58) {
  ensure(c, h + 4)
  c.doc.addImage(url, 'JPEG', M, c.y, PAGE_W - 2 * M, h, undefined, 'FAST')
  c.y += h + 5
}

function ensure(c: Ctx, need: number) {
  if (c.y + need > 282) { c.doc.addPage(); c.y = 20 }
}

function finish(c: Ctx, w: Pick<World, 'seed0'>, name: string) {
  const n = c.doc.getNumberOfPages()
  for (let i = 1; i <= n; i++) {
    c.doc.setPage(i)
    c.doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...MUTED)
    c.doc.text(pdfSafe(`SIMULATED - ${MODEL_VERSION} - seed ${w.seed0} - page ${i} of ${n}`), M, 291)
    c.doc.text('Decision-support demonstration only. Issues no control commands.', PAGE_W - M, 291, { align: 'right' })
  }
  c.doc.save(name)
}

function provenance(c: Ctx, w: World, h: History, extra: [string, string][] = []) {
  const start = h.count ? h.get(Object.keys(Object.fromEntries(h.series))[0], h.count)[0][0] : w.startT
  kv(c, [
    ['Reporting period', `${fmtDate(start)} ${fmtClock(start, false)} to ${fmtClock(w.t, false)} EAT (simulation time)`],
    ['Geographic scope', 'Schematic demonstration zone near central Dar es Salaam (about 2.5 x 2.2 km). Geometry is not surveyed.'],
    ['Sources', 'Demonstration asset inventory (invented); SIM-ENGINE running in the browser. No external or operator data.'],
    ['Data modes', 'Simulated (generated) and Calculated (derived from simulated inputs by documented formulas). No Verified or Live data.'],
    ['Model', `${MODEL_VERSION}, deterministic seed ${w.seed0}`],
    ...extra,
  ])
}

const methods = [
  'Electrical: S = sqrt(3) V I; loading = S / S_rated x 100; top-oil temperature by first-order IEC 60076-7 style model.',
  'Water: zone mass balance dV/dt = Q_in - Q_out; pump power P = rho g Q H / eta; pressure from head minus lumped losses.',
  'Drainage: rational method Q = C i A / 360, 14-minute first-order routing, depth proportional to Q^0.6, overtopping fills flood cells.',
  'Traffic: BPR link function t = t0 (1 + 0.15 (v/c)^4); flooded links lose capacity from 0.10 m and close at 0.30 m.',
]

// ------------------------------------------------------------------ reports
export function rainfallReportPdf(w: World, h: History) {
  const rec = currentRecord()
  const c = newDoc('Heavy rainfall scenario report', w)
  if (!rec) { para(c, 'No rainfall scenario has been run in this session.'); finish(c, w, 'rainfall-scenario-report.pdf'); return }
  const i = rec.inputs
  heading(c, 'Scope and provenance')
  provenance(c, w, h, [['Scenario inputs', `peak ${i.peakIntensity} mm/h, ${i.durationMin} min, ${i.profile} profile, assumed drain blockage ${i.blockagePct} %, started ${fmtClock(rec.startedAt, false)} EAT`]])
  heading(c, 'Results')
  table(c, [['Metric', 'Value', 'Unit']], [
    ['Peak modelled rainfall intensity', rec.peakRain.toFixed(1), 'mm/h'],
    ['Rain depth since scenario start', (w.rain.accumMm - rec.accumAtStart).toFixed(1), 'mm'],
    ...REACHES.map((r) => [`Peak capacity used, ${r.id}`, (rec.maxFill[r.id] ?? 0).toFixed(0), '%']),
    ...FLOOD_CELLS.map((f) => [`Peak flood depth, ${f.id}`, (rec.maxDepth[f.id] ?? 0).toFixed(2), 'm']),
    ['Road segments made impassable', String(rec.closedRoads.size), 'count'],
    ['Maximum route delay vs. baseline', rec.maxDelayMin.toFixed(1), 'min'],
    ['TX-04 isolated (simulated)', rec.txIsolatedMin.toFixed(0), 'min'],
    ['Minimum zone B pressure', isFinite(rec.minPressureB) ? rec.minPressureB.toFixed(0) : 'n/a', 'kPa'],
  ], { 1: { halign: 'right' } })
  heading(c, 'Rainfall and channel flow', 72)
  image(c, chartImage([{ name: 'RG-01 rainfall (mm/h)', data: h.get('RG-01:intensity'), color: '#2563eb' }, { name: 'D1-M flow (m3/s)', data: h.get('D1-M:q'), color: '#0d9488' }, { name: 'D1-S flow (m3/s)', data: h.get('D1-S:q'), color: '#7c3aed' }], ''))
  heading(c, 'Surface flood depth', 72)
  image(c, chartImage(FLOOD_CELLS.map((f, k) => ({ name: f.id, data: h.get(`${f.id}:depth`), color: ['#60a5fa', '#1d4ed8', '#0f766e'][k] })), 'm', 900, 300, 0.3))
  heading(c, 'Cross-department cascade')
  table(c, [['#', 'Step', 'Reached']], STEPS.map((s, k) => [k + 1, s.label, rec.reached[s.id] ? `T+${Math.round((rec.reached[s.id]! - rec.startedAt) / 60000)} min` : 'not reached']))
  heading(c, 'Methods, assumptions and limitations')
  methods.forEach((m) => para(c, `- ${m}`))
  para(c, '- Missing data: none modelled in this scenario, except rain gauge RG-02, which has intermittent simulated communication faults and is flagged stale after 5 minutes.')
  para(c, '- Results are illustrative. Credible flood forecasting needs terrain, catchment boundaries, land use, drainage geometry and calibration.')
  finish(c, w, 'rainfall-scenario-report.pdf')
}

export function overviewReportPdf(w: World, h: History) {
  const c = newDoc('City infrastructure overview', w)
  heading(c, 'Scope and provenance')
  provenance(c, w, h)
  heading(c, 'Asset inventory and current state')
  table(c, [['Asset', 'Department', 'Type', 'Key reading', 'Mode']], ASSETS.map((a) => {
    const r = readingsFor(w, a.id).find((x) => typeof x.value === 'number')
    return [a.id, DEPT_LABEL[a.dept as Dept], a.type, r ? `${r.label}: ${(r.value as number).toFixed(r.decimals ?? 1)} ${r.unit}` : 'Unavailable', r ? r.mode : '-']
  }), { 0: { fontStyle: 'bold', cellWidth: 18 } })
  heading(c, 'Electrical load and reservoir level (simulated)', 64)
  image(c, chartImage([{ name: 'SS-01 active power (MW)', data: h.get('SS-01:P'), color: '#d97706' }], 'MW', 900, 260), 50)
  image(c, chartImage([{ name: 'R-01 level (%)', data: h.get('R-01:levelPct'), color: '#0284c7' }], '%', 900, 260), 50)
  heading(c, 'Active alarms')
  const al = activeAlerts(w)
  if (al.length) table(c, [['Severity', 'Alarm', 'Asset', 'Since']], al.map((a) => [a.severity, a.title, a.assetId, fmtClock(a.raisedAt, false)]))
  else para(c, 'No active alarms at generation time.')
  heading(c, 'Incidents and work orders')
  const ops = useOps.getState()
  const incs = Object.values(ops.incidents)
  const wos = Object.values(ops.workOrders)
  if (incs.length) table(c, [['Incident', 'Title', 'Severity', 'Status', 'Team']], incs.map((i) => [i.id, i.title, i.severity, i.status, i.team ?? 'unassigned']))
  else para(c, 'No incidents recorded in this session.')
  if (wos.length) table(c, [['Work order', 'Asset', 'Priority', 'Status', 'Due']], wos.map((o) => [o.id, o.assetId, o.priority, o.status, fmtClock(o.dueAt, false)]))
  heading(c, 'Methods and limitations')
  methods.forEach((m) => para(c, `- ${m}`))
  para(c, '- Asset condition is "not assessed" unless an authorised condition review was recorded in this session.')
  finish(c, w, 'city-infrastructure-overview.pdf')
}

export function dataQualityReportPdf(w: World, h: History) {
  const c = newDoc('Data quality and source coverage', w)
  heading(c, 'Scope and provenance')
  provenance(c, w, h)
  heading(c, 'Source register')
  table(c, [['Source', 'Organisation', 'Type', 'Verification', 'Limitations']], [
    ['Demonstration asset inventory', 'This project', 'Static sample', 'Not verified', 'Invented layout, ratings and capacities'],
    ['SIM-ENGINE', 'Runs in browser', 'Simulation', 'Simulated', `${MODEL_VERSION}; deterministic`],
    ['Basemap tiles', 'OpenFreeMap / CARTO, (c) OpenStreetMap contributors', 'Vector tiles', 'Open map', 'Context only, not an engineering survey'],
  ])
  heading(c, 'Telemetry quality at generation time')
  const rows: string[][] = []
  for (const a of ASSETS) for (const r of readingsFor(w, a.id)) if (r.quality !== 'good') rows.push([a.id, r.label, r.quality, fmtClock(r.observedAt)])
  if (rows.length) table(c, [['Asset', 'Parameter', 'Quality', 'Last observation']], rows)
  else para(c, 'All telemetry points report good quality at generation time.')
  const total = ASSETS.reduce((n, a) => n + readingsFor(w, a.id).length, 0)
  kv(c, [['Telemetry points', String(total)], ['Freshness threshold (rain gauges)', '5 minutes'], ['History retained', `${h.count} one-minute samples`]])
  finish(c, w, 'data-quality-report.pdf')
}

/** Student lab report: own words, prediction, charts and results of an experiment. */
export function labReportPdf(base: RunResult, runs: LabRun[], info: ReportInfo, text: { name: string; observed: string; conclusion: string }) {
  const COLORS = ['#257de0', '#d9590f', '#008f73', '#b07800']
  const day = Date.UTC(2026, 0, 12) + (base.config.startHour - 3) * 3600_000
  const blank = 'Not filled in.'
  const c = newDoc(`Lab report: ${info.title}`, null)
  kv(c, [
    ['Name or group', text.name || blank],
    ['Question', info.question],
    ...(info.prediction ? [['Prediction', info.prediction], ['What the model showed', info.outcome ?? '']] as [string, string][] : []),
    ['Runs', ['Ordinary day', ...runs.map((r) => r.label)].join('; ')],
    ['Simulated period', `${base.config.hours} h from ${String(base.config.startHour).padStart(2, '0')}:00`],
  ])
  heading(c, 'What I observed')
  para(c, text.observed || blank, 10, INK)
  heading(c, 'Conclusion')
  para(c, text.conclusion || blank, 10, INK)
  heading(c, 'Results')
  const show = (k: (typeof METRIC_KEYS)[number], v: number) => (isFinite(v) ? v.toFixed(METRICS[k].decimals) : 'No route')
  const changed = METRIC_KEYS.filter((k) => runs.some((r) => show(k, r.result.metrics[k]) !== show(k, base.metrics[k])))
  if (changed.length) table(c, [['Result', 'Unit', 'Ordinary day', ...runs.map((r) => r.label)]], changed.map((k) => [METRICS[k].label, METRICS[k].unit, show(k, base.metrics[k]), ...runs.map((r) => show(k, r.result.metrics[k]))]), { 0: { cellWidth: 52 } })
  else para(c, 'Nothing measurable changed compared with an ordinary day.')
  for (const k of info.charts) {
    const pts = (r: RunResult) => r.t.flatMap((t, i): [number, number][] => (isFinite(r.series[k][i]) ? [[day + t * 60000, r.series[k][i]]] : []))
    heading(c, `${SERIES[k].label} (${SERIES[k].unit})`, 66)
    image(c, chartImage([{ name: 'Ordinary day', data: pts(base), color: '#94a3b8' }, ...runs.map((r, i) => ({ name: r.label, data: pts(r.result), color: COLORS[i] }))], '', 900, 270, undefined, true), 52)
  }
  heading(c, 'About the model')
  para(c, 'Results come from a simplified model with sample data. They show how city systems affect each other. They are not forecasts and do not describe the real networks of Dar es Salaam.')
  finish(c, { seed0: SEED }, `lab-report-${info.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pdf`)
}
