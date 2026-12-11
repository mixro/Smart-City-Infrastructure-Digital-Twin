/**
 * Engineering calculations used by the simulation engine.
 * Pure functions only: no UI, no state. Every function documents units.
 * These are simplified textbook models suitable for an illustrative digital twin,
 * not for design or operational decisions.
 */

export const RHO_WATER = 1000 // kg/m³
export const G = 9.81 // m/s²
export const SQRT3 = Math.sqrt(3)

// ---------- Electrical ----------

/** Three-phase apparent power S = √3·V_L·I_L. V in volts, I in amps → VA. */
export function apparentPower3ph(vLineV: number, iLineA: number): number {
  return SQRT3 * vLineV * iLineA
}

/** Three-phase active power P = √3·V_L·I_L·cosφ → W. */
export function activePower3ph(vLineV: number, iLineA: number, powerFactor: number): number {
  return SQRT3 * vLineV * iLineA * powerFactor
}

/** Line current from apparent power: I = S / (√3·V_L). S in VA, V in volts → A. */
export function lineCurrent3ph(sVA: number, vLineV: number): number {
  if (vLineV <= 0) return 0
  return sVA / (SQRT3 * vLineV)
}

/** Reactive power Q = √(S² − P²) in the same unit as inputs. */
export function reactivePower(s: number, p: number): number {
  return Math.sqrt(Math.max(0, s * s - p * p))
}

/** Transformer loading (%) = load S / rated S × 100. */
export function transformerLoadingPct(loadKVA: number, ratedKVA: number): number {
  if (ratedKVA <= 0) return NaN
  return (loadKVA / ratedKVA) * 100
}

/** Energy over an interval (kWh) for constant power over dt seconds (rectangle rule). */
export function energyKWh(powerKW: number, dtSeconds: number): number {
  return (powerKW * dtSeconds) / 3600
}

/**
 * Ultimate top-oil temperature rise over ambient (°C), IEC 60076-7 style simplification:
 * Δθ = Δθ_rated · ((K²·R + 1)/(R + 1))^n
 * K = per-unit load, R = ratio of load losses to no-load losses, n = oil exponent.
 */
export function topOilRise(K: number, ratedRiseC = 55, R = 6, n = 0.8): number {
  return ratedRiseC * Math.pow((K * K * R + 1) / (R + 1), n)
}

/** First-order lag step toward a target with time constant tau (same time unit as dt). Exact discretisation. */
export function firstOrder(current: number, target: number, dt: number, tau: number): number {
  if (tau <= 0) return target
  return target + (current - target) * Math.exp(-dt / tau)
}

// ---------- Water ----------

/** Pump shaft power (kW) P = ρ·g·Q·H / η. Q in m³/s, H in m, η 0..1. */
export function pumpPowerKW(qM3s: number, headM: number, efficiency: number): number {
  if (efficiency <= 0) return 0
  return (RHO_WATER * G * qM3s * headM) / efficiency / 1000
}

/** Specific energy (kWh/m³) = P / Q, with Q converted to m³/h. */
export function energyPerM3(powerKW: number, qM3s: number): number {
  if (qM3s <= 0) return 0
  return powerKW / (qM3s * 3600)
}

/** Hydrostatic pressure (kPa) from head (m of water). */
export function headToKPa(headM: number): number {
  return (RHO_WATER * G * headM) / 1000
}

/** Head loss (m) using a lumped quadratic resistance h = k·Q². Q in L/s, k in m/(L/s)². */
export function quadraticHeadLoss(qLs: number, k: number): number {
  return k * qLs * qLs
}

// ---------- Drainage ----------

/** Rational method peak runoff Q = C·i·A / 360 with A in hectares, i in mm/h → m³/s. */
export function rationalRunoff(C: number, intensityMmH: number, areaHa: number): number {
  return (C * intensityMmH * areaHa) / 360
}

/**
 * Flow depth in an open channel approximated from Manning's equation for a wide channel:
 * depth ∝ Q^0.6, scaled so Q = Qcap gives the full depth. Above capacity depth is capped at full.
 */
export function channelDepth(q: number, qCap: number, fullDepthM: number): number {
  if (qCap <= 0 || q <= 0) return 0
  return fullDepthM * Math.min(1, Math.pow(q / qCap, 0.6))
}

// ---------- Traffic ----------

