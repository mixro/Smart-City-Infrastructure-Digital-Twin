/**
 * Correlated simulation engine driven by one shared clock.
 *
 * step(world, dt) advances every department together, so causes propagate:
 * rainfall → runoff → channel flow → overtopping → flood depth → road capacity → traffic
 *                                                     ↘ transformer isolation → booster pump → zone pressure
 * Deterministic for the same seed, start time, inputs and MODEL_VERSION.
 */
import {
  CATCHMENTS, CORRIDOR, ENV_STATIONS, FEEDERS, FLOOD_CELLS, RAIN_GAUGES, REACHES, RESERVOIR, ROADS, ROAD_BY_ID,
  TRAFFIC_COUNTERS, TRANSFORMERS, WATER_ZONES, FACILITIES, SIGNALS, APPROACH_AT, type RoadSeg,
} from './city'
import { createWaste, stepWaste, type WasteState } from './waste'
import {
  bprTravelTime, channelDepth, congestionLevel, energyKWh, energyPerM3, firstOrder, floodCapacityFactor, headToKPa,
  lineCurrent3ph, pumpPowerKW, quadraticHeadLoss, rainCapacityFactor, rationalRunoff, shortestPath, topOilRise,
  transformerLoadingPct, websterDelay, type CongestionLevel,
} from './engineering'
import {
  ambientTemperature, commercialLoadProfile, residentialLoadProfile, streetlightsScheduled, trafficProfile, waterDemandProfile,
} from './profiles'
import { nextGaussian, nextRandom } from './rng'
import { RULES, RULE_BY_ID, evaluateRule, type Alert, type Severity } from './alerts'

export const MODEL_VERSION = 'sim-core 0.1.1'
export const TZ_OFFSET_H = 3 // East Africa Time (UTC+3), no DST

export interface RainScenario {
  active: boolean
  startedAt: number // sim ms
  peakIntensity: number // mm/h
  durationMin: number
  profile: 'block' | 'triangular'
  blockagePct: number // drain blockage 0..80
}

export interface Inputs {
  rain: RainScenario
  feederTrip: Record<string, boolean>
  pumpFault: Record<string, boolean>
  trafficDemand: number // multiplier, 1 = baseline
  roadClosures: Record<string, boolean> // scenario road closures by segment id
  route: { from: string; to: string } // route comparison end points
}

export interface TxState { S: number; P: number; I: number; loading: number; oilTemp: number; energized: boolean; reason: string | null; energyKWh: number; isoTimer: number; lightsOn: boolean }
export interface SegState { flow: number; cap: number; vc: number; speed: number; tt: number; runSpeed: number; level: CongestionLevel; depth: number; closure: 'flood' | 'scenario' | null }
export interface PumpState { running: boolean; pumpsOn: number; flowLs: number; kW: number; kWhPerM3: number; status: 'running' | 'stopped' | 'fault' | 'no supply'; energyKWh: number }
export interface FacilityState { kW: number; supply: 'grid' | 'backup' | 'none'; waterLs: number; waterOk: boolean; energyKWh: number; eui: number }
export interface SimEvent { id: number; t: number; severity: Severity; dept: string; text: string; assetId?: string }

export interface World {
  seed: number // PRNG state (advances)
  seed0: number // initial seed, for reproducibility
  t: number // sim time, ms since epoch (UTC)
  startT: number
  inputs: Inputs
  ou: Record<string, number> // smooth noise processes
  rain: { intensity: number; accumMm: number; cooling: number; wet: number }
  gauges: Record<string, { value: number; accum: number; stale: boolean; lastUpdate: number; outageUntil: number }>
  reaches: Record<string, { q: number; level: number; fill: number; overflow: number; capEff: number }>
  flood: Record<string, { volume: number; depth: number; peak: number }>
  tx: Record<string, TxState>
  feeders: Record<string, { I: number; P: number; V: number; energized: boolean }>
  substation: { P: number; Q: number; S: number; freq: number; V: number }
  ps01: PumpState
  ps02: PumpState
  reservoir: { volume: number; levelPct: number; levelM: number }
  zones: Record<string, { demand: number; served: number; pressure: number }>
  segs: Record<string, SegState>
  /** Traffic signal controllers: dark when the supplying transformer is out (no battery backup in the sample). */
  signals: Record<string, { dark: boolean; delay: number }>
  corridor: { baseMin: number; nowMin: number; path: string[]; basePath: string[]; from: string; to: string; baseKm: number; nowKm: number; affectedNodes: string[] }
  counters: Record<string, { flow: number; speed: number }>
  env: Record<string, { temp: number; rh: number; pm25: number; noise: number; wind: number; windDir: number }>
  waste: WasteState
  facilities: Record<string, FacilityState>
  alerts: Record<string, Alert>
  events: SimEvent[]
  eventSeq: number
  stepCount: number
}

