/**
 * Waste collection model: bins fill over the day; vehicles drive the road graph between collection points,
 * using current modelled travel times (so congestion and flooding slow or divert them), and unload at TS-01.
 */
import { COLLECTION_POINTS, ROADS, ROAD_BY_ID, TRANSFER_STATION, WASTE_VEHICLES, laneOffset, nodePos } from './city'
import { shortestPath } from './engineering'
import { pointAlong, type XY } from './geo'

export interface BinState { fill: number; lastCollected: number | null; overflowMin: number }
export interface VehicleState {
  node: string // last node passed
  path: string[] // remaining segment ids to target
  edgeProgress: number // metres along path[0]
  target: string // CP id or TS-01
  routeIdx: number
  status: 'idle' | 'driving' | 'collecting' | 'unloading' | 'blocked'
  timer: number // seconds remaining for collecting/unloading
  loadT: number
  distanceKm: number
  fuelL: number
  speed: number
  served: number // stops served in current cycle
  pos: XY
  heading: number
}
export interface WasteState { bins: Record<string, BinState>; vehicles: Record<string, VehicleState>; tonnesToday: number }

export function wasteGenerationProfile(h: number): number {
  // daytime generation peaks around midday and early evening; low at night
  const g = (mu: number, s: number) => Math.exp(-((h - mu) ** 2) / (2 * s * s))
  return 0.25 + 1.1 * g(12, 3) + 0.7 * g(19, 2)
}

export function createWaste(): WasteState {
  return {
    bins: Object.fromEntries(COLLECTION_POINTS.map((c, i) => [c.id, { fill: 45 + ((i * 17) % 40), lastCollected: null, overflowMin: 0 }])),
    vehicles: Object.fromEntries(WASTE_VEHICLES.map((v) => [v.id, {
      node: TRANSFER_STATION.node, path: [], edgeProgress: 0, target: v.route[0], routeIdx: 0, status: 'idle' as const, timer: 0,
      loadT: 0, distanceKm: 0, fuelL: 0, speed: 0, served: 0, pos: nodePos(TRANSFER_STATION.node), heading: 0,
    }])),
    tonnesToday: 0,
  }
}

/** Bins below this fill are skipped on a round (sensor-assisted collection, simulated). */
export const COLLECT_THRESHOLD = 55
const REST_S = 75 * 60

const EDGES = ROADS.map((s) => ({ id: s.id, a: s.a, b: s.b, oneway: s.oneway }))
const nodeOf = (target: string) => (target === TRANSFER_STATION.id ? TRANSFER_STATION.node : COLLECTION_POINTS.find((c) => c.id === target)!.node)

export function stepWaste(ws: WasteState, dt: number, h: number, t: number, segTT: (id: string) => number, segSpeed: (id: string) => number, onEvent: (text: string, id: string) => void) {
  // bins fill (percent of capacity per hour ≈ 4.5 %/h × profile × site factor)
  for (const c of COLLECTION_POINTS) {
    const b = ws.bins[c.id]
    b.fill = Math.min(130, b.fill + 4.5 * wasteGenerationProfile(h) * c.rateFactor * (dt / 3600))
    if (b.fill >= 100) b.overflowMin += dt / 60
  }
  const inShift = h >= 6 && h < 18
  for (const def of WASTE_VEHICLES) {
    const v = ws.vehicles[def.id]
    v.speed = 0
    if (v.status === 'collecting' || v.status === 'unloading') {
      v.timer -= dt
      if (v.timer <= 0) {
        if (v.status === 'collecting') {
          const cp = COLLECTION_POINTS.find((c) => c.id === v.target)!
          const b = ws.bins[cp.id]
          const t_ = (Math.min(b.fill, 120) / 100) * cp.capacityT
          v.loadT += t_
          b.fill = 2
          b.lastCollected = t
          b.overflowMin = 0
          v.served++
          v.routeIdx++
        } else {
          ws.tonnesToday += v.loadT
          onEvent(`${def.id} unloaded ${v.loadT.toFixed(1)} t at TS-01`, def.id)
          v.loadT = 0
          v.routeIdx = 0
          v.served = 0
        }
        v.status = 'idle'
        if (v.target === TRANSFER_STATION.id) v.timer = REST_S // crew break before the next round
        v.target = v.routeIdx >= def.route.length || v.loadT >= def.capacityT * 0.85 ? TRANSFER_STATION.id : def.route[v.routeIdx]
      }
      continue
    }
    // demand-driven rounds: skip bins that are not yet worth collecting
    while (v.target !== TRANSFER_STATION.id && v.path.length === 0 && ws.bins[v.target].fill < COLLECT_THRESHOLD) {
      v.routeIdx++
      v.target = v.routeIdx >= def.route.length ? TRANSFER_STATION.id : def.route[v.routeIdx]
    }
    if (v.status === 'idle' && v.timer > 0 && v.node === TRANSFER_STATION.node) { v.timer -= dt; continue }
    if (!inShift && v.node === TRANSFER_STATION.node && v.path.length === 0) { v.status = 'idle'; continue }
    if (!inShift && v.target !== TRANSFER_STATION.id) { v.target = TRANSFER_STATION.id; v.path = [] }
    // plan a path at nodes
    if (v.path.length === 0) {
      const goal = nodeOf(v.target)
      if (v.node === goal) {
        if (v.target === TRANSFER_STATION.id) {
          if (v.loadT > 0) { v.status = 'unloading'; v.timer = 6 * 60 }
          else { v.status = 'idle'; v.routeIdx = 0; v.served = 0; v.timer = REST_S; if (inShift) v.target = def.route[0] }
        }
        else { v.status = 'collecting'; v.timer = 4 * 60 }
        continue
      }
      const p = shortestPath(EDGES, v.node, goal, segTT)
      if (!isFinite(p.cost)) {
        if (v.status !== 'blocked') onEvent(`${def.id} cannot reach ${v.target}: no open route (simulated)`, def.id)
        v.status = 'blocked'
        continue
      }
      v.path = p.edges
      v.edgeProgress = 0
    }
    v.status = 'driving'
    let move = Math.max(5, segSpeed(v.path[0]) * 0.85) / 3.6 * dt // trucks a little slower than traffic
    v.speed = Math.max(5, segSpeed(v.path[0]) * 0.85)
    while (move > 0 && v.path.length) {
      const seg = ROAD_BY_ID.get(v.path[0])!
      const remain = seg.length - v.edgeProgress
      if (move < remain) { v.edgeProgress += move; v.distanceKm += move / 1000; move = 0 }
      else {
        v.distanceKm += remain / 1000
        move -= remain
        v.node = seg.a === v.node ? seg.b : seg.a
        v.path.shift()
        v.edgeProgress = 0
        // re-plan at every node so closures are respected
        if (v.path.length) { v.path = []; break }
      }
    }
    v.fuelL = v.distanceKm * 0.38
    // position
    if (v.path.length) {
      const seg = ROAD_BY_ID.get(v.path[0])!
      const forward = seg.a === v.node
      const { p, heading } = pointAlong(seg.pts, forward ? v.edgeProgress : seg.length - v.edgeProgress)
      v.heading = forward ? heading : heading + Math.PI
      const off = laneOffset(seg) // keep left
      v.pos = [p[0] - Math.sin(v.heading) * off, p[1] + Math.cos(v.heading) * off]
    } else v.pos = nodePos(v.node)
  }
}

export function routeCompletion(ws: WasteState, id: string): number {
  const def = WASTE_VEHICLES.find((v) => v.id === id)!
  return (ws.vehicles[id].served / def.route.length) * 100
}
