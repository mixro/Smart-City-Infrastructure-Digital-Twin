/**
 * Classroom experiments: run the city model off-screen from a fixed starting point, so everyone who
 * enters the same settings gets the same result. Nothing here touches the live simulation.
 *
 * A baseline and a scenario use the same seed and random sequence, so any difference between them is
 * caused by the settings that were changed.
 */
import { FEEDERS, FLOOD_CELLS, REACHES, ROADS, TRANSFORMERS } from './city'
import { advance, createWorld, type World } from './model'

export interface ExperimentConfig {
  /** Local clock time (EAT) at T+0, whole hours. */
  startHour: number
  /** Simulated hours after T+0. */
  hours: number
  rain: { on: boolean; peak: number; durationMin: number; profile: 'triangular' | 'block' }
  /** Assumed blockage of drains, 0–60 %. */
  blockagePct: number
  /** Feeders and pumps that fail at T+0. */
  feeders: string[]
  pumps: string[]
  /** Minutes until failed feeders and pumps are repaired; null = not repaired during the run. */
  repairMin: number | null
  trafficDemand: number
  closedRoads: string[]
}

export const BASE_CONFIG: ExperimentConfig = {
  startHour: 7, hours: 4,
  rain: { on: false, peak: 70, durationMin: 90, profile: 'triangular' },
  blockagePct: 20, feeders: [], pumps: [], repairMin: null, trafficDemand: 1, closedRoads: [],
}

/** Ordinary day with the same clock and length: no rain, no failures, normal demand. */
export function baselineOf(c: ExperimentConfig): ExperimentConfig {
  return { ...BASE_CONFIG, startHour: c.startHour, hours: c.hours }
}

export const SAMPLE_MIN = 5
/** Settling time before T+0, so the start does not depend on the initial guesses. */
const WARMUP_S = 1800
/** Fixed calendar day (12 January 2026, a Monday); only the clock time matters to the model. */
const DAY = Date.UTC(2026, 0, 12)

export type SeriesKey = 'rain' | 'fill' | 'flood' | 'reservoir' | 'pressureB' | 'pressureA' | 'power' | 'txLoad' | 'trip' | 'speed'
export const SERIES: Record<SeriesKey, { label: string; unit: string; dept: string; decimals: number; limit?: number; limitLabel?: string }> = {
  rain: { label: 'Rainfall intensity', unit: 'mm/h', dept: 'drainage', decimals: 0 },
  fill: { label: 'Fullest drainage channel', unit: '% of capacity', dept: 'drainage', decimals: 0, limit: 100, limitLabel: 'full' },
  flood: { label: 'Deepest street flooding', unit: 'm', dept: 'drainage', decimals: 2, limit: 0.3, limitLabel: 'impassable' },
  reservoir: { label: 'Reservoir level', unit: '%', dept: 'water', decimals: 0, limit: 20, limitLabel: 'low' },
  pressureA: { label: 'Water pressure, zone A', unit: 'kPa', dept: 'water', decimals: 0, limit: 150, limitLabel: 'low' },
  pressureB: { label: 'Water pressure, zone B', unit: 'kPa', dept: 'water', decimals: 0, limit: 150, limitLabel: 'low' },
  power: { label: 'City electrical load', unit: 'MW', dept: 'electrical', decimals: 2 },
  txLoad: { label: 'Highest transformer loading', unit: '%', dept: 'electrical', decimals: 0, limit: 95, limitLabel: 'alarm' },
  trip: { label: 'Cross-town trip time', unit: 'min', dept: 'transport', decimals: 1 },
  speed: { label: 'Average speed on main roads', unit: 'km/h', dept: 'transport', decimals: 1 },
}
export const SERIES_KEYS = Object.keys(SERIES) as SeriesKey[]

export type MetricKey =
  | 'peakFill' | 'peakFlood' | 'floodMin' | 'roadsClosed' | 'txOut' | 'facilitiesOff' | 'energyMWh'
  | 'minReservoir' | 'minPressureB' | 'lowPressureMin' | 'waterShortM3' | 'maxTrip' | 'meanSpeed' | 'hospitalBackupMin' | 'alarms'