export function localHour(t: number): number {
  const d = new Date(t + TZ_OFFSET_H * 3600_000)
  return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600
}

export function defaultInputs(): Inputs {
  return {
    rain: { active: false, startedAt: 0, peakIntensity: 70, durationMin: 90, profile: 'triangular', blockagePct: 20 },
    feederTrip: { F1: false, F2: false, F3: false },
    pumpFault: { 'PS-01': false, 'PS-02': false },
    trafficDemand: 1,
    roadClosures: {},
    route: { from: CORRIDOR.from, to: CORRIDOR.to },
  }
}

export const DEFAULT_SEED = 20261210

export function createWorld(startT: number, seed = DEFAULT_SEED): World {
  const w: World = {
    seed, seed0: seed, t: startT, startT, inputs: defaultInputs(), ou: {},
    rain: { intensity: 0, accumMm: 0, cooling: 0, wet: 0 },
    gauges: Object.fromEntries(RAIN_GAUGES.map((g) => [g.id, { value: 0, accum: 0, stale: false, lastUpdate: startT, outageUntil: 0 }])),
    reaches: Object.fromEntries(REACHES.map((r) => [r.id, { q: 0.3, level: 0, fill: 0, overflow: 0, capEff: r.capacity }])),
    flood: Object.fromEntries(FLOOD_CELLS.map((f) => [f.id, { volume: 0, depth: 0, peak: 0 }])),
    tx: Object.fromEntries(TRANSFORMERS.map((t) => [t.id, { S: 0, P: 0, I: 0, loading: 0, oilTemp: 45, energized: true, reason: null, energyKWh: 0, isoTimer: 0, lightsOn: false }])),
    feeders: Object.fromEntries(FEEDERS.map((f) => [f.id, { I: 0, P: 0, V: 11, energized: true }])),
    substation: { P: 0, Q: 0, S: 0, freq: 50, V: 11 },
    ps01: { running: true, pumpsOn: 1, flowLs: 0, kW: 0, kWhPerM3: 0, status: 'running', energyKWh: 0 },
    ps02: { running: true, pumpsOn: 1, flowLs: 0, kW: 0, kWhPerM3: 0, status: 'running', energyKWh: 0 },
    reservoir: { volume: RESERVOIR.capacityM3 * 0.62, levelPct: 62, levelM: RESERVOIR.depthM * 0.62 },
    zones: Object.fromEntries(WATER_ZONES.map((z) => [z.id, { demand: 0, served: 0, pressure: 300 }])),
    segs: Object.fromEntries(ROADS.map((s) => [s.id, { flow: 0, cap: s.capacity, vc: 0, speed: s.freeSpeed, tt: 0, runSpeed: s.freeSpeed, level: 'free' as CongestionLevel, depth: 0, closure: null }])),
    signals: Object.fromEntries(SIGNALS.map((g) => [g.id, { dark: false, delay: 0 }])),
    corridor: { baseMin: 0, nowMin: 0, path: [], basePath: [], from: CORRIDOR.from, to: CORRIDOR.to, baseKm: 0, nowKm: 0, affectedNodes: [] },
    counters: {},
    env: Object.fromEntries(ENV_STATIONS.map((e) => [e.id, { temp: 27, rh: 70, pm25: 20, noise: 60, wind: 4, windDir: 120 }])),
    waste: createWaste(),
    facilities: Object.fromEntries(FACILITIES.map((f) => [f.id, { kW: 0, supply: 'grid' as const, waterLs: 0, waterOk: true, energyKWh: 0, eui: 0 }])),
    alerts: {}, events: [], eventSeq: 0, stepCount: 0,
  }
  return w
}

/** Ornstein–Uhlenbeck smooth noise, mean 0, std ≈ sigma, correlation time tau (s). */
function ou(w: World, key: string, dt: number, tau: number, sigma: number): number {
  const x = w.ou[key] ?? 0
  const a = Math.exp(-dt / tau)
  const nx = x * a + sigma * Math.sqrt(1 - a * a) * nextGaussian(w)
  w.ou[key] = nx
  return nx
}

export function pushEvent(w: World, severity: Severity, dept: string, text: string, assetId?: string) {
  w.events.push({ id: ++w.eventSeq, t: w.t, severity, dept, text, assetId })
  if (w.events.length > 400) w.events.splice(0, w.events.length - 400)
}

