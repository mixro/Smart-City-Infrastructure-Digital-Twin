/**
 * Demonstration city model for central Dar es Salaam.
 *
 * EVERYTHING HERE IS SAMPLE DATA. Layouts, ratings, capacities and names are invented for
 * demonstration. They do not represent TANESCO, DAWASA, TANROADS or any real asset. The road
 * network follows the real streets (OpenStreetMap data); cables, pipes and drains are schematic.
 */
import { hashRandom } from './rng'
import { type XY, dist, pointAlong, pointInPolygon, polygonArea, polylineLength } from './geo'
import roadData from '../data/roads.json'
import utilData from '../data/utilities.json'
import placementData from '../data/placements.json'
import { shortestPath } from './engineering'

export type Dept = 'transport' | 'electrical' | 'water' | 'drainage' | 'environment' | 'waste' | 'buildings'
export type DataMode = 'verified' | 'calculated' | 'simulated' | 'live' | 'unknown'
export type LocationAccuracy = 'surveyed' | 'approximate' | 'schematic'

export const DEPT_LABEL: Record<Dept, string> = {
  transport: 'Transportation',
  electrical: 'Electrical',
  water: 'Water supply',
  drainage: 'Drainage & flood',
  environment: 'Environment',
  waste: 'Waste',
  buildings: 'Buildings & facilities',
}

export interface Attr { label: string; value: number | string; unit?: string }

export interface AssetDef {
  id: string
  name: string
  type: string
  dept: Dept
  pos: XY
  attrs: Attr[]
  related: string[]
  floodCell?: string
  description: string
}

// ---------------- Roads ----------------
// Real street network of central Dar es Salaam (Kariakoo, Upanga, city centre), extracted from
// OpenStreetMap via Overture Maps and bundled as static data (see scripts/mapdata). Capacities,
// lanes and speeds are assumed per road class: they are not surveyed values.
export type RoadClass = 'arterial' | 'collector' | 'local'
export type HighwayClass = 'trunk' | 'primary' | 'secondary' | 'tertiary' | 'unclassified' | 'residential' | 'living_street'

export interface RoadSeg {
  id: string
  name: string
  a: string
  b: string
  pts: XY[]
  cls: RoadClass
  hw: HighwayClass
  oneway: boolean // true: travel only from a to b
  lanes: number // per carriageway
  width: number // carriageway width (m): mapped where tagged, otherwise assumed for the class and fitted between building fronts
  capacity: number // veh/h, both directions (one direction when oneway)
  freeSpeed: number // km/h
  length: number // m
  floodCell?: string
}

interface RoadData { nodes: [string, number, number][]; edges: Omit<RoadSeg, 'length'>[] }
const ROAD_DATA = roadData as unknown as RoadData

export const NODE_POS = new Map<string, XY>(ROAD_DATA.nodes.map(([id, x, y]) => [id, [x, y] as XY]))
export const nodePos = (id: string): XY => NODE_POS.get(id) ?? [0, 0]

export const ROADS: RoadSeg[] = ROAD_DATA.edges.map((e) => ({ ...e, pts: e.pts as XY[], length: polylineLength(e.pts as XY[]) }))
export const ROAD_BY_ID = new Map(ROADS.map((r) => [r.id, r]))

export const HW_RANK: Record<HighwayClass, number> = { trunk: 6, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 1, living_street: 0 }
export const HW_LABEL: Record<HighwayClass, string> = { trunk: 'Trunk road', primary: 'Primary road', secondary: 'Secondary road', tertiary: 'Tertiary road', unclassified: 'Minor road', residential: 'Residential street', living_street: 'Living street' }

/** Point half-way along a road segment. */
export function roadMid(s: RoadSeg): XY { return pointAlong(s.pts, s.length / 2).p }

/** Distance from the centreline to the lane a vehicle drives in, to the left of travel (Tanzania keeps left). */
export function laneOffset(s: RoadSeg, inner = false): number {
  if (s.oneway) return s.lanes < 2 ? 0 : (inner ? -1 : 1) * (s.width / 4)
  return s.width / 4
}

/** Nearest road node to p, optionally only nodes touching a road of at least the given rank. */
export function nearestNode(p: XY, minRank = 0): string {
  let best = '', bd = Infinity
  const ok = new Set<string>()
  for (const s of ROADS) if (HW_RANK[s.hw] >= minRank) { ok.add(s.a); ok.add(s.b) }
  for (const [id, q] of NODE_POS) { if (!ok.has(id)) continue; const d = dist(p, q); if (d < bd) { bd = d; best = id } }
  return best
}

/** Nearest road segment to p with at least the given rank. */
export function nearestRoad(p: XY, minRank = 0): string {
  let best = ROADS[0].id, bd = Infinity
  for (const s of ROADS) { if (HW_RANK[s.hw] < minRank) continue; const d = distToPolyline(p, s.pts); if (d < bd) { bd = d; best = s.id } }
  return best
}

export function distToPolyline(p: XY, pts: XY[]): number {
  let best = Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
    const dx = bx - ax, dy = by - ay
    const L2 = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2))
    best = Math.min(best, Math.hypot(p[0] - (ax + dx * t), p[1] - (ay + dy * t)))
  }
  return best
}

// ---------------- Mapped context (real geometry from OpenStreetMap via Overture Maps) ----------------
interface UtilData {
  reaches: Record<string, XY[]>
  river: { name: string; width: number; pts: XY[] }[]
  ponds: { name: string; poly: XY[] }[]
  drains: XY[][]
  floodCells: Record<string, { poly: XY[]; center: XY; reach: string }>
  catchments: Record<string, XY[]>
  waterZones: Record<string, XY[]>
  substation: { pos: XY; poly: XY[]; hv: XY[][]; towers: XY[] }
  osmSignals: XY[]
  waterTowers: XY[]
  facilities: Record<string, { name: string | null; poly: XY[]; pos: XY; l: number; w: number; angle: number; footprintM2: number }>
}
export const UTIL = utilData as unknown as UtilData
/** Rivers, ponds and minor drains as mapped (context layers, not modelled). */
export const RIVERS = UTIL.river
export const PONDS = UTIL.ponds
export const MINOR_DRAINS = UTIL.drains
export const SUBSTATION_POLY = UTIL.substation.poly
/** The two mapped 132 kV circuits, each from the zone edge to the substation, and the mapped towers. */
export const HV_LINES: XY[][] = UTIL.substation.hv
export const HV_TOWERS: XY[] = UTIL.substation.towers

