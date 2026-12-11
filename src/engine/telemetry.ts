/**
 * Telemetry view of the world: every reading carries unit, timestamp, data mode, quality and model version,
 * as required by the data-provenance rules. In this frontend-only build all values are 'simulated'
 * (or 'calculated' when derived from simulated inputs by a documented formula).
 */
import { ASSET_BY_ID, COLLECTION_POINTS, FACILITIES, REACHES, ROAD_BY_ID, TRANSFORMERS, WASTE_VEHICLES } from './city'
import { routeCompletion } from './waste'
import { MODEL_VERSION, type World } from './model'
import type { DataMode } from './city'

export type Quality = 'good' | 'suspect' | 'stale' | 'missing' | 'invalid' | 'estimated'

export interface Reading {
  key: string // assetId:param
  assetId: string
  param: string
  label: string
  value: number | string | null
  unit: string
  observedAt: number
  mode: DataMode
  quality: Quality
  source: string
  model: string
  decimals?: number
  formula?: string
}

const SRC = 'SIM-ENGINE (browser)'

function r(w: World, assetId: string, param: string, label: string, value: number | string | null, unit: string, opts: Partial<Reading> = {}): Reading {
  return { key: `${assetId}:${param}`, assetId, param, label, value, unit, observedAt: w.t, mode: 'simulated', quality: 'good', source: SRC, model: MODEL_VERSION, ...opts }
}