/** Rainfall intensity (mm/h) for the scenario at time t. */
export function scenarioIntensity(rain: RainScenario, t: number): number {
  if (!rain.active) return 0
  const m = (t - rain.startedAt) / 60000
  if (m < 0 || m > rain.durationMin) return 0
  if (rain.profile === 'block') return rain.peakIntensity
  const f = m / rain.durationMin
  // triangular hyetograph with peak at 40 % of duration
  return rain.peakIntensity * (f < 0.4 ? f / 0.4 : (1 - f) / 0.6)
}

// ------------------------------------------------------------------ step
export function step(w: World, dt: number) {
  const t = w.t + dt * 1000
  w.t = t
  w.stepCount++
  const h = localHour(t)

  stepRain(w, dt)
  stepDrainage(w, dt)
  stepElectrical(w, dt, h)
  stepWater(w, dt, h)
  stepTraffic(w, dt, h)
  stepEnvironment(w, dt, h)
  stepFacilities(w, dt, h)
  const prevDay = Math.floor((t - dt * 1000 + TZ_OFFSET_H * 3600_000) / 86400_000)
  if (Math.floor((t + TZ_OFFSET_H * 3600_000) / 86400_000) !== prevDay) w.waste.tonnesToday = 0
  stepWaste(w.waste, dt, h, t, (id) => w.segs[id].tt, (id) => w.segs[id].speed, (text, id) => pushEvent(w, 'info', 'waste', text, id))
  evaluateAlerts(w)
}

function stepRain(w: World, dt: number) {
  const base = scenarioIntensity(w.inputs.rain, w.t)
  // always drawn, so a run with rain and one without use the same random sequence and differ only by cause
  const gustNoise = ou(w, 'rain-gust', dt, 120, 0.18)
  const gust = base > 0 ? Math.max(0, 1 + gustNoise) : 1
  const i = base * gust
  w.rain.intensity = i
  w.rain.accumMm += (i * dt) / 3600
  w.rain.cooling = firstOrder(w.rain.cooling, -Math.min(5, i * 0.09), dt, 900)
  w.rain.wet = firstOrder(w.rain.wet, i > 0.5 ? 1 : 0, dt, i > 0.5 ? 600 : 5400)
  if (w.inputs.rain.active && (w.t - w.inputs.rain.startedAt) / 60000 > w.inputs.rain.durationMin + 240) {
    w.inputs.rain.active = false
    pushEvent(w, 'info', 'drainage', 'Rainfall scenario window ended; system returning to baseline')
  }
  for (const g of RAIN_GAUGES) {
    const gs = w.gauges[g.id]
    // RG-02 has an intermittent communications fault (deterministic schedule from seed)
    if (g.id === 'RG-02' && gs.outageUntil < w.t && nextRandom(w) < dt / (3.5 * 3600)) {
      gs.outageUntil = w.t + (12 + nextRandom(w) * 18) * 60000
      pushEvent(w, 'info', 'drainage', 'RG-02 communications lost (simulated fault)', 'RG-02')
    }
    const local = i * (g.id === 'RG-01' ? 1.08 : 0.94)
    gs.accum += (local * dt) / 3600
    if (gs.outageUntil > w.t) {
      // value frozen; stale once older than freshness threshold of 5 minutes
      gs.stale = w.t - gs.lastUpdate > 5 * 60000
    } else {
      if (gs.stale) pushEvent(w, 'info', 'drainage', `${g.id} communications restored`, g.id)
      gs.value = local
      gs.lastUpdate = w.t
      gs.stale = false
    }
  }
}

function stepDrainage(w: World, dt: number) {
  const blockage = Math.min(0.8, Math.max(0, w.inputs.rain.blockagePct / 100))
  const outflow: Record<string, number> = {}
  // reaches are ordered upstream → downstream
  for (const r of REACHES) {
    const st = w.reaches[r.id]
    const c = CATCHMENTS.find((x) => x.id === r.catchment)!
    const runoff = rationalRunoff(c.runoffC, w.rain.intensity, c.areaHa)
    const upstream = REACHES.filter((u) => u.downstream === r.id).reduce((s, u) => s + (outflow[u.id] ?? 0), 0)
    const baseflow = 0.25
    st.q = firstOrder(st.q, runoff + upstream + baseflow, dt, 14 * 60)
    st.capEff = r.capacity * (1 - blockage * 0.6)
    st.overflow = Math.max(0, st.q - st.capEff)
    outflow[r.id] = Math.min(st.q, st.capEff)
    st.fill = (st.q / st.capEff) * 100
    st.level = channelDepth(st.q, st.capEff, r.fullDepth)
    if (r.floodCell) {
      const f = w.flood[r.floodCell]
      const cell = FLOOD_CELLS.find((x) => x.id === r.floodCell)!
      // ponded water returns to the channel / infiltrates with a 35-minute time constant once the channel has room
      const drainRate = st.overflow > 0 ? 0 : f.volume / (35 * 60)
      f.volume = Math.max(0, f.volume + (st.overflow - drainRate) * dt)
      f.depth = f.volume / cell.storageArea
      f.peak = Math.max(f.peak, f.depth)
    }
  }
}