/** Modelled equipment positions: clear ground beside real streets (scripts/mapdata/place_assets.py). */
interface Placement { pos: XY; angle: number; node?: string }
const PLACED = placementData as unknown as { assets: Record<string, Placement>; streetlights: [number, number, number][] }
const at = (id: string): XY => PLACED.assets[id].pos
/** Direction (rad, from +x) of the street an asset stands beside, so equipment can be drawn square to it. */
export const facing = (id: string): number => PLACED.assets[id]?.angle ?? 0

/** Nearest point on a street to p: the segment, and the distance along it. */
function onStreet(p: XY, minRank = 1): { seg: RoadSeg; s: number; q: XY } {
  let best = { seg: ROADS[0], s: 0, q: ROADS[0].pts[0] }, bd = Infinity
  for (const seg of ROADS) {
    if (HW_RANK[seg.hw] < minRank) continue
    let run = 0
    for (let i = 1; i < seg.pts.length; i++) {
      const [ax, ay] = seg.pts[i - 1], [bx, by] = seg.pts[i]
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (L * L)))
      const q: XY = [ax + dx * t, ay + dy * t]
      const d = dist(p, q)
      if (d < bd) { bd = d; best = { seg, s: run + t * L, q } }
      run += L
    }
  }
  return best
}

/** Part of a polyline between distances s0 and s1 (s0 < s1). */
function slice(pts: XY[], s0: number, s1: number): XY[] {
  const out: XY[] = [pointAlong(pts, s0).p]
  let run = 0
  for (let i = 1; i < pts.length; i++) {
    run += dist(pts[i - 1], pts[i])
    if (run > s0 + 0.1 && run < s1 - 0.1) out.push(pts[i])
  }
  out.push(pointAlong(pts, s1).p)
  return out
}

/** Offset a polyline sideways (positive = left of travel), with mitred corners. */
function offsetLine(pts: XY[], off: number[]): XY[] {
  const p = pts.filter((q, i) => i === 0 || dist(q, pts[i - 1]) > 0.05)
  const o = off.filter((_, i) => i === 0 || dist(pts[i], pts[i - 1]) > 0.05)
  if (p.length < 2) return p
  return p.map((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)]
    const h0 = i > 0 ? Math.atan2(q[1] - a[1], q[0] - a[0]) : Math.atan2(b[1] - q[1], b[0] - q[0])
    const h1 = i < p.length - 1 ? Math.atan2(b[1] - q[1], b[0] - q[0]) : h0
    let turn = h1 - h0
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))
    const h = h0 + turn / 2, k = o[i] / Math.max(0.5, Math.cos(turn / 2))
    return [q[0] - Math.sin(h) * k, q[1] + Math.cos(h) * k] as XY
  })
}

/**
 * Route between two points along the real street network (utilities are usually laid in the road
 * reserve). Leaves a at right angles to its street, follows the street to b, and joins b the same way.
 * 'cable' runs beside the kerb; 'pipe' runs under the edge of the carriageway on the other side.
 */
export function streetRoute(a: XY, b: XY, kind: 'cable' | 'pipe' = 'pipe'): XY[] {
  const A = onStreet(a), B = onStreet(b)
  const legs: { seg: RoadSeg; s0: number; s1: number; fwd: boolean }[] = []
  if (A.seg.id === B.seg.id) legs.push({ seg: A.seg, s0: Math.min(A.s, B.s), s1: Math.max(A.s, B.s), fwd: A.s <= B.s })
  else {
    const cost = (id: string) => ROAD_BY_ID.get(id)!.length * (HW_RANK[ROAD_BY_ID.get(id)!.hw] >= 3 ? 0.8 : 1)
    let best = { cost: Infinity, edges: [] as string[], from: '', to: '' }
    for (const from of [A.seg.a, A.seg.b]) for (const to of [B.seg.a, B.seg.b]) {
      const path = from === to ? { cost: 0, edges: [] as string[] } : shortestPath(STREET_EDGES, from, to, cost)
      const c = path.cost + (from === A.seg.a ? A.s : A.seg.length - A.s) + (to === B.seg.a ? B.s : B.seg.length - B.s)
      if (c < best.cost) best = { cost: c, edges: path.edges, from, to }
    }
    legs.push(best.from === A.seg.a ? { seg: A.seg, s0: 0, s1: A.s, fwd: false } : { seg: A.seg, s0: A.s, s1: A.seg.length, fwd: true })
    let node = best.from
    for (const id of best.edges) {
      const seg = ROAD_BY_ID.get(id)!
      legs.push({ seg, s0: 0, s1: seg.length, fwd: seg.a === node })
      node = seg.a === node ? seg.b : seg.a
    }
    legs.push(best.to === B.seg.a ? { seg: B.seg, s0: 0, s1: B.s, fwd: true } : { seg: B.seg, s0: B.s, s1: B.seg.length, fwd: false })
  }
  const pts: XY[] = [], off: number[] = []
  for (const l of legs) {
    if (l.s1 - l.s0 < 0.1) continue
    const part = slice(l.seg.pts, l.s0, l.s1)
    if (!l.fwd) part.reverse()
    // one-way carriageways: keep to the outer (left-hand) kerb, never the median
    const side = l.seg.oneway ? (l.fwd ? 1 : -1) : kind === 'cable' ? 1 : -1
    const o = side * (kind === 'cable' ? l.seg.width / 2 + 0.2 : Math.max(0.8, l.seg.width / 2 - 1))
    for (const q of part) { pts.push(q); off.push(o) }
  }
  if (pts.length < 2) return [a, b]
  return [a, ...offsetLine(pts, off), b]
}
const STREET_EDGES = ROADS.map((s) => ({ id: s.id, a: s.a, b: s.b }))