/** worse: which direction is bad for the city; used to colour differences. */
export const METRICS: Record<MetricKey, { label: string; unit: string; dept: string; decimals: number; worse: 'up' | 'down'; help: string }> = {
  peakFill: { label: 'Fullest channel (peak)', unit: '%', dept: 'drainage', decimals: 0, worse: 'up', help: 'Highest flow in any channel as a share of what it can carry. Above 100 % water spills out.' },
  peakFlood: { label: 'Deepest flooding (peak)', unit: 'm', dept: 'drainage', decimals: 2, worse: 'up', help: 'Greatest water depth in the three low-lying stretches.' },
  floodMin: { label: 'Time with street flooding', unit: 'min', dept: 'drainage', decimals: 0, worse: 'up', help: 'Minutes with at least 0.15 m of water in any low-lying stretch.' },
  roadsClosed: { label: 'Road segments closed (peak)', unit: '', dept: 'transport', decimals: 0, worse: 'up', help: 'Most segments closed at one time, by flooding or by the scenario.' },
  maxTrip: { label: 'Slowest cross-town trip', unit: 'min', dept: 'transport', decimals: 1, worse: 'up', help: 'Longest travel time on the cross-town trip from Jangwani Road to Jamhuri Street.' },
  meanSpeed: { label: 'Average main-road speed', unit: 'km/h', dept: 'transport', decimals: 1, worse: 'down', help: 'Mean over the run of the average speed on main roads. A closed road counts as 0 km/h.' },
  txOut: { label: 'Transformers without power (peak)', unit: '', dept: 'electrical', decimals: 0, worse: 'up', help: `Most of the ${TRANSFORMERS.length} transformers out at one time.` },
  energyMWh: { label: 'Electricity delivered', unit: 'MWh', dept: 'electrical', decimals: 1, worse: 'down', help: 'Energy that reached customers during the run.' },
  facilitiesOff: { label: 'Facilities without grid power (peak)', unit: '', dept: 'buildings', decimals: 0, worse: 'up', help: 'Of the five public facilities, the most that were off the grid at one time.' },
  hospitalBackupMin: { label: 'Hospital on backup generator', unit: 'min', dept: 'buildings', decimals: 0, worse: 'up', help: 'Minutes the hospital ran on its generator.' },
  minReservoir: { label: 'Reservoir level (lowest)', unit: '%', dept: 'water', decimals: 0, worse: 'down', help: 'Lowest level reached in reservoir R-01.' },
  minPressureB: { label: 'Zone B pressure (lowest)', unit: 'kPa', dept: 'water', decimals: 0, worse: 'down', help: 'Lowest pressure in zone B, which depends on booster PS-02.' },
  lowPressureMin: { label: 'Time with low water pressure', unit: 'min', dept: 'water', decimals: 0, worse: 'up', help: 'Minutes with any zone below 150 kPa.' },
  waterShortM3: { label: 'Water not delivered', unit: 'm³', dept: 'water', decimals: 0, worse: 'up', help: 'Demand that could not be supplied.' },
  alarms: { label: 'Alarms raised', unit: '', dept: 'system', decimals: 0, worse: 'up', help: 'Alarms of medium severity or higher that started during the run.' },
}
export const METRIC_KEYS = Object.keys(METRICS) as MetricKey[]

export interface RunResult {
  config: ExperimentConfig
  /** Minutes from T+0. */
  t: number[]
  series: Record<SeriesKey, number[]>
  metrics: Record<MetricKey, number>
  /** Events of medium severity or higher, in time order. */
  log: { min: number; severity: string; dept: string; text: string }[]
}

const MAIN_ROADS = ROADS.filter((s) => s.cls !== 'local')
const FEEDER_IDS = FEEDERS.map((f) => f.id)

function applyStart(w: World, c: ExperimentConfig) {
  const i = w.inputs
  i.rain = { active: c.rain.on, startedAt: w.t, peakIntensity: c.rain.peak, durationMin: c.rain.durationMin, profile: c.rain.profile, blockagePct: c.blockagePct }
  for (const f of FEEDER_IDS) i.feederTrip[f] = c.feeders.includes(f)
  for (const p of ['PS-01', 'PS-02']) i.pumpFault[p] = c.pumps.includes(p)
  i.trafficDemand = c.trafficDemand
  i.roadClosures = Object.fromEntries(c.closedRoads.map((id) => [id, true]))
}

function applyRepair(w: World) {
  for (const f of FEEDER_IDS) w.inputs.feederTrip[f] = false
  for (const p of ['PS-01', 'PS-02']) w.inputs.pumpFault[p] = false
}