function stepElectrical(w: World, dt: number, h: number) {
  const amb = ambientTemperature(h) + w.rain.cooling
  const lightsSched = streetlightsScheduled(h) || w.rain.intensity > 25
  let totP = 0, totS = 0
  for (const f of FEEDERS) {
    const fs = w.feeders[f.id]
    const wasOn = fs.energized
    fs.energized = !w.inputs.feederTrip[f.id]
    if (wasOn !== fs.energized)
      pushEvent(w, fs.energized ? 'info' : 'critical', 'electrical', fs.energized ? `${f.id} restored (scenario)` : `${f.id} tripped (scenario): downstream transformers lose supply`, 'SS-01')
    let fP = 0, fS = 0
    for (const id of f.transformers) {
      const def = TRANSFORMERS.find((t) => t.id === id)!
      const st = w.tx[id]
      // simulated protective isolation when the transformer plinth floods
      const cell = FLOOD_CELLS.find((c) => c.id === (def.id === 'TX-04' ? 'FC-2' : ''))
      const depth = cell ? w.flood[cell.id].depth : 0
      const wasEnergized = st.energized
      if (depth > 0.25 && !st.reason) { st.reason = 'Isolated: flood water at plinth (simulated protective action)'; st.isoTimer = 0 }
      if (st.reason && depth < 0.05) { st.isoTimer += dt; if (st.isoTimer > 25 * 60) { st.reason = null; pushEvent(w, 'info', 'electrical', `${id} re-energized after inspection delay (simulated)`, id) } }
      st.energized = fs.energized && !st.reason
      if (wasEnergized && !st.energized && st.reason) pushEvent(w, 'critical', 'electrical', `${id} isolated: flood water at plinth (simulated)`, id)

      const prof = def.profile === 'residential' ? residentialLoadProfile(h) : commercialLoadProfile(h)
      let kva = def.ratedKVA * def.baseLoadPU * prof * (1 + ou(w, `tx-${id}`, dt, 600, 0.05))
      st.lightsOn = st.energized && lightsSched
      kva += st.lightsOn ? (def.lights * 0.15) / 0.95 : 0
      if (id === 'TX-01') kva += w.ps01.kW / 0.88
      if (id === 'TX-04') kva += w.ps02.kW / 0.88
      for (const f of FACILITIES) if (f.tx === id && w.facilities[f.id].supply === 'grid') kva += w.facilities[f.id].kW / 0.9
      if (!st.energized) kva = 0
      const pf = def.profile === 'residential' ? 0.92 : 0.88
      st.S = kva
      st.P = kva * pf
      st.I = lineCurrent3ph(kva * 1000, 415)
      st.loading = transformerLoadingPct(kva, def.ratedKVA)
      const K = kva / def.ratedKVA
      st.oilTemp = firstOrder(st.oilTemp, amb + (st.energized ? topOilRise(K) : 0), dt, 150 * 60)
      st.energyKWh += energyKWh(st.P, dt)
      fP += st.P
      fS += kva
    }
    fs.P = fP / 1000 // MW
    fs.I = lineCurrent3ph(fS * 1000, 11000)
    const vNoise = ou(w, `fv-${f.id}`, dt, 120, 0.02) // drawn even when tripped, see stepRain
    fs.V = fs.energized ? 11 * (1 - 0.018 * (fS / 3000)) + vNoise : 0
    totP += fP
    totS += fS
  }
  w.substation.P = totP / 1000
  w.substation.S = totS / 1000
  w.substation.Q = Math.sqrt(Math.max(0, totS * totS - totP * totP)) / 1000
  w.substation.freq = 50 + ou(w, 'freq', dt, 90, 0.03)
  w.substation.V = 11.1 - 0.12 * (totS / 6000) + ou(w, 'ssv', dt, 120, 0.015)
}