// ---------------- Drainage ----------------
// Channel centrelines are the real stream mapped through Mchikichini, Kariakoo west and Jangwani,
// flowing north towards the Msimbazi River. Capacities, depths and catchment runoff are sample values.
export interface Reach {
  id: string
  name: string
  pts: XY[]
  catchment: string
  downstream: string | null
  capacity: number // m³/s design capacity (sample)
  fullDepth: number // m
  floodCell: string | null
}
export interface Catchment { id: string; name: string; poly: XY[]; areaHa: number; runoffC: number }
export interface FloodCell { id: string; name: string; poly: XY[]; storageArea: number; center: XY }

const mkCatch = (id: string, name: string, C: number): Catchment => {
  const poly = UTIL.catchments[id]
  // modelled contributing area: the land nearest each reach, within ~0.5 km of it
  return { id, name, poly, areaHa: polygonArea(poly) / 10000, runoffC: C }
}

export const CATCHMENTS: Catchment[] = [
  mkCatch('C1', 'Mchikichini catchment (upper stream)', 0.7),
  mkCatch('C2', 'Kariakoo west catchment (middle stream)', 0.85),
  mkCatch('C3', 'Ilala west catchment (tributary)', 0.75),
  mkCatch('C4', 'Jangwani–Upanga catchment (lower stream)', 0.65),
]

const fc = (id: string, name: string, storageArea: number): FloodCell => ({ id, name, poly: UTIL.floodCells[id].poly, center: UTIL.floodCells[id].center, storageArea })
export const FLOOD_CELLS: FloodCell[] = [
  fc('FC-1', 'Low-lying stretch FC-1 (Mchikichini)', 8000),
  fc('FC-2', 'Low-lying stretch FC-2 (Jangwani)', 9000),
  fc('FC-3', 'Low-lying stretch FC-3 (Kariakoo west)', 9000),
]

const R = UTIL.reaches
export const REACHES: Reach[] = [
  { id: 'D1-N', name: 'Stream channel D1 · upper reach (Mchikichini)', pts: R['D1-N'], catchment: 'C1', downstream: 'D1-M', capacity: 6.5, fullDepth: 2.2, floodCell: 'FC-1' },
  { id: 'D2', name: 'Tributary channel D2 (Ilala west)', pts: R['D2'], catchment: 'C3', downstream: 'D1-M', capacity: 11, fullDepth: 1.8, floodCell: null },
  { id: 'D1-M', name: 'Stream channel D1 · middle reach (Kariakoo west)', pts: R['D1-M'], catchment: 'C2', downstream: 'D1-S', capacity: 16, fullDepth: 2.8, floodCell: 'FC-3' },
  { id: 'D1-S', name: 'Stream channel D1 · lower reach (Jangwani, to Msimbazi)', pts: R['D1-S'], catchment: 'C4', downstream: null, capacity: 18, fullDepth: 3.2, floodCell: 'FC-2' },
]

// ---------------- Electrical ----------------
// SS-01 is the 132 kV substation mapped in OpenStreetMap, fed by the two mapped 132 kV circuits.
// Its ratings, the 11 kV feeders and the transformers are sample data; feeder cables follow the streets.
export interface Feeder { id: string; name: string; color: string; lines: XY[][]; transformers: string[] }
export interface TransformerDef { id: string; feeder: string; pos: XY; ratedKVA: number; profile: 'residential' | 'commercial'; baseLoadPU: number; lights: number }

export const SUBSTATION_POS: XY = UTIL.substation.pos

export const TRANSFORMERS: TransformerDef[] = [
  { id: 'TX-01', feeder: 'F1', pos: at('TX-01'), ratedKVA: 630, profile: 'residential', baseLoadPU: 0.32, lights: 40 },
  { id: 'TX-02', feeder: 'F1', pos: at('TX-02'), ratedKVA: 500, profile: 'residential', baseLoadPU: 0.72, lights: 55 },
  { id: 'TX-03', feeder: 'F1', pos: at('TX-03'), ratedKVA: 1000, profile: 'commercial', baseLoadPU: 0.78, lights: 60 },
  { id: 'TX-04', feeder: 'F2', pos: at('TX-04'), ratedKVA: 630, profile: 'commercial', baseLoadPU: 0.5, lights: 45 },
  { id: 'TX-05', feeder: 'F2', pos: at('TX-05'), ratedKVA: 1000, profile: 'commercial', baseLoadPU: 0.82, lights: 70 },
  { id: 'TX-06', feeder: 'F2', pos: at('TX-06'), ratedKVA: 500, profile: 'residential', baseLoadPU: 0.8, lights: 50 },
  { id: 'TX-07', feeder: 'F3', pos: at('TX-07'), ratedKVA: 630, profile: 'residential', baseLoadPU: 0.74, lights: 50 },
  { id: 'TX-08', feeder: 'F3', pos: at('TX-08'), ratedKVA: 500, profile: 'residential', baseLoadPU: 0.86, lights: 45 },
  { id: 'TX-09', feeder: 'F3', pos: at('TX-09'), ratedKVA: 630, profile: 'commercial', baseLoadPU: 0.7, lights: 40 },
]
const TXP = (id: string) => TRANSFORMERS.find((t) => t.id === id)!.pos

/** Radial feeder: substation → first transformer → next …, each leg routed along streets. */
function feederLines(ids: string[]): XY[][] {
  const stops = [SUBSTATION_POS, ...ids.map(TXP)]
  return stops.slice(1).map((p, i) => streetRoute(stops[i], p, 'cable'))
}