/** BPR link performance function t = t0·(1 + α·(v/c)^β). */
export function bprTravelTime(freeFlowTime: number, volume: number, capacity: number, alpha = 0.15, beta = 4): number {
  if (capacity <= 0) return Infinity
  return freeFlowTime * (1 + alpha * Math.pow(volume / capacity, beta))
}

export type CongestionLevel = 'free' | 'moderate' | 'heavy' | 'severe' | 'closed'

/** Congestion category from volume/capacity ratio (documented thresholds). */
export function congestionLevel(vc: number, closed = false): CongestionLevel {
  if (closed) return 'closed'
  if (vc < 0.6) return 'free'
  if (vc < 0.85) return 'moderate'
  if (vc < 1.0) return 'heavy'
  return 'severe'
}

/**
 * Road capacity factor from flood depth on the carriageway (simplified, illustrative):
 * < 0.10 m no effect; 0.10–0.30 m linear reduction to 20 %; ≥ 0.30 m impassable (0).
 */
export function floodCapacityFactor(depthM: number): number {
  if (depthM < 0.1) return 1
  if (depthM >= 0.3) return 0
  return 1 - ((depthM - 0.1) / 0.2) * 0.8
}

/** Capacity reduction from rainfall intensity: ~0.25 % per mm/h, floored at 80 %. */
export function rainCapacityFactor(intensityMmH: number): number {
  return Math.max(0.8, 1 - 0.0025 * intensityMmH)
}

// ---------- Graph ----------

export interface Edge { id: string; a: string; b: string; oneway?: boolean }

/**
 * Dijkstra shortest path (binary heap) with a weight function (Infinity = closed).
 * One-way edges are only used from a to b. If one-way rules leave no path (for example a gateway
 * one-way street cut by the zone boundary), the search is repeated treating every edge as two-way.
 */
export function shortestPath(
  edges: Edge[],
  from: string,
  to: string,
  weight: (edgeId: string) => number,
): { cost: number; edges: string[] } {
  const r = dijkstra(edges, from, to, weight, true)
  return isFinite(r.cost) ? r : dijkstra(edges, from, to, weight, false)
}

function dijkstra(edges: Edge[], from: string, to: string, weight: (edgeId: string) => number, directed: boolean): { cost: number; edges: string[] } {
  const adj = new Map<string, { n: string; e: string }[]>()
  const push = (u: string, n: string, e: string) => { let l = adj.get(u); if (!l) adj.set(u, (l = [])); l.push({ n, e }) }
  for (const e of edges) {
    push(e.a, e.b, e.id)
    if (!directed || !e.oneway) push(e.b, e.a, e.id)
  }
  const dist = new Map<string, number>([[from, 0]])
  const prev = new Map<string, { n: string; e: string }>()
  const done = new Set<string>()
  const heap: [number, string][] = [[0, from]]
  const up = (i: number) => { while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
  const down = (i: number) => {
    for (;;) {
      const l = 2 * i + 1, r = l + 1
      let m = i
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l
      if (r < heap.length && heap[r][0] < heap[m][0]) m = r
      if (m === i) return
      ;[heap[m], heap[i]] = [heap[i], heap[m]]; i = m
    }
  }
  while (heap.length) {
    const [d, u] = heap[0]
    const last = heap.pop()!
    if (heap.length) { heap[0] = last; down(0) }
    if (done.has(u)) continue
    if (u === to) break
    done.add(u)
    for (const { n, e } of adj.get(u) ?? []) {
      const w = weight(e)
      if (!isFinite(w)) continue
      const nd = d + w
      if (nd < (dist.get(n) ?? Infinity)) { dist.set(n, nd); prev.set(n, { n: u, e }); heap.push([nd, n]); up(heap.length - 1) }
    }
  }
  const cost = dist.get(to) ?? Infinity
  const path: string[] = []
  if (isFinite(cost)) {
    let cur = to
    while (cur !== from) { const p = prev.get(cur)!; path.unshift(p.e); cur = p.n }
  }
  return { cost, edges: path }
}

/**
 * Webster uniform delay at a fixed-time signal (s/veh): d = 0.5·C·(1 − g/C)² / (1 − min(x, 0.98)·g/C).
 * C cycle (s), g effective green (s), x degree of saturation of the approach.
 */
export function websterDelay(cycle: number, green: number, x: number): number {
  const lam = Math.max(0.05, Math.min(1, green / cycle))
  return (0.5 * cycle * (1 - lam) ** 2) / (1 - Math.min(Math.max(0, x), 0.98) * lam)
}
