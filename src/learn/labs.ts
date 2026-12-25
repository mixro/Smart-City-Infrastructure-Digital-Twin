/**
 * Interactive calculators used inside lessons. Each one calls the same functions as the simulation
 * engine, so what students work out here is what the city model does.
 */
import {
  activePower3ph, apparentPower3ph, bprTravelTime, channelDepth, energyPerM3, headToKPa, pumpPowerKW, quadraticHeadLoss,
  rationalRunoff, topOilRise, transformerLoadingPct, websterDelay,
} from '../engine/engineering'
import { evaluateRule, type AlertRule } from '../engine/alerts'
import { hashRandom } from '../engine/rng'

export type LabId = 'runoff' | 'channel' | 'power' | 'heat' | 'pump' | 'pressure' | 'tank' | 'congestion' | 'signal' | 'deadband'
export type Values = Record<string, number>
export interface LabInput { key: string; label: string; unit: string; min: number; max: number; step: number; value: number }
export interface LabOutput { label: string; value: number; unit: string; decimals: number; tone?: 'ok' | 'warn' | 'alarm'; note?: string }
export interface LabCurve {
  xLabel: string; yLabel: string
  points: (v: Values) => [number, number][]
  /** Where the current settings sit on the curve. */
  here?: (v: Values) => [number, number]
  limits?: (v: Values) => { y: number; label: string }[]
  /** Fixed top of the y axis, so moving a slider changes the curve and not the scale. */
  yMax?: number
}
export interface LabDef { title: string; task: string; inputs: LabInput[]; outputs: (v: Values) => LabOutput[]; curve?: LabCurve }

const range = (a: number, b: number, n = 60): number[] => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

/** Middle reach of the main channel in the city model. */
const CHANNEL = { capacity: 16, depth: 2.8 }
const blockedCapacity = (v: Values) => CHANNEL.capacity * (1 - (v.block / 100) * 0.6)

function deadbandSignal(v: Values): number[] {
  return range(0, 120, 120).map((m, i) => 78 + 6 * Math.sin((m / 120) * Math.PI) + (hashRandom(i, 5) - 0.5) * 2 * v.noise)
}
function countAlarms(v: Values): { raised: number; on: number } {
  const rule: AlertRule = { id: 'x', title: '', param: '', unit: '%', severity: 'medium', direction: 'above', raise: 80, clear: 80 - v.band }
  let active = false, raised = 0, on = 0
  for (const y of deadbandSignal(v)) {
    const next = evaluateRule(rule, y, active)
    if (next && !active) raised++
    if (next) on++
    active = next
  }
  return { raised, on }
}