export const FEEDERS: Feeder[] = [
  { id: 'F1', name: 'Feeder F1 (west and Jangwani)', color: '#f5b942', transformers: ['TX-01', 'TX-02', 'TX-03'], lines: feederLines(['TX-02', 'TX-01', 'TX-03']) },
  { id: 'F2', name: 'Feeder F2 (Mchikichini to Upanga)', color: '#f59e42', transformers: ['TX-04', 'TX-05', 'TX-06'], lines: feederLines(['TX-06', 'TX-04', 'TX-05']) },
  { id: 'F3', name: 'Feeder F3 (Kariakoo and city centre)', color: '#e8c35a', transformers: ['TX-07', 'TX-08', 'TX-09'], lines: feederLines(['TX-09', 'TX-08', 'TX-07']) },
]

// ---------------- Water ----------------
// R-01 stands on open ground in Upanga, near a cluster of mapped water towers; everything here is modelled.
export interface WaterZone { id: string; name: string; poly: XY[]; center: XY; baseDemandLs: number; elevation: number }
export const WATER_ZONES: WaterZone[] = [
  { id: 'WZ-A', name: 'Service zone A (Ilala west, Mchikichini)', poly: UTIL.waterZones['WZ-A'], center: [-750, -450], baseDemandLs: 42, elevation: 8 },
  { id: 'WZ-B', name: 'Service zone B (Jangwani, Upanga west)', poly: UTIL.waterZones['WZ-B'], center: [-350, 750], baseDemandLs: 36, elevation: 6 },
  { id: 'WZ-C', name: 'Service zone C (Kariakoo, city centre)', poly: UTIL.waterZones['WZ-C'], center: [600, 50], baseDemandLs: 46, elevation: 7 },
]
export const RESERVOIR = { id: 'R-01', capacityM3: 4200, depthM: 6, baseElevation: 38, pos: at('R-01') }

export const BSP_POS: XY = at('BSP-01')
export const PS01_POS: XY = at('PS-01')
export const PS02_POS: XY = at('PS-02')

export interface Main { id: string; name: string; pts: XY[]; zone?: string; diameterMm: number }
/** Where a trunk main ends: the street nearest the middle of the zone. */
const zc = (id: string) => onStreet(WATER_ZONES.find((z) => z.id === id)!.center, 2).q
export const WATER_MAINS: Main[] = [
  { id: 'WM-01', name: 'Rising main BSP-01 → PS-01 → R-01', pts: [...streetRoute(BSP_POS, PS01_POS), ...streetRoute(PS01_POS, RESERVOIR.pos).slice(1)], diameterMm: 450 },
  { id: 'WM-02', name: 'Trunk main R-01 → zone C', pts: streetRoute(RESERVOIR.pos, zc('WZ-C')), zone: 'WZ-C', diameterMm: 400 },
  { id: 'WM-03', name: 'Trunk main R-01 → zone A', pts: streetRoute(RESERVOIR.pos, zc('WZ-A')), zone: 'WZ-A', diameterMm: 300 },
  { id: 'WM-04', name: 'Suction main R-01 → PS-02', pts: streetRoute(RESERVOIR.pos, PS02_POS), diameterMm: 300 },
  { id: 'WM-05', name: 'Delivery main PS-02 → zone B', pts: streetRoute(PS02_POS, zc('WZ-B')), zone: 'WZ-B', diameterMm: 300 },
]

// ---------------- Streetlights ----------------
/** Modelled streetlight columns every ~40 m on the kerb of main roads, clear of buildings and side roads; each fed from the nearest transformer. */
export const STREETLIGHTS: { p: XY; arm: number; tx: string }[] = PLACED.streetlights.map(([x, y, arm]) => {
  let best = TRANSFORMERS[0], bd = Infinity
  for (const t of TRANSFORMERS) { const d = dist([x, y], t.pos); if (d < bd) { bd = d; best = t } }
  return { p: [x, y], arm, tx: best.id }
})

// ---------------- Traffic signals ----------------
// Signalised junctions: every signal mapped in OpenStreetMap, plus junctions where two different main
// roads (tertiary or higher) meet. Junction nodes closer than 40 m (dual carriageways) share one controller.
// Fixed-time two-phase plans; timings are assumed, not taken from the city's signal plans.
export const AMBER_S = 3
export const ALL_RED_S = 2

export interface SignalApproach {
  edge: string
  node: string // junction node the approach enters
  forward: boolean // travel direction along the edge (a → b)
  phase: 0 | 1
  stopS: number // stop-line distance along the edge, in the travel direction (m)
  heading: number // direction of travel at the stop line (rad, from +x)
}
export interface SignalDef {
  id: string
  name: string
  pos: XY
  nodes: string[]
  cycle: number // s
  green: [number, number] // s, phase 0 (main road) and phase 1 (side road)
  offset: number // s
  tx: string // transformer supplying the controller (no battery backup in the sample)
  approaches: SignalApproach[]
  pedestrian: boolean // phase 1 serves a pedestrian crossing, not a road
  mapped: boolean // a signal is mapped at this junction in OpenStreetMap (otherwise inferred)
}

function headingInto(s: RoadSeg, forward: boolean): number {
  const p = forward ? s.pts : [...s.pts].reverse()
  const a = p[p.length - 2], b = p[p.length - 1]
  return Math.atan2(b[1] - a[1], b[0] - a[0])
}