export function readingsFor(w: World, id: string): Reading[] {
  const a = ASSET_BY_ID.get(id)
  if (id === 'SS-01') {
    const s = w.substation
    return [
      r(w, id, 'P', 'Active power', s.P, 'MW', { decimals: 2 }),
      r(w, id, 'Q', 'Reactive power', s.Q, 'Mvar', { decimals: 2, mode: 'calculated', formula: 'Q = √(S² − P²)' }),
      r(w, id, 'V', 'Busbar voltage', s.V, 'kV', { decimals: 2 }),
      r(w, id, 'f', 'Frequency', s.freq, 'Hz', { decimals: 2 }),
      ...(['F1', 'F2', 'F3'] as const).map((f) => r(w, id, `I_${f}`, `${f} current`, w.feeders[f].I, 'A', { decimals: 0, mode: 'calculated', formula: 'I = S / (√3 · 11 kV)' })),
    ]
  }
  if (a?.type.startsWith('Transformer')) {
    const t = w.tx[id]
    return [
      r(w, id, 'status', 'Supply state', t.energized ? 'Energized' : 'De-energized', ''),
      r(w, id, 'S', 'Apparent power', t.S, 'kVA', { decimals: 0 }),
      r(w, id, 'loading', 'Loading', t.loading, '%', { decimals: 1, mode: 'calculated', formula: 'Loading = S / S_rated × 100' }),
      r(w, id, 'I', 'LV line current', t.I, 'A', { decimals: 0, mode: 'calculated', formula: 'I = S / (√3 · 415 V)' }),
      r(w, id, 'oilTemp', 'Top-oil temperature', t.oilTemp, '°C', { decimals: 1, formula: 'IEC 60076-7 style first-order thermal model' }),
      r(w, id, 'energy', 'Energy since start', t.energyKWh, 'kWh', { decimals: 0, mode: 'calculated', formula: 'E = Σ P·Δt' }),
    ]
  }
  if (id === 'PS-01' || id === 'PS-02') {
    const p = id === 'PS-01' ? w.ps01 : w.ps02
    return [
      r(w, id, 'status', 'Pump status', p.status, ''),
      r(w, id, 'flow', 'Flow rate', p.flowLs, 'L/s', { decimals: 0 }),
      r(w, id, 'kW', 'Pump power', p.kW, 'kW', { decimals: 0, mode: 'calculated', formula: 'P = ρ·g·Q·H / η' }),
      r(w, id, 'kWhm3', 'Specific energy', p.kWhPerM3, 'kWh/m³', { decimals: 3, mode: 'calculated', formula: 'E = P / Q' }),
      ...(id === 'PS-01' ? [r(w, id, 'pumps', 'Pumps running', w.ps01.pumpsOn, '')] : []),
    ]
  }
  if (id === 'R-01') {
    return [
      r(w, id, 'levelPct', 'Level', w.reservoir.levelPct, '%', { decimals: 1 }),
      r(w, id, 'levelM', 'Water depth', w.reservoir.levelM, 'm', { decimals: 2 }),
      r(w, id, 'volume', 'Stored volume', w.reservoir.volume, 'm³', { decimals: 0, mode: 'calculated', formula: 'dV/dt = Q_in − Q_out' }),
    ]
  }
  if (id === 'BSP-01') return [r(w, id, 'flow', 'Supply flow', w.ps01.flowLs, 'L/s', { decimals: 0 })]
  if (id.startsWith('WZ-')) {
    const z = w.zones[id]
    return [
      r(w, id, 'pressure', 'Representative pressure', z.pressure, 'kPa', { decimals: 0, mode: 'calculated', formula: 'p = ρ·g·(H_supply − z − k·Q²)' }),
      r(w, id, 'demand', 'Demand', z.demand, 'L/s', { decimals: 1 }),
      r(w, id, 'served', 'Supplied', z.served, 'L/s', { decimals: 1 }),
    ]
  }
  if (REACHES.some((x) => x.id === id)) {
    const s = w.reaches[id]
    return [
      r(w, id, 'q', 'Channel flow', s.q, 'm³/s', { decimals: 2, mode: 'calculated', formula: 'Rational method Q = C·i·A/360, lagged' }),
      r(w, id, 'level', 'Water level', s.level, 'm', { decimals: 2, mode: 'calculated', formula: 'h ∝ Q^0.6 (Manning, wide channel)' }),
      r(w, id, 'fill', 'Capacity used', s.fill, '%', { decimals: 0, mode: 'calculated' }),
      r(w, id, 'overflow', 'Overtopping flow', s.overflow, 'm³/s', { decimals: 2, mode: 'calculated' }),
    ]
  }
  if (id.startsWith('FC-')) {
    const f = w.flood[id]
    return [
      r(w, id, 'depth', 'Flood depth', f.depth, 'm', { decimals: 2, mode: 'calculated', formula: 'depth = ponded volume / storage area' }),
      r(w, id, 'volume', 'Ponded volume', f.volume, 'm³', { decimals: 0, mode: 'calculated' }),
    ]
  }
  if (id.startsWith('RG-')) {
    const g = w.gauges[id]
    return [
      r(w, id, 'intensity', 'Rainfall intensity', g.value, 'mm/h', { decimals: 1, quality: g.stale ? 'stale' : 'good', observedAt: g.lastUpdate }),
      r(w, id, 'accum', 'Accumulated rainfall', g.accum, 'mm', { decimals: 1, quality: g.stale ? 'stale' : 'good', observedAt: g.lastUpdate }),
    ]
  }
  if (id.startsWith('TC-')) {
    const c = w.counters[id] ?? { flow: 0, speed: 0 }
    return [
      r(w, id, 'flow', 'Vehicle flow', c.flow, 'veh/h', { decimals: 0 }),
      r(w, id, 'speed', 'Average speed', c.speed, 'km/h', { decimals: 0, mode: 'calculated', formula: 'BPR: t = t₀(1 + 0.15(v/c)⁴)' }),
    ]
  }
  if (id.startsWith('ENV-')) {
    const e = w.env[id]
    return [
      r(w, id, 'pm25', 'PM2.5', e.pm25, 'µg/m³', { decimals: 1 }),
      r(w, id, 'temp', 'Air temperature', e.temp, '°C', { decimals: 1 }),
      r(w, id, 'rh', 'Relative humidity', e.rh, '%', { decimals: 0 }),
      r(w, id, 'noise', 'Noise level', e.noise, 'dB(A)', { decimals: 0 }),
      r(w, id, 'wind', 'Wind speed', e.wind, 'm/s', { decimals: 1 }),
    ]
  }
  if (id.startsWith('CP-')) {
    const b = w.waste.bins[id]
    return [
      r(w, id, 'fill', 'Bin fill level', b.fill, '%', { decimals: 0 }),
      r(w, id, 'last', 'Last collected', b.lastCollected ? new Date(b.lastCollected + 3 * 3600_000).toISOString().slice(11, 16) + ' EAT' : 'Not this session', ''),
    ]
  }
  if (id === 'TS-01') return [r(w, id, 'tonnes', 'Received today', w.waste.tonnesToday, 't', { decimals: 1, mode: 'calculated' })]
  if (id.startsWith('WV-')) {
    const v = w.waste.vehicles[id]
    return [
      r(w, id, 'status', 'Status', v.status === 'driving' ? `Driving to ${v.target}` : v.status === 'collecting' ? `Collecting at ${v.target}` : v.status === 'unloading' ? 'Unloading at TS-01' : v.status === 'blocked' ? `Blocked (no open route to ${v.target})` : 'Idle at depot', ''),
      r(w, id, 'speed', 'Speed', v.speed, 'km/h', { decimals: 0 }),
      r(w, id, 'load', 'Load carried', v.loadT, 't', { decimals: 2 }),
      r(w, id, 'completion', 'Route completion', routeCompletion(w.waste, id), '%', { decimals: 0, mode: 'calculated' }),
      r(w, id, 'distance', 'Distance today', v.distanceKm, 'km', { decimals: 1 }),
      r(w, id, 'fuel', 'Fuel used (est.)', v.fuelL, 'L', { decimals: 1, mode: 'calculated', formula: '0.38 L/km × distance' }),
    ]
  }
  if (id.startsWith('BLD-')) {
    const f = w.facilities[id]
    return [
      r(w, id, 'status', 'Power supply', f.supply === 'grid' ? 'Grid' : f.supply === 'backup' ? 'Backup generator' : 'No power', ''),
      r(w, id, 'kW', 'Electrical demand', f.kW, 'kW', { decimals: 0 }),
      r(w, id, 'eui', 'Power intensity', f.eui, 'W/m²', { decimals: 1, mode: 'calculated', formula: 'demand / floor area' }),
      r(w, id, 'water', 'Water use', f.waterLs, 'L/s', { decimals: 2 }),
      r(w, id, 'energy', 'Energy since start', f.energyKWh, 'kWh', { decimals: 0, mode: 'calculated', formula: 'E = Σ P·Δt' }),
    ]
  }
  if (id.startsWith('TL-')) {
    const g = w.signals[id]
    if (!g) return []
    return [
      r(w, id, 'status', 'Controller', g.dark ? 'Dark (no power)' : 'Operating, fixed time', ''),
      r(w, id, 'delay', 'Worst approach delay', g.delay, 's/veh', { decimals: 0, mode: 'calculated', formula: g.dark ? 'all-way stop: 30 s + 90 s × v/c' : 'Webster: d = 0.5·C·(1 − g/C)² / (1 − x·g/C)' }),
    ]
  }
  const seg = ROAD_BY_ID.get(id)
  if (seg) {
    const s = w.segs[id]
    return [
      r(w, id, 'flow', 'Modelled flow', s.flow, 'veh/h', { decimals: 0 }),
      r(w, id, 'cap', 'Effective capacity', s.cap, 'veh/h', { decimals: 0, mode: 'calculated' }),
      r(w, id, 'vc', 'Volume / capacity', isFinite(s.vc) ? s.vc : null, '', { decimals: 2, mode: 'calculated' }),
      r(w, id, 'speed', 'Average speed', s.speed, 'km/h', { decimals: 0, mode: 'calculated', formula: 'BPR: t = t₀(1 + 0.15(v/c)⁴)' }),
      r(w, id, 'depth', 'Water on carriageway', s.depth, 'm', { decimals: 2, mode: 'calculated' }),
    ]
  }
  return []
}

