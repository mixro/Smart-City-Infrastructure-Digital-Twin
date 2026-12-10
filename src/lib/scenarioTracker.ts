/** Tracks the cross-department cascade of the active rainfall scenario, for the Sim Lab and report. */
import { ROADS } from '../engine/city'
import type { World } from '../engine/model'

export const STEPS = [
  { id: 'rain', label: 'Rainfall applied to catchments', dept: 'drainage' },
  { id: 'runoff', label: 'Catchment runoff rising', dept: 'drainage' },
  { id: 'nearcap', label: 'Channel approaching capacity (≥ 80 %)', dept: 'drainage' },
  { id: 'overtop', label: 'Channel overtopping', dept: 'drainage' },
  { id: 'flood', label: 'Surface flooding ≥ 0.15 m', dept: 'drainage' },
  { id: 'road', label: 'Road segments impassable', dept: 'transport' },
  { id: 'divert', label: 'Traffic diverted, trip time up', dept: 'transport' },
  { id: 'power', label: 'TX-04 isolated (flood at plinth)', dept: 'electrical' },
  { id: 'water', label: 'Booster PS-02 down, zone B low pressure', dept: 'water' },
] as const

export interface ScenarioRecord {
  startedAt: number
  inputs: World['inputs']['rain']
  reached: Partial<Record<(typeof STEPS)[number]['id'], number>>
  peakRain: number
  accumAtStart: number
  maxFill: Record<string, number>
  maxDepth: Record<string, number>
  minPressureB: number
  maxDelayMin: number
  baseTripMin: number
  closedRoads: Set<string>
  txIsolatedMin: number
}

let rec: ScenarioRecord | null = null
export function currentRecord() { return rec }

export function track(w: World, dtSim: number) {
  const r = w.inputs.rain
  if (r.startedAt && (!rec || rec.startedAt !== r.startedAt)) {
    if (!r.active) return
    rec = {
      startedAt: r.startedAt, inputs: { ...r }, reached: {}, peakRain: 0, accumAtStart: w.rain.accumMm, maxFill: {}, maxDepth: {},
      minPressureB: Infinity, maxDelayMin: 0, baseTripMin: w.corridor.baseMin, closedRoads: new Set(), txIsolatedMin: 0,
    }
  }
  if (!rec || rec.startedAt !== r.startedAt) return
  if (w.t - rec.startedAt > (rec.inputs.durationMin + 240) * 60000) return
  const mark = (id: keyof ScenarioRecord['reached'], cond: boolean) => { if (cond && !rec!.reached[id]) rec!.reached[id] = w.t }
  rec.peakRain = Math.max(rec.peakRain, w.rain.intensity)
  for (const id in w.reaches) rec.maxFill[id] = Math.max(rec.maxFill[id] ?? 0, w.reaches[id].fill)
  for (const id in w.flood) rec.maxDepth[id] = Math.max(rec.maxDepth[id] ?? 0, w.flood[id].depth)
  rec.minPressureB = Math.min(rec.minPressureB, w.zones['WZ-B'].pressure)
  const delay = w.corridor.nowMin - w.corridor.baseMin
  if (isFinite(delay)) rec.maxDelayMin = Math.max(rec.maxDelayMin, delay)
  for (const s of ROADS) if (w.segs[s.id].level === 'closed') rec.closedRoads.add(s.id)
  if (!w.tx['TX-04'].energized && w.tx['TX-04'].reason) rec.txIsolatedMin += dtSim / 60
  mark('rain', w.rain.intensity > 0.5)
  mark('runoff', Object.values(w.reaches).some((x) => x.q > 2))
  mark('nearcap', Object.values(w.reaches).some((x) => x.fill >= 80))
  mark('overtop', Object.values(w.reaches).some((x) => x.fill >= 100))
  mark('flood', Object.values(w.flood).some((x) => x.depth >= 0.15))
  mark('road', rec.closedRoads.size > 0)
  mark('divert', rec.closedRoads.size > 0 && delay > Math.max(0.3, w.corridor.baseMin * 0.1))
  mark('power', !w.tx['TX-04'].energized && !!w.tx['TX-04'].reason)
  mark('water', !w.ps02.running && w.zones['WZ-B'].pressure < 150)
}

export function resetTracker() { rec = null }