function buildSignals(): SignalDef[] {
  const inc = new Map<string, RoadSeg[]>()
  for (const s of ROADS) for (const n of [s.a, s.b]) { if (!inc.has(n)) inc.set(n, []); inc.get(n)!.push(s) }
  const named = (s: RoadSeg) => (s.name.startsWith('Unnamed') ? `${s.name}#${s.id}` : s.name.replace(/ (Road|Street|Avenue|Drive)$/, ''))
  const cand: string[] = []
  for (const [n, segs] of inc) {
    if (segs.length < 3) continue
    const major = new Map<string, number>()
    for (const s of segs) if (HW_RANK[s.hw] >= 3) major.set(named(s), Math.max(major.get(named(s)) ?? 0, HW_RANK[s.hw]))
    const ranks = [...major.values()].sort((a, b) => b - a)
    // roundabouts give way instead of using signals
    if (segs.some((s) => /round ?about|clock tower/i.test(s.name))) continue
    if (ranks.length >= 2 && ranks[0] >= 3 && ranks[1] >= 3) cand.push(n)
  }
  // junctions with a traffic signal mapped in OpenStreetMap are always signalised
  const mappedNodes = new Set<string>()
  for (const p of UTIL.osmSignals) {
    const n = nearestNode(p)
    if (dist(nodePos(n), p) < 30) { mappedNodes.add(n); if (!cand.includes(n)) cand.push(n) }
  }
  // cluster nearby junction nodes into one controller
  const clusters: string[][] = []
  const used = new Set<string>()
  for (const n of cand) {
    if (used.has(n)) continue
    const c = [n]; used.add(n)
    // grow the cluster link by link, so a wide junction between dual carriageways stays one junction
    for (let i = 0; i < c.length; i++) for (const m of cand) if (!used.has(m) && dist(nodePos(c[i]), nodePos(m)) < 42) { c.push(m); used.add(m) }
    clusters.push(c)
  }
  const out: SignalDef[] = []
  // signals mapped on different legs of one large junction (Morogoro / Bibi Titi Mohamed) share a controller
  const isMappedC = (c: string[]) => c.some((n) => mappedNodes.has(n))
  for (let i = 0; i < clusters.length; i++) for (let j = clusters.length - 1; j > i; j--)
    if (isMappedC(clusters[i]) && isMappedC(clusters[j]) && clusters[i].some((n) => clusters[j].some((m) => dist(nodePos(n), nodePos(m)) < 75))) clusters[i].push(...clusters.splice(j, 1)[0])
  const mappedAt = clusters.filter((c) => c.some((n) => mappedNodes.has(n))).flat().map(nodePos)
  for (const c of clusters) {
    // an inferred signal this close to a mapped one is the same junction, or a street that only changes name
    if (!c.some((n) => mappedNodes.has(n)) && mappedAt.some((q) => c.some((n) => dist(q, nodePos(n)) < 90))) continue
    const inC = new Set(c)
    const apps: (Omit<SignalApproach, 'phase'> & { rank: number; cap: number; len: number })[] = []
    for (const n of c) for (const s of inc.get(n) ?? []) {
      const forward = s.b === n
      const other = forward ? s.a : s.b
      if (inC.has(other)) continue // internal link of a dual-carriageway junction
      if (s.oneway && !forward) continue // one-way leaving the junction
      // stop line: 3 m short of the widest crossing carriageway
      const crossing = Math.max(0, ...(inc.get(n) ?? []).filter((x) => x.id !== s.id && x.name !== s.name).map((x) => x.width / 2))
      apps.push({ edge: s.id, node: n, forward, stopS: Math.max(s.length * 0.35, s.length - Math.max(6, crossing + 3)), heading: headingInto(s, forward), rank: HW_RANK[s.hw], cap: s.oneway ? s.capacity : s.capacity / 2, len: s.length })
    }
    const isMapped = c.some((n) => mappedNodes.has(n))
    if (apps.length < (isMapped ? 1 : 2)) continue
    const main = [...apps].sort((a, b) => b.rank - a.rank || b.len - a.len)[0]
    const phaseOf = (h: number): 0 | 1 => {
      let d = Math.abs(h - main.heading) % Math.PI
      if (d > Math.PI / 2) d = Math.PI - d
      return d < Math.PI / 4 ? 0 : 1
    }
    let approaches = apps.map(({ rank: _r, cap: _c, len: _l, ...a }) => ({ ...a, phase: phaseOf(a.heading) }))
    let pedestrian = false
    if (!approaches.some((a) => a.phase === 1)) {
      if (!isMapped) continue
      // mapped signal where all traffic runs one way: split by road name (merge), else a pedestrian crossing
      const mainName = ROAD_BY_ID.get(main.edge)!.name
      const byName = approaches.map((a) => ({ ...a, phase: (ROAD_BY_ID.get(a.edge)!.name === mainName ? 0 : 1) as 0 | 1 }))
      if (byName.some((a) => a.phase === 1)) approaches = byName
      else pedestrian = true
    }
    const maxRank = Math.max(...apps.map((a) => a.rank))
    const cycle = pedestrian ? 60 : maxRank >= 6 ? 120 : maxRank >= 5 ? 100 : maxRank >= 4 ? 80 : 60
    const avail = cycle - 2 * (AMBER_S + ALL_RED_S)
    const cap0 = apps.filter((_, i) => approaches[i].phase === 0).reduce((a, x) => a + x.cap, 0)
    const cap1 = apps.filter((_, i) => approaches[i].phase === 1).reduce((a, x) => a + x.cap, 0)
    const g0 = Math.round(Math.max(15, Math.min(avail - 15, (avail * cap0) / (cap0 + cap1))))
    const pos: XY = [c.reduce((a, n) => a + nodePos(n)[0], 0) / c.length, c.reduce((a, n) => a + nodePos(n)[1], 0) / c.length]
    const names = [...new Map(c.flatMap((n) => (inc.get(n) ?? []).filter((s) => !s.name.startsWith('Unnamed')).sort((a, b) => HW_RANK[b.hw] - HW_RANK[a.hw]).map((s) => [named(s), s.name] as const))).values()]
    if (!isMapped && names.length < 2) continue // one named street and a side lane: not signalised unless mapped
    let tx = TRANSFORMERS[0], bd = Infinity
    for (const t of TRANSFORMERS) { const d = dist(pos, t.pos); if (d < bd) { bd = d; tx = t } }
    out.push({ id: '', name: pedestrian ? `${names[0] ?? 'Unnamed road'} pedestrian crossing` : names.length >= 2 ? `${names[0]} / ${names[1]}` : `${names[0] ?? 'Unnamed'} junction`, pedestrian, pos, nodes: c, cycle, green: [g0, avail - g0], offset: 0, tx: tx.id, approaches, mapped: c.some((n) => mappedNodes.has(n)) })
  }
  out.sort((a, b) => b.pos[1] - a.pos[1] || a.pos[0] - b.pos[0])
  out.forEach((s, i) => { s.id = `TL-${String(i + 1).padStart(2, '0')}`; s.offset = Math.floor(hashRandom(i + 1, 77) * s.cycle) })
  return out
}