function stepWater(w: World, dt: number, h: number) {
  const prof = waterDemandProfile(h)
  const res = w.reservoir
  // demand per zone
  for (const z of WATER_ZONES) w.zones[z.id].demand = z.baseDemandLs * prof * (1 + ou(w, `wd-${z.id}`, dt, 900, 0.06))

  // PS-01: level-controlled duty/assist (simulated control logic)
  const p1 = w.ps01
  const txOk1 = w.tx['TX-01'].energized
  if (w.inputs.pumpFault['PS-01']) p1.status = 'fault'
  else if (!txOk1) p1.status = 'no supply'
  else {
    if (res.levelPct < 35) p1.pumpsOn = res.levelPct < 22 ? 2 : Math.max(1, p1.pumpsOn)
    if (res.levelPct > 70 && p1.pumpsOn === 2) p1.pumpsOn = 1
    if (res.levelPct > 92) p1.pumpsOn = 0
    if (res.levelPct < 60 && p1.pumpsOn === 0) p1.pumpsOn = 1
    p1.status = p1.pumpsOn > 0 ? 'running' : 'stopped'
  }
  p1.running = p1.status === 'running'
  p1.flowLs = p1.running ? p1.pumpsOn * 150 * (1 - 0.004 * res.levelM) : 0
  p1.kW = p1.running ? pumpPowerKW(p1.flowLs / 1000, 46 + res.levelM, 0.72) : 0
  p1.kWhPerM3 = energyPerM3(p1.kW, p1.flowLs / 1000)
  p1.energyKWh += energyKWh(p1.kW, dt)

  // PS-02 booster to zone B
  const p2 = w.ps02
  const wasRunning = p2.running
  if (w.inputs.pumpFault['PS-02']) p2.status = 'fault'
  else if (!w.tx['TX-04'].energized) p2.status = 'no supply'
  else p2.status = 'running'
  p2.running = p2.status === 'running'
  if (wasRunning && !p2.running) pushEvent(w, 'high', 'water', `PS-02 stopped (${p2.status}); zone B relying on residual gravity supply`, 'PS-02')
  if (!wasRunning && p2.running) pushEvent(w, 'info', 'water', 'PS-02 back in service', 'PS-02')

  const resHead = RESERVOIR.baseElevation + res.levelM
  const zB = w.zones['WZ-B']
  const bDef = WATER_ZONES.find((z) => z.id === 'WZ-B')!
  const empty = res.volume <= 5 // nothing left to push into the network: every zone loses supply and pressure
  if (p2.running) {
    zB.served = zB.demand
    p2.flowLs = zB.served
    p2.kW = pumpPowerKW(p2.flowLs / 1000, 28, 0.68)
    zB.pressure = headToKPa(resHead + 28 - bDef.elevation - quadraticHeadLoss(zB.served, 0.006) - 30)
  } else {
    // gravity bypass with high losses: limited served demand
    const avail = Math.max(0, resHead - bDef.elevation - 26)
    zB.served = Math.min(zB.demand, 9 * Math.sqrt(avail))
    p2.flowLs = 0
    p2.kW = 0
    zB.pressure = Math.max(20, headToKPa(avail - quadraticHeadLoss(zB.served, 0.02)))
  }
  if (empty) { zB.served = 0; zB.pressure = 0; p2.flowLs = 0; p2.kW = 0 }
  p2.kWhPerM3 = energyPerM3(p2.kW, p2.flowLs / 1000)
  p2.energyKWh += energyKWh(p2.kW, dt)

  for (const id of ['WZ-A', 'WZ-C']) {
    const z = w.zones[id]
    const def = WATER_ZONES.find((x) => x.id === id)!
    z.served = empty ? 0 : z.demand
    const noise = ou(w, `wp-${id}`, dt, 60, 2)
    z.pressure = empty ? 0 : Math.max(0, headToKPa(resHead - def.elevation - quadraticHeadLoss(z.served, 0.0035) - 4) + noise)
  }
  const noiseB = ou(w, 'wp-WZ-B', dt, 60, 2)
  if (!empty) zB.pressure += noiseB

  const outLs = w.zones['WZ-A'].served + w.zones['WZ-C'].served + zB.served
  res.volume = Math.min(RESERVOIR.capacityM3, Math.max(0, res.volume + ((p1.flowLs - outLs) / 1000) * dt))
  res.levelPct = (res.volume / RESERVOIR.capacityM3) * 100
  res.levelM = (res.volume / RESERVOIR.capacityM3) * RESERVOIR.depthM
}

/** Signalised ends of each road, looked up once: [approach, …] in the order forward, backward. */
const SIGNAL_ENDS = new Map(ROADS.map((s) => [s.id, ['f', 'b'].map((d) => APPROACH_AT.get(`${s.id}:${d}`)).filter((a) => a != null)]))
const ROAD_NOISE_KEY = new Map(ROADS.map((s) => [s.id, `rd-${s.id}`]))

const DEMAND_RATIO: Record<RoadSeg['cls'], number> = { arterial: 0.82, collector: 0.7, local: 0.48 }