function sample(w: World): Record<SeriesKey, number> {
  let speed = 0
  for (const s of MAIN_ROADS) speed += w.segs[s.id].speed
  return {
    rain: w.rain.intensity,
    fill: Math.max(...REACHES.map((r) => w.reaches[r.id].fill)),
    flood: Math.max(...FLOOD_CELLS.map((f) => w.flood[f.id].depth)),
    reservoir: w.reservoir.levelPct,
    pressureA: w.zones['WZ-A'].pressure,
    pressureB: w.zones['WZ-B'].pressure,
    power: w.substation.P,
    txLoad: Math.max(...TRANSFORMERS.map((t) => w.tx[t.id].loading)),
    trip: w.corridor.nowMin,
    speed: speed / MAIN_ROADS.length,
  }
}

/** Runs one simulated minute per yield (the value is progress 0..1), so callers can keep the page responsive. */
export function* runExperiment(config: ExperimentConfig): Generator<number, RunResult> {
  const t0 = DAY + (config.startHour - 3) * 3600_000
  const w = createWorld(t0 - WARMUP_S * 1000)
  w.inputs.trafficDemand = config.trafficDemand
  const total = WARMUP_S / 60 + config.hours * 60
  let done = 0
  for (let s = 0; s < WARMUP_S; s += 60) { advance(w, 60); yield ++done / total }

  const eventFrom = w.eventSeq
  applyStart(w, config)
  const series = Object.fromEntries(SERIES_KEYS.map((k) => [k, [] as number[]])) as RunResult['series']
  const t: number[] = []
  const m: RunResult['metrics'] = Object.fromEntries(METRIC_KEYS.map((k) => [k, 0])) as RunResult['metrics']
  m.minReservoir = Infinity; m.minPressureB = Infinity
  const alarmsSeen = new Set<string>()
  const log: RunResult['log'] = []
  let lastEvent = eventFrom
  let speedSum = 0
  const n = Math.round(config.hours * 60)
  const push = (min: number, x: Record<SeriesKey, number>) => { t.push(min); for (const k of SERIES_KEYS) series[k].push(x[k]) }
  push(0, sample(w))
  for (let min = 1; min <= n; min++) {
    if (config.repairMin != null && min - 1 === config.repairMin) applyRepair(w)
    advance(w, 60)
    const x = sample(w)
    m.peakFill = Math.max(m.peakFill, x.fill)
    m.peakFlood = Math.max(m.peakFlood, x.flood)
    if (x.flood >= 0.15) m.floodMin++
    m.roadsClosed = Math.max(m.roadsClosed, ROADS.reduce((a, s) => a + (w.segs[s.id].level === 'closed' ? 1 : 0), 0))
    m.maxTrip = Math.max(m.maxTrip, x.trip)
    speedSum += x.speed
    m.txOut = Math.max(m.txOut, TRANSFORMERS.filter((q) => !w.tx[q.id].energized).length)
    m.energyMWh += x.power / 60
    const fac = Object.values(w.facilities)
    m.facilitiesOff = Math.max(m.facilitiesOff, fac.filter((f) => f.supply !== 'grid').length)
    if (w.facilities['BLD-HOSP'].supply === 'backup') m.hospitalBackupMin++
    m.minReservoir = Math.min(m.minReservoir, x.reservoir)
    m.minPressureB = Math.min(m.minPressureB, x.pressureB)
    const zones = Object.values(w.zones)
    if (zones.some((z) => z.pressure < 150)) m.lowPressureMin++
    m.waterShortM3 += zones.reduce((a, z) => a + (z.demand - z.served), 0) * 60 / 1000
    for (const a of Object.values(w.alerts)) if (a.raisedAt >= t0 && a.severity !== 'info' && a.severity !== 'low') alarmsSeen.add(`${a.id}@${a.raisedAt}`)
    for (const e of w.events) if (e.id > lastEvent && e.severity !== 'info' && e.severity !== 'low') log.push({ min: Math.round((e.t - t0) / 60000), severity: e.severity, dept: e.dept, text: e.text })
    lastEvent = w.eventSeq
    if (min % SAMPLE_MIN === 0) push(min, x)
    yield ++done / total
  }
  m.meanSpeed = speedSum / n
  m.alarms = alarmsSeen.size
  return { config, t, series, metrics: m, log }
}

/** Runs to the end without pausing (tests and scripts). */
export function runNow(config: ExperimentConfig): RunResult {
  const g = runExperiment(config)
  for (;;) { const r = g.next(); if (r.done) return r.value }
}