export const SIGNALS: SignalDef[] = buildSignals()
export const SIGNAL_BY_ID = new Map(SIGNALS.map((s) => [s.id, s]))
/** Signal approaches keyed by `${edgeId}:${forward ? 'f' : 'b'}`. */
export const APPROACH_AT = new Map<string, { sig: SignalDef; app: SignalApproach }>()
for (const sig of SIGNALS) for (const app of sig.approaches) APPROACH_AT.set(`${app.edge}:${app.forward ? 'f' : 'b'}`, { sig, app })

// ---------------- Assets register ----------------
const A = (label: string, value: number | string, unit?: string): Attr => ({ label, value, unit })

function floodCellAt(p: XY): string | undefined {
  return FLOOD_CELLS.find((f) => pointInPolygon(p, f.poly))?.id
}

// tag road segments that pass through flood cells (sample several points along each)
for (const s of ROADS) {
  for (let f = 0.1; f <= 0.9; f += 0.1) {
    const fc = floodCellAt(pointAlong(s.pts, s.length * f).p)
    if (fc) { s.floodCell = fc; break }
  }
}

export const TRAFFIC_COUNTERS: { id: string; seg: string }[] = [
  { id: 'TC-01', seg: nearestRoad([-600, 0], 3) },
  { id: 'TC-02', seg: nearestRoad([0, 150], 3) },
  { id: 'TC-03', seg: nearestRoad([600, 0], 6) },
  { id: 'TC-04', seg: nearestRoad([-1000, 600], 4) },
]

export const ENV_STATIONS: { id: string; pos: XY; nearSeg: string }[] = [
  { id: 'ENV-01', pos: at('ENV-01'), nearSeg: nearestRoad([-600, 40], 3) },
  { id: 'ENV-02', pos: at('ENV-02'), nearSeg: nearestRoad([420, 360], 3) },
  { id: 'ENV-03', pos: at('ENV-03'), nearSeg: nearestRoad([720, -760], 3) },
]
export const RAIN_GAUGES: { id: string; pos: XY }[] = [
  { id: 'RG-01', pos: at('RG-01') },
  { id: 'RG-02', pos: at('RG-02') },
]

// ---------------- Waste ----------------
export interface CollectionPoint { id: string; node: string; pos: XY; capacityT: number; rateFactor: number; label: string }
/** Kerbside bin, served from the street corner next to it. */
const cpAt = (id: string, f: number, label: string): CollectionPoint => ({ id, node: PLACED.assets[id].node!, pos: at(id), capacityT: 1.1, rateFactor: f, label })
export const COLLECTION_POINTS: CollectionPoint[] = [
  cpAt('CP-01', 0.9, 'Residential block NW'),
  cpAt('CP-02', 1.1, 'Mixed-use block'),
  cpAt('CP-03', 1.0, 'Commercial strip'),
  cpAt('CP-04', 0.8, 'Residential block E'),
  cpAt('CP-05', 0.9, 'Residential block S'),
  cpAt('CP-06', 1.0, 'Residential block SW'),
  cpAt('CP-07', 0.85, 'Residential block W'),
  cpAt('CP-08', 2.0, 'Kariakoo market area'),
]
export const TRANSFER_STATION = { id: 'TS-01', node: PLACED.assets['TS-01'].node!, pos: at('TS-01') }
export const WASTE_VEHICLES = [
  { id: 'WV-01', route: ['CP-01', 'CP-02', 'CP-08', 'CP-07', 'CP-06'], capacityT: 6 },
  { id: 'WV-02', route: ['CP-03', 'CP-08', 'CP-04', 'CP-05'], capacityT: 6 },
]

// ---------------- Buildings & public facilities ----------------
export interface FacilityDef { id: string; name: string; kind: string; pos: XY; floors: number; areaM2: number; tx: string; zone: string; peakKW: number; waterLs: number; backup: boolean; profile: 'hospital' | 'office' | 'school' | 'market' | 'terminal'; outline?: XY[]; mapped: boolean }
/** Facility at a real building mapped in OpenStreetMap (name and footprint); loads and supplies are sample values. */
function facility(id: string, kind: string, fallback: { name: string; pos: XY }, d: Omit<FacilityDef, 'id' | 'name' | 'kind' | 'pos' | 'zone' | 'mapped'>): FacilityDef {
  const m = UTIL.facilities[id]
  const pos = m ? m.pos : fallback.pos
  const zone = WATER_ZONES.find((z) => pointInPolygon(pos, z.poly))?.id ?? 'WZ-C'
  return { id, kind, name: m?.name ?? fallback.name, pos, zone, mapped: !!m, outline: m?.poly, ...d }
}
export const FACILITIES: FacilityDef[] = [
  facility('BLD-HOSP', 'Hospital', { name: 'Hospital', pos: [-280, 970] }, { floors: 4, areaM2: 9800, tx: 'TX-04', peakKW: 210, waterLs: 3.2, backup: true, profile: 'hospital' }),
  facility('BLD-SCH', 'School', { name: 'Primary school', pos: [-660, -385] }, { floors: 2, areaM2: 3600, tx: 'TX-06', peakKW: 45, waterLs: 0.9, backup: false, profile: 'school' }),
  facility('BLD-MKT', 'Market', { name: 'Kariakoo market', pos: [48, -350] }, { floors: 3, areaM2: 12000, tx: 'TX-09', peakKW: 120, waterLs: 1.6, backup: false, profile: 'market' }),
  facility('BLD-GOV', 'Government office', { name: 'Government office block', pos: [757, 125] }, { floors: 6, areaM2: 8200, tx: 'TX-07', peakKW: 160, waterLs: 1.1, backup: true, profile: 'office' }),
  facility('BLD-TERM', 'Railway station', { name: 'Railway station', pos: [1112, -687] }, { floors: 1, areaM2: 5200, tx: 'TX-08', peakKW: 70, waterLs: 0.8, backup: false, profile: 'terminal' }),
]