export const LABS: Record<LabId, LabDef> = {
  runoff: {
    title: 'Runoff calculator',
    task: 'Set the rain to 40 mm/h, then change the ground from a park (0.2) to a paved market (0.9). How many times more water reaches the drain?',
    inputs: [
      { key: 'C', label: 'Runoff coefficient', unit: '', min: 0.1, max: 0.95, step: 0.05, value: 0.7 },
      { key: 'i', label: 'Rainfall intensity', unit: 'mm/h', min: 0, max: 120, step: 5, value: 40 },
      { key: 'A', label: 'Catchment area', unit: 'ha', min: 5, max: 120, step: 5, value: 60 },
    ],
    outputs: (v) => {
      const q = rationalRunoff(v.C, v.i, v.A)
      return [
        { label: 'Peak runoff', value: q, unit: 'm³/s', decimals: 2 },
        { label: 'Every minute', value: q * 60, unit: 'm³', decimals: 0, note: 'one cubic metre is 1,000 litres' },
      ]
    },
    curve: { xLabel: 'Rainfall intensity (mm/h)', yLabel: 'Runoff (m³/s)', yMax: 40, points: (v) => range(0, 120).map((i) => [i, rationalRunoff(v.C, i, v.A)]), here: (v) => [v.i, rationalRunoff(v.C, v.i, v.A)] },
  },
  channel: {
    title: 'Channel capacity calculator',
    task: 'Keep the flow at 13 m³/s. Find the blockage at which the channel starts to spill.',
    inputs: [
      { key: 'q', label: 'Flow arriving', unit: 'm³/s', min: 0, max: 25, step: 0.5, value: 13 },
      { key: 'block', label: 'Blocked by waste and silt', unit: '%', min: 0, max: 60, step: 5, value: 0 },
    ],
    outputs: (v) => {
      const cap = blockedCapacity(v), fill = (v.q / cap) * 100, spill = Math.max(0, v.q - cap)
      return [
        { label: 'Capacity left', value: cap, unit: 'm³/s', decimals: 1 },
        { label: 'Capacity used', value: fill, unit: '%', decimals: 0, tone: fill >= 100 ? 'alarm' : fill >= 80 ? 'warn' : 'ok' },
        { label: 'Water depth', value: channelDepth(v.q, cap, CHANNEL.depth), unit: 'm', decimals: 2 },
        { label: 'Spilling onto the street', value: spill, unit: 'm³/s', decimals: 1, tone: spill > 0 ? 'alarm' : 'ok' },
      ]
    },
    curve: {
      xLabel: 'Flow arriving (m³/s)', yLabel: 'Capacity used (%)', yMax: 250,
      points: (v) => range(0, 25).map((q) => [q, (q / blockedCapacity(v)) * 100]), here: (v) => [v.q, (v.q / blockedCapacity(v)) * 100],
      limits: () => [{ y: 100, label: 'full' }],
    },
  },
  power: {
    title: 'Three-phase power calculator',
    task: 'Compare 415 V with 11,000 V. How much current does each need to carry the same 500 kVA?',
    inputs: [
      { key: 'V', label: 'Line voltage', unit: 'V', min: 415, max: 11000, step: 5, value: 415 },
      { key: 'I', label: 'Line current', unit: 'A', min: 5, max: 1500, step: 5, value: 600 },
      { key: 'pf', label: 'Power factor', unit: '', min: 0.6, max: 1, step: 0.01, value: 0.9 },
    ],
    outputs: (v) => [
      { label: 'Apparent power S', value: apparentPower3ph(v.V, v.I) / 1000, unit: 'kVA', decimals: 0 },
      { label: 'Active power P', value: activePower3ph(v.V, v.I, v.pf) / 1000, unit: 'kW', decimals: 0 },
      { label: 'Current for 500 kVA at this voltage', value: 500000 / (Math.sqrt(3) * v.V), unit: 'A', decimals: 0 },
    ],
  },
  heat: {
    title: 'Transformer loading and temperature',
    task: 'On a 32 °C afternoon, how much load can a 500 kVA transformer carry before its oil settles above 90 °C?',
    inputs: [
      { key: 'S', label: 'Load', unit: 'kVA', min: 0, max: 750, step: 10, value: 350 },
      { key: 'rated', label: 'Transformer rating', unit: 'kVA', min: 315, max: 1000, step: 5, value: 500 },
      { key: 'amb', label: 'Air temperature', unit: '°C', min: 18, max: 40, step: 1, value: 32 },
    ],
    outputs: (v) => {
      const L = transformerLoadingPct(v.S, v.rated), T = v.amb + topOilRise(v.S / v.rated)
      return [
        { label: 'Loading', value: L, unit: '%', decimals: 0, tone: L >= 100 ? 'alarm' : L >= 95 ? 'warn' : 'ok' },
        { label: 'Oil temperature after several hours', value: T, unit: '°C', decimals: 0, tone: T >= 90 ? 'alarm' : 'ok' },
      ]
    },
    curve: {
      xLabel: 'Load (kVA)', yLabel: 'Oil temperature (°C)', yMax: 200,
      points: (v) => range(0, 750).map((s) => [s, v.amb + topOilRise(s / v.rated)]), here: (v) => [v.S, v.amb + topOilRise(v.S / v.rated)],
      limits: () => [{ y: 90, label: 'alarm 90 °C' }],
    },
  },
  pump: {
    title: 'Pump power calculator',
    task: 'Raise the lift from 25 m to 50 m. What happens to the energy needed for each cubic metre?',
    inputs: [
      { key: 'Q', label: 'Flow', unit: 'L/s', min: 10, max: 300, step: 5, value: 150 },
      { key: 'H', label: 'Height to lift (head)', unit: 'm', min: 5, max: 80, step: 1, value: 50 },
      { key: 'eta', label: 'Pump efficiency', unit: '%', min: 40, max: 85, step: 1, value: 72 },
    ],
    outputs: (v) => {
      const P = pumpPowerKW(v.Q / 1000, v.H, v.eta / 100)
      return [
        { label: 'Pump power', value: P, unit: 'kW', decimals: 0 },
        { label: 'Energy per cubic metre', value: energyPerM3(P, v.Q / 1000), unit: 'kWh/m³', decimals: 3 },
        { label: 'Energy in 24 hours', value: P * 24, unit: 'kWh', decimals: 0 },
      ]
    },
    curve: { xLabel: 'Height to lift (m)', yLabel: 'Pump power (kW)', yMax: 250, points: (v) => range(5, 80).map((H) => [H, pumpPowerKW(v.Q / 1000, H, v.eta / 100)]), here: (v) => [v.H, pumpPowerKW(v.Q / 1000, v.H, v.eta / 100)] },
  },
  pressure: {
    title: 'Tap pressure calculator',
    task: 'Start with the tank at 40 m and the houses at 10 m. Then increase the flow. Why do upper floors lose water in the morning rush?',
    inputs: [
      { key: 'tank', label: 'Water level in the tank', unit: 'm above sea', min: 15, max: 60, step: 1, value: 40 },
      { key: 'z', label: 'Ground level at the houses', unit: 'm above sea', min: 0, max: 40, step: 1, value: 10 },
      { key: 'Q', label: 'Flow in the pipe', unit: 'L/s', min: 0, max: 90, step: 1, value: 20 },
    ],
    outputs: (v) => {
      const loss = quadraticHeadLoss(v.Q, 0.0035), p = Math.max(0, headToKPa(v.tank - v.z - loss))
      return [
        { label: 'Head lost to friction', value: loss, unit: 'm', decimals: 1 },
        { label: 'Pressure at the taps', value: p, unit: 'kPa', decimals: 0, tone: p < 150 ? 'alarm' : 'ok', note: p < 150 ? 'below the 150 kPa alarm level' : undefined },
      ]
    },
    curve: {
      xLabel: 'Flow in the pipe (L/s)', yLabel: 'Pressure (kPa)', yMax: 600,
      points: (v) => range(0, 90).map((q) => [q, Math.max(0, headToKPa(v.tank - v.z - quadraticHeadLoss(q, 0.0035)))]), here: (v) => [v.Q, Math.max(0, headToKPa(v.tank - v.z - quadraticHeadLoss(v.Q, 0.0035)))],
      limits: () => [{ y: 150, label: 'low 150 kPa' }],
    },
  },
  tank: {
    title: 'Storage time calculator',
    task: 'Set the inflow to zero, as if the pump had failed. How long do repair teams have?',
    inputs: [
      { key: 'level', label: 'Reservoir level now', unit: '%', min: 5, max: 100, step: 1, value: 62 },
      { key: 'in', label: 'Pumped in', unit: 'L/s', min: 0, max: 300, step: 5, value: 150 },
      { key: 'out', label: 'Used by the city', unit: 'L/s', min: 20, max: 250, step: 5, value: 125 },
    ],
    outputs: (v) => {
      const vol = 4200 * v.level / 100, net = v.in - v.out
      const hours = net < 0 ? (vol * 1000) / -net / 3600 : Infinity
      return [
        { label: 'Water stored', value: vol, unit: 'm³', decimals: 0 },
        { label: 'Change in storage', value: (net * 3600) / 1000, unit: 'm³ per hour', decimals: 0, tone: net < 0 ? 'warn' : 'ok' },
        { label: 'Time until empty', value: hours, unit: 'hours', decimals: 1, tone: hours < 6 ? 'alarm' : 'ok', note: net >= 0 ? 'the tank is filling or steady' : undefined },
      ]
    },
    curve: {
      xLabel: 'Hours from now', yLabel: 'Reservoir level (%)', yMax: 100,
      points: (v) => range(0, 24).map((h) => [h, Math.max(0, Math.min(100, v.level + ((v.in - v.out) * 3.6 * h) / 42))]),
      limits: () => [{ y: 20, label: 'low 20 %' }],
    },
  },
  congestion: {
    title: 'Congestion calculator',
    task: 'Add 200 vehicles an hour when the road is quiet, then again when it is nearly full. Compare the extra minutes.',
    inputs: [
      { key: 'v', label: 'Traffic', unit: 'veh/h', min: 0, max: 2600, step: 50, value: 900 },
      { key: 'c', label: 'Road capacity', unit: 'veh/h', min: 600, max: 2600, step: 100, value: 1800 },
      { key: 'L', label: 'Road length', unit: 'km', min: 0.5, max: 10, step: 0.5, value: 5 },
    ],
    outputs: (v) => {
      const t0 = (v.L / 50) * 60, t = bprTravelTime(t0, v.v, v.c), vc = v.v / v.c
      return [
        { label: 'Volume / capacity', value: vc, unit: '', decimals: 2, tone: vc >= 1 ? 'alarm' : vc >= 0.85 ? 'warn' : 'ok' },
        { label: 'Travel time', value: t, unit: 'min', decimals: 1, note: `${t0.toFixed(1)} min on an empty road at 50 km/h` },
        { label: 'Average speed', value: v.L / (t / 60), unit: 'km/h', decimals: 0 },
      ]
    },
    curve: {
      xLabel: 'Traffic (veh/h)', yLabel: 'Travel time (min)',
      points: (v) => range(0, 2600).map((q) => [q, bprTravelTime((v.L / 50) * 60, q, v.c)]), here: (v) => [v.v, bprTravelTime((v.L / 50) * 60, v.v, v.c)],
    },
  },
  signal: {
    title: 'Traffic signal calculator',
    task: 'Give the main road more green time. Its drivers wait less. Who waits more?',
    inputs: [
      { key: 'C', label: 'Cycle length', unit: 's', min: 60, max: 150, step: 5, value: 100 },
      { key: 'g', label: 'Green for the main road', unit: 's', min: 15, max: 100, step: 1, value: 50 },
      { key: 'x', label: 'How full the main road is', unit: '%', min: 10, max: 95, step: 5, value: 60 },
    ],
    outputs: (v) => {
      const g = Math.min(v.g, v.C - 25), side = v.C - 10 - g
      return [
        { label: 'Main road: average wait', value: websterDelay(v.C, g, v.x / 100), unit: 's per vehicle', decimals: 0, note: g < v.g ? `green held at ${g} s so the side road keeps 15 s` : undefined },
        { label: 'Side road: green left', value: side, unit: 's', decimals: 0, note: '10 s of each cycle is amber and all-red' },
        { label: 'Side road: average wait', value: websterDelay(v.C, side, 0.5), unit: 's per vehicle', decimals: 0, note: 'with the side road half full' },
      ]
    },
    curve: {
      xLabel: 'Green for the main road (s)', yLabel: 'Main road wait (s)', yMax: 70,
      points: (v) => range(15, v.C - 25).map((g) => [g, websterDelay(v.C, g, v.x / 100)]), here: (v) => { const g = Math.min(v.g, v.C - 25); return [g, websterDelay(v.C, g, v.x / 100)] },
    },
  },
  deadband: {
    title: 'Alarm deadband experiment',
    task: 'The alarm sounds at 80 %. With no deadband, count the alarms. Then widen the deadband until the operator hears only one.',
    inputs: [
      { key: 'band', label: 'Deadband (clears this far below 80 %)', unit: '%', min: 0, max: 12, step: 1, value: 0 },
      { key: 'noise', label: 'Sensor noise', unit: '± %', min: 0, max: 5, step: 0.5, value: 3 },
    ],
    outputs: (v) => {
      const a = countAlarms(v)
      return [
        { label: 'Alarms raised in 2 hours', value: a.raised, unit: '', decimals: 0, tone: a.raised > 3 ? 'alarm' : a.raised > 1 ? 'warn' : 'ok' },
        { label: 'Time in alarm', value: a.on, unit: 'min', decimals: 0 },
      ]
    },
    curve: {
      xLabel: 'Minutes', yLabel: 'Channel level (%)', yMax: 95, points: (v) => deadbandSignal(v).map((y, i) => [i, y]),
      limits: (v) => (v.band ? [{ y: 80, label: 'raise 80 %' }, { y: 80 - v.band, label: `clear ${80 - v.band} %` }] : [{ y: 80, label: 'raise and clear 80 %' }]),
    },
  },
}

export const defaults = (id: LabId): Values => Object.fromEntries(LABS[id].inputs.map((i) => [i.key, i.value]))