function stepTraffic(w: World, dt: number, h: number) {
  const prof = trafficProfile(h) * w.inputs.trafficDemand
  const rainF = rainCapacityFactor(w.rain.intensity)
  const closedFlow = new Map<string, number>() // node → displaced flow
  for (const g of SIGNALS) {
    const st = w.signals[g.id]
    const dark = !w.tx[g.tx].energized
    if (dark !== st.dark) pushEvent(w, dark ? 'high' : 'info', 'transport', dark ? `Traffic signal ${g.id} (${g.name}) dark: ${g.tx} out, junction working as all-way stop` : `Traffic signal ${g.id} back in service`, g.id)
    st.dark = dark
    st.delay = 0
  }
  for (const s of ROADS) {
    const st = w.segs[s.id]
    st.depth = s.floodCell ? w.flood[s.floodCell].depth : 0
    const userClosed = !!w.inputs.roadClosures[s.id]
    st.cap = userClosed ? 0 : s.capacity * rainF * floodCapacityFactor(st.depth) * darkSignalFactor(w, s)
    st.closure = userClosed ? 'scenario' : st.cap <= 0 ? 'flood' : null
    const noise = 1 + ou(w, ROAD_NOISE_KEY.get(s.id)!, dt, 420, 0.07)
    const demand = s.capacity * DEMAND_RATIO[s.cls] * prof * noise * 0.62
    if (st.cap <= 0) {
      for (const n of [s.a, s.b]) closedFlow.set(n, (closedFlow.get(n) ?? 0) + demand / 2)
      st.flow = 0
    } else st.flow = Math.min(demand, st.cap * 1.15)
  }
  // simple diversion: displaced flow loads adjacent open segments
  if (closedFlow.size)
    for (const s of ROADS) {
      const st = w.segs[s.id]
      if (st.cap <= 0) continue
      const extra = ((closedFlow.get(s.a) ?? 0) + (closedFlow.get(s.b) ?? 0)) * 0.45
      st.flow = Math.min(st.flow + extra, st.cap * 1.25)
    }
  for (const s of ROADS) {
    const st = w.segs[s.id]
    const closed = st.cap <= 0
    st.vc = closed ? 0 : st.flow / st.cap
    const t0 = s.length / 1000 / (s.freeSpeed * (w.rain.intensity > 1 ? 0.88 : 1)) * 60 // minutes
    const run = closed ? Infinity : bprTravelTime(t0, st.flow, st.cap)
    st.tt = closed ? Infinity : run + signalDelayMin(w, s, st.vc)
    st.speed = closed ? 0 : s.length / 1000 / (st.tt / 60)
    st.runSpeed = closed ? 0 : s.length / 1000 / (run / 60)
    st.level = congestionLevel(st.vc, closed)
  }
  // corridor route analysis every simulated minute (keeps graph search out of every step)
  const routeChanged = w.corridor.from !== w.inputs.route.from || w.corridor.to !== w.inputs.route.to
  if (routeChanged || w.stepCount % Math.max(1, Math.round(60 / dt)) === 0 || w.corridor.basePath.length === 0) computeRoutes(w)
  for (const c of TRAFFIC_COUNTERS) {
    const st = w.segs[c.seg]
    w.counters[c.id] = { flow: st.flow, speed: st.speed }
  }
}

/** Approaches into a dark (unpowered) signal lose capacity: the junction works as an all-way stop. */
function darkSignalFactor(w: World, s: RoadSeg): number {
  for (const a of SIGNAL_ENDS.get(s.id)!) if (w.signals[a.sig.id].dark) return 0.7
  return 1
}

/**
 * Mean signal delay added to a segment's travel time (minutes). Webster uniform delay for each signalised
 * end, weighted by the share of traffic travelling towards it (all of it on a one-way street, half otherwise).
 */
function signalDelayMin(w: World, s: RoadSeg, vc: number): number {
  let sum = 0
  for (const a of SIGNAL_ENDS.get(s.id)!) {
    const sig = w.signals[a.sig.id]
    const g = a.sig.green[a.app.phase]
    const delay = sig.dark ? 30 + 90 * Math.min(1.2, vc) : websterDelay(a.sig.cycle, g, vc * a.sig.cycle / g * 0.5)
    sig.delay = Math.max(sig.delay, delay)
    sum += delay * (s.oneway ? 1 : 0.5)
  }
  return sum / 60
}