/** Kerbside point half-way along a segment (left of travel). */
function segMid(id: string): XY {
  const s = ROAD_BY_ID.get(id)!
  const { p, heading } = pointAlong(s.pts, s.length / 2)
  const off = s.width / 2 + 0.8
  return [p[0] - Math.sin(heading) * off, p[1] + Math.cos(heading) * off]
}

export const ASSETS: AssetDef[] = [
  { id: 'SS-01', name: 'Distribution substation SS-01', type: 'Substation 132/33/11 kV', dept: 'electrical', pos: SUBSTATION_POS,
    attrs: [A('Incoming lines (mapped)', '2 × 132', 'kV'), A('Transformation (sample)', '132/33/11', 'kV'), A('Firm capacity (sample)', 15, 'MVA'), A('Outgoing feeders', 3)],
    related: ['F1', 'F2', 'F3'], description: 'Site, outline and the two incoming 132 kV lines are mapped in OpenStreetMap. Ratings and the three 11 kV feeders are sample data.' },
  ...TRANSFORMERS.map<AssetDef>((t) => ({
    id: t.id, name: `Distribution transformer ${t.id}`, type: 'Transformer 11/0.4 kV', dept: 'electrical', pos: t.pos,
    attrs: [A('Rated power (sample)', t.ratedKVA, 'kVA'), A('Voltage ratio', '11/0.415', 'kV'), A('Supplied by', t.feeder), A('Load type', t.profile), A('Streetlights served', t.lights)],
    related: ['SS-01', ...(t.id === 'TX-01' ? ['PS-01'] : t.id === 'TX-04' ? ['PS-02'] : [])],
    floodCell: floodCellAt(t.pos),
    description: `Sample ${t.profile} distribution transformer on ${t.feeder}.`,
  })),
  { id: 'BSP-01', name: 'Bulk supply point BSP-01', type: 'Bulk water supply', dept: 'water', pos: BSP_POS,
    attrs: [A('Max supply (sample)', 400, 'L/s')], related: ['PS-01'], description: 'Sample bulk supply connection into the demonstration zone.' },
  { id: 'PS-01', name: 'Pumping station PS-01', type: 'Pumping station', dept: 'water', pos: PS01_POS,
    attrs: [A('Duty pumps', 2), A('Duty point per pump (sample)', 150, 'L/s'), A('Duty head', 46, 'm'), A('Efficiency (assumed)', 72, '%'), A('Power from', 'TX-01')],
    related: ['BSP-01', 'R-01', 'TX-01'], description: 'Sample pumping station lifting water to reservoir R-01. Level-controlled duty/assist pumps.' },
  { id: 'R-01', name: 'Elevated reservoir R-01', type: 'Reservoir', dept: 'water', pos: RESERVOIR.pos,
    attrs: [A('Capacity (sample)', RESERVOIR.capacityM3, 'm³'), A('Operating depth', RESERVOIR.depthM, 'm'), A('Base elevation', RESERVOIR.baseElevation, 'm'), A('Serves', 'WZ-A, WZ-C, PS-02')],
    related: ['PS-01', 'PS-02', 'WZ-A', 'WZ-C'], description: 'Sample elevated storage serving zones A and C by gravity, and zone B via booster PS-02.' },
  { id: 'PS-02', name: 'Booster station PS-02', type: 'Booster pumping station', dept: 'water', pos: PS02_POS,
    attrs: [A('Duty head', 28, 'm'), A('Efficiency (assumed)', 68, '%'), A('Power from', 'TX-04')],
    related: ['R-01', 'WZ-B', 'TX-04'], floodCell: floodCellAt(PS02_POS),
    description: 'Sample booster station supplying zone B. It and its transformer sit in the low-lying Jangwani stretch.' },
  ...WATER_ZONES.map<AssetDef>((z) => ({
    id: z.id, name: z.name, type: 'Water service zone', dept: 'water', pos: z.center,
    attrs: [A('Average demand (sample)', z.baseDemandLs, 'L/s'), A('Ground elevation', z.elevation, 'm'), A('Estimated leakage (assumed)', 18, '%')],
    related: z.id === 'WZ-B' ? ['PS-02'] : ['R-01'], description: 'Zone-based demand model (no pipe-level hydraulics).',
  })),
  ...REACHES.map<AssetDef>((r) => {
    const mid = r.pts[Math.floor(r.pts.length / 2)]
    return {
      id: r.id, name: r.name, type: 'Stormwater channel', dept: 'drainage', pos: mid,
      attrs: [A('Design capacity (sample)', r.capacity, 'm³/s'), A('Full depth', r.fullDepth, 'm'), A('Catchment', r.catchment), A('Length', Math.round(r.pts.reduce((L, p, i) => (i ? L + dist(r.pts[i - 1], p) : 0), 0)), 'm')],
      related: [r.catchment, ...(r.downstream ? [r.downstream] : []), ...(r.floodCell ? [r.floodCell] : [])],
      description: 'Open channel. Capacity and depth are sample values for illustration.',
    }
  }),
  ...RAIN_GAUGES.map<AssetDef>((g) => ({
    id: g.id, name: `Rain gauge ${g.id}`, type: 'Rain gauge', dept: 'drainage', pos: g.pos,
    attrs: [A('Resolution', 0.2, 'mm'), A('Reporting interval', 60, 's')], related: [],
    description: g.id === 'RG-02' ? 'Simulated gauge with intermittent communications, used to demonstrate stale-data handling.' : 'Simulated tipping-bucket rain gauge.',
  })),
  ...TRAFFIC_COUNTERS.map<AssetDef>((c) => ({
    id: c.id, name: `Traffic counter ${c.id}`, type: 'Traffic counter', dept: 'transport', pos: segMid(c.seg),
    attrs: [A('Road segment', c.seg), A('Detection', 'Loop (simulated)')], related: [c.seg], floodCell: ROAD_BY_ID.get(c.seg)?.floodCell,
    description: 'Simulated traffic counter on the road segment.',
  })),
  ...ENV_STATIONS.map<AssetDef>((e) => ({
    id: e.id, name: `Environmental station ${e.id}`, type: 'Air quality & weather station', dept: 'environment', pos: e.pos,
    attrs: [A('Parameters', 'PM2.5, temperature, RH, noise, wind'), A('Nearest road', e.nearSeg)], related: [e.nearSeg],
    description: 'Simulated low-cost environmental station.',
  })),
  ...COLLECTION_POINTS.map<AssetDef>((c) => ({
    id: c.id, name: `Collection point ${c.id}`, type: 'Waste collection point', dept: 'waste', pos: c.pos,
    attrs: [A('Serves', c.label), A('Bin capacity (sample)', c.capacityT, 't'), A('Generation factor (assumed)', c.rateFactor)],
    related: WASTE_VEHICLES.filter((v) => v.route.includes(c.id)).map((v) => v.id), description: 'Simulated communal bin; fill grows with a diurnal generation profile.',
  })),
  { id: TRANSFER_STATION.id, name: 'Transfer station TS-01', type: 'Waste transfer station', dept: 'waste', pos: TRANSFER_STATION.pos,
    attrs: [A('Role', 'Depot and unloading')], related: WASTE_VEHICLES.map((v) => v.id), description: 'Sample transfer station and vehicle depot.' },
  ...WASTE_VEHICLES.map<AssetDef>((v) => ({
    id: v.id, name: `Collection vehicle ${v.id}`, type: 'Waste collection vehicle', dept: 'waste', pos: TRANSFER_STATION.pos,
    attrs: [A('Payload (sample)', v.capacityT, 't'), A('Route', v.route.join(' → ')), A('Shift', '06:00–18:00')],
    related: [...v.route, 'TS-01'], description: 'Simulated vehicle. Position comes from the model, not GPS tracking.',
  })),
  ...SIGNALS.map<AssetDef>((g) => ({
    id: g.id, name: `Traffic signal ${g.id} · ${g.name}`, type: 'Traffic signal', dept: 'transport', pos: g.pos,
    attrs: [A('Location source', g.mapped ? 'OpenStreetMap' : 'Inferred'), A('Control', g.pedestrian ? 'Fixed time, traffic + pedestrian phase' : 'Fixed time, 2 phases'), A('Cycle length (assumed)', g.cycle, 's'), A('Main-road green', g.green[0], 's'), A(g.pedestrian ? 'Pedestrian green' : 'Side-road green', g.green[1], 's'), A('Amber / all-red', `${AMBER_S} / ${ALL_RED_S}`, 's'), A('Approaches', g.approaches.length), A('Controller power from', g.tx)],
    related: [g.tx, ...new Set(g.approaches.map((a) => a.edge))].slice(0, 7), floodCell: floodCellAt(g.pos),
    description: `${g.mapped ? 'Traffic signal mapped in OpenStreetMap at this junction.' : 'Signal location inferred from the road hierarchy (no signal mapped in OpenStreetMap).'} Timings are assumed fixed-time plans; the controller has no battery backup in this sample, so it goes dark when its transformer is out.`,
  })),
  ...FACILITIES.map<AssetDef>((f) => ({
    id: f.id, name: f.name, type: f.kind, dept: 'buildings', pos: f.pos,
    attrs: [A('Floors (sample)', f.floors), A('Floor area (sample)', f.areaM2, 'm²'), A('Supplied by transformer', f.tx), A('Water service zone', f.zone), A('Backup generator', f.backup ? 'Yes (documented in sample)' : 'None recorded')],
    related: [f.tx, f.zone], floodCell: floodCellAt(f.pos), description: f.id === 'BLD-GOV' ? 'Sample government office, placed on a real public building outline (OpenStreetMap). Name and all loads are sample values.' : f.mapped ? 'Real building (name and footprint from OpenStreetMap). Electrical load, water use, supply arrangement and backup are sample values, not facility data.' : 'Sample public facility. Occupancy and ownership are not inferred.',
  })),
]