/** Primary parameter per asset used for sparklines and history. */
export const PRIMARY_PARAMS: Record<string, string[]> = {}
export function historyKeys(): string[] {
  const keys: string[] = []
  const add = (id: string, ...ps: string[]) => ps.forEach((p) => keys.push(`${id}:${p}`))
  add('SS-01', 'P', 'V', 'f', 'I_F1', 'I_F2', 'I_F3')
  for (const t of TRANSFORMERS) add(t.id, 'S', 'loading', 'oilTemp', 'I')
  add('PS-01', 'flow', 'kW', 'kWhm3'); add('PS-02', 'flow', 'kW', 'kWhm3')
  add('R-01', 'levelPct', 'levelM', 'volume'); add('BSP-01', 'flow')
  for (const z of ['WZ-A', 'WZ-B', 'WZ-C']) add(z, 'pressure', 'demand', 'served')
  for (const rc of REACHES) add(rc.id, 'q', 'level', 'fill', 'overflow')
  for (const f of ['FC-1', 'FC-2', 'FC-3']) add(f, 'depth', 'volume')
  for (const g of ['RG-01', 'RG-02']) add(g, 'intensity', 'accum')
  for (const c of ['TC-01', 'TC-02', 'TC-03', 'TC-04']) add(c, 'flow', 'speed')
  for (const e of ['ENV-01', 'ENV-02', 'ENV-03']) add(e, 'pm25', 'temp', 'rh', 'noise', 'wind')
  for (const c of COLLECTION_POINTS) add(c.id, 'fill')
  add('TS-01', 'tonnes')
  for (const v of WASTE_VEHICLES) add(v.id, 'speed', 'load', 'completion', 'distance', 'fuel')
  for (const f of FACILITIES) add(f.id, 'kW', 'eui', 'water', 'energy')
  return keys
}

/** Numeric value lookup by key, used by the history sampler. */
export function valueOf(w: World, key: string): number | null {
  const [id, p] = key.split(':')
  const rd = readingsFor(w, id).find((x) => x.param === p)
  if (!rd || typeof rd.value !== 'number' || !isFinite(rd.value)) return null
  return rd.value
}