/** Route comparison: current network (closures, flooding, congestion) vs a no-closure baseline at today's demand. */
export function computeRoutes(w: World) {
  const { from, to } = w.inputs.route
  const edges = ROADS.map((s) => ({ id: s.id, a: s.a, b: s.b, oneway: s.oneway }))
  const now = shortestPath(edges, from, to, (id) => w.segs[id].tt)
  const base = shortestPath(edges, from, to, (id) => {
    const s = ROAD_BY_ID.get(id)!
    const st = w.segs[id]
    return bprTravelTime((s.length / 1000 / s.freeSpeed) * 60, Math.min(st.flow || s.capacity * 0.5, s.capacity), s.capacity)
  })
  const km = (ids: string[]) => ids.reduce((a, id) => a + ROAD_BY_ID.get(id)!.length, 0) / 1000
  // intersections at either end of a closed segment
  const affected = new Set<string>()
  for (const s of ROADS) if (w.segs[s.id].cap <= 0) { affected.add(s.a); affected.add(s.b) }
  w.corridor = { nowMin: now.cost, path: now.edges, baseMin: base.cost, basePath: base.edges, from, to, baseKm: km(base.edges), nowKm: km(now.edges), affectedNodes: [...affected] }
}

function stepEnvironment(w: World, dt: number, h: number) {
  for (const e of ENV_STATIONS) {
    const s = w.env[e.id]
    const seg = w.segs[e.nearSeg]
    s.temp = ambientTemperature(h) + w.rain.cooling + ou(w, `t-${e.id}`, dt, 900, 0.3)
    const rhBase = 72 - 14 * Math.cos(((h - 14.5) / 24) * 2 * Math.PI)
    s.rh = Math.min(99, rhBase + 22 * w.rain.wet + ou(w, `rh-${e.id}`, dt, 900, 1.5))
    const washout = 1 - 0.6 * w.rain.wet
    s.pm25 = Math.max(3, firstOrder(s.pm25, (12 + seg.flow * 0.011) * washout + ou(w, `pm-${e.id}`, dt, 600, 2), dt, 600))
    s.noise = 42 + 10 * Math.log10(seg.flow + 10) * 0.95 + (w.rain.intensity > 20 ? 4 : 0) + ou(w, `n-${e.id}`, dt, 60, 0.8)
    s.wind = Math.max(0.3, 4.2 + 1.6 * Math.sin(((h - 15) / 24) * 2 * Math.PI) + w.rain.intensity * 0.05 + ou(w, 'wind', dt, 600, 0.6))
    s.windDir = (110 + ou(w, 'wdir', dt, 1800, 20) + 360) % 360
  }
}

const FACILITY_PROFILE: Record<string, (h: number) => number> = {
  hospital: (h) => 0.72 + 0.28 * Math.exp(-((h - 11) ** 2) / 18),
  office: (h) => (h >= 7.5 && h < 17.5 ? 0.85 : 0.18),
  school: (h) => (h >= 7 && h < 15 ? 0.9 : 0.08),
  market: (h) => (h >= 6 && h < 19 ? 0.65 + 0.35 * Math.exp(-((h - 11) ** 2) / 10) : 0.12),
  terminal: (h) => (h >= 5 && h < 22 ? 0.75 : 0.3),
}

/** Public facilities depend on their transformer (power) and water service zone (pressure). */
function stepFacilities(w: World, dt: number, h: number) {
  for (const f of FACILITIES) {
    const st = w.facilities[f.id]
    const wasSupply = st.supply
    const gridOn = w.tx[f.tx].energized
    st.supply = gridOn ? 'grid' : f.backup ? 'backup' : 'none'
    if (wasSupply !== st.supply) {
      const sev = st.supply === 'grid' ? 'info' : st.supply === 'backup' ? 'high' : 'critical'
      pushEvent(w, sev, 'buildings', st.supply === 'grid' ? `${f.id} back on grid supply` : st.supply === 'backup' ? `${f.id} running on backup generator (${f.tx} out)` : `${f.id} without power (${f.tx} out, no backup recorded)`, f.id)
    }
    const prof = FACILITY_PROFILE[f.profile](h)
    const noise = 1 + ou(w, `fac-${f.id}`, dt, 600, 0.04) // drawn even without power, see stepRain
    st.kW = st.supply === 'none' ? 0 : f.peakKW * prof * (st.supply === 'backup' ? 0.7 : 1) * noise
    st.energyKWh += energyKWh(st.kW, dt)
    st.eui = st.kW / f.areaM2 * 1000 // W/m²
    const p = w.zones[f.zone].pressure
    st.waterOk = p >= 150
    st.waterLs = f.waterLs * prof * (st.waterOk ? 1 : Math.max(0.1, p / 150))
  }
}

// ------------------------------------------------------------------ alerts
const ROAD_ALARM = new Map(ROADS.map((s) => [s.id, [`road-closed:${s.id}`, `road-closed-scenario:${s.id}`]]))
const isAlarmActive = (w: World, keys: string[]) => keys.some((k) => w.alerts[k]?.clearedAt === null)