export const ASSET_BY_ID = new Map(ASSETS.map((a) => [a.id, a]))

/** A route end point: the nearest major-road node to p, named after its road. */
function gate(p: XY, label: string, minRank = 3): { id: string; name: string } {
  const id = nearestNode(p, minRank)
  const road = ROADS.filter((s) => s.a === id || s.b === id).sort((x, y) => Number(x.name.startsWith('Unnamed')) - Number(y.name.startsWith('Unnamed')) || HW_RANK[y.hw] - HW_RANK[x.hw])[0]
  return { id, name: `${label} · ${road?.name ?? id}` }
}

/** Named route end points for the route comparison tool. */
export const ROUTE_POINTS: { id: string; name: string }[] = [
  gate([-1250, 0], 'West edge'),
  gate([1250, 0], 'East edge'),
  gate([0, 1100], 'North edge'),
  gate([0, -1100], 'South edge'),
  gate([-1250, 1100], 'North-west', 6),
  gate([1250, -1100], 'South-east', 4),
  gate([600, 0], 'Central junction', 6),
  gate([-800, -600], 'South-west', 4),
]

/** Reference corridor used for route-impact analysis (west edge → east edge). */
export const CORRIDOR = { from: ROUTE_POINTS[0].id, to: ROUTE_POINTS[1].id, name: 'West → East cross-town trip' }