/** Values for alert evaluation: [ruleId, assetId, value]. */
function alertInputs(w: World): [string, string, number][] {
  const out: [string, string, number][] = []
  for (const id in w.tx) {
    out.push(['tx-load-high', id, w.tx[id].loading], ['tx-oil-hot', id, w.tx[id].oilTemp])
    out.push(['tx-deenergized', id, w.tx[id].energized ? 1 : 0])
  }
  for (const id in w.reaches) out.push(['reach-near-cap', id, w.reaches[id].fill], ['reach-overflow', id, w.reaches[id].fill])
  for (const id in w.flood) out.push(['flood-depth', id, w.flood[id].depth], ['flood-severe', id, w.flood[id].depth])
  for (const id in w.zones) out.push(['zone-pressure-low', id, w.zones[id].pressure])
  out.push(['res-level-low', 'R-01', w.reservoir.levelPct])
  out.push(['pump-fault', 'PS-01', w.ps01.status === 'fault' || w.ps01.status === 'no supply' ? 0 : 1])
  out.push(['pump-fault', 'PS-02', w.ps02.running ? 1 : 0])
  for (const id in w.env) out.push(['pm25-high', id, w.env[id].pm25])
  for (const s of ROADS) {
    const c = w.segs[s.id].closure
    // an open road with no closure alarm to clear needs no evaluation (there are 930 of them, every step)
    if (c === null && !isAlarmActive(w, ROAD_ALARM.get(s.id)!)) continue
    if (s.cls !== 'local' || s.floodCell) out.push(['road-closed', s.id, c === 'flood' ? 1 : 0])
    out.push(['road-closed-scenario', s.id, c === 'scenario' ? 1 : 0])
  }
  for (const id in w.gauges) out.push(['data-stale', id, w.gauges[id].stale ? 1 : 0])
  for (const id in w.waste.bins) out.push(['bin-overflow', id, w.waste.bins[id].fill])
  for (const id in w.facilities) {
    const f = w.facilities[id]
    out.push(['facility-backup', id, f.supply === 'backup' ? 1 : 0], ['facility-no-power', id, f.supply === 'none' ? 1 : 0], ['facility-low-water', id, f.waterOk ? 0 : 1])
  }
  return out
}

function evaluateAlerts(w: World) {
  for (const [ruleId, assetId, value] of alertInputs(w)) {
    const rule = RULE_BY_ID.get(ruleId)!
    const key = `${ruleId}:${assetId}`
    const existing = w.alerts[key]
    const wasActive = !!existing && existing.clearedAt === null
    const active = evaluateRule(rule, value, wasActive)
    if (active && !wasActive) {
      w.alerts[key] = { id: key, ruleId, assetId, title: rule.title, severity: rule.severity, raisedAt: w.t, clearedAt: null, acknowledged: false, peak: value, unit: rule.unit }
      pushEvent(w, rule.severity, deptForRule(ruleId), `${rule.title}: ${assetId}${rule.unit && rule.unit !== '' ? ` (${fmt(value)} ${rule.unit})` : ''}`, assetId)
    } else if (!active && wasActive) {
      existing.clearedAt = w.t
      pushEvent(w, 'info', deptForRule(ruleId), `Cleared: ${rule.title.toLowerCase()} at ${assetId}`, assetId)
    } else if (active && existing) {
      existing.peak = rule.direction === 'above' ? Math.max(existing.peak, value) : Math.min(existing.peak, value)
    }
  }
  // forget cleared alerts after 6 simulated hours
  for (const k in w.alerts) { const a = w.alerts[k]; if (a.clearedAt && w.t - a.clearedAt > 6 * 3600_000) delete w.alerts[k] }
}

function fmt(v: number) { return Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(2).replace(/\.?0+$/, '') }

export function deptForRule(ruleId: string): string {
  if (ruleId.startsWith('tx')) return 'electrical'
  if (ruleId.startsWith('reach') || ruleId.startsWith('flood') || ruleId === 'data-stale') return 'drainage'
  if (ruleId.startsWith('zone') || ruleId.startsWith('res') || ruleId.startsWith('pump')) return 'water'
  if (ruleId.startsWith('road')) return 'transport'
  if (ruleId.startsWith('bin')) return 'waste'
  if (ruleId.startsWith('facility')) return 'buildings'
  return 'environment'
}

export function activeAlerts(w: World): Alert[] {
  const order = ['critical', 'high', 'medium', 'low', 'info']
  return Object.values(w.alerts).filter((a) => a.clearedAt === null)
    .sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity) || b.raisedAt - a.raisedAt)
}

/** Advance by a span of simulated seconds using fixed sub-steps (max 10 s). */
export function advance(w: World, seconds: number, maxDt = 10) {
  let rem = seconds
  while (rem > 1e-9) { const d = Math.min(maxDt, rem); step(w, d); rem -= d }
}

export { RULES }
