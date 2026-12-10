/**
 * Illustrative vehicle animation. Vehicle count and speeds follow the modelled segment flow and speed,
 * but individual vehicles are NOT tracked vehicles: they visualise the traffic model only.
 */
import { ROADS, ROAD_BY_ID, type RoadSeg } from '../engine/city'
import type { World } from '../engine/model'
import { hashRandom } from '../engine/rng'

export interface Vehicle { seg: string; forward: boolean; s: number; k: number; x: number; y: number; heading: number; kind: number }

const adjacency = new Map<string, RoadSeg[]>()
for (const s of ROADS) for (const n of [s.a, s.b]) { if (!adjacency.has(n)) adjacency.set(n, []); adjacency.get(n)!.push(s) }

const VISUAL_SPEEDUP = 3.2 // visual compression so motion reads at a glance
const LANE_OFFSET = 7 // metres from centreline, drive on the left (Tanzania)

let seq = 1
export const vehicles: Vehicle[] = []

function spawn(w: World): Vehicle | null {
  // pick a busy open segment, weighted by flow
  const open = ROADS.filter((s) => w.segs[s.id].cap > 0)
  if (!open.length) return null
  const total = open.reduce((a, s) => a + w.segs[s.id].flow, 0)
  let r = hashRandom(seq++, 99) * total
  let seg = open[0]
  for (const s of open) { r -= w.segs[s.id].flow; if (r <= 0) { seg = s; break } }
  const v: Vehicle = { seg: seg.id, forward: hashRandom(seq++, 5) > 0.5, s: hashRandom(seq++, 7) * seg.length, k: 0.85 + hashRandom(seq++, 3) * 0.3, x: 0, y: 0, heading: 0, kind: Math.floor(hashRandom(seq++, 11) * 10) }
  place(v)
  return v
}

function place(v: Vehicle) {
  const s = ROAD_BY_ID.get(v.seg)!
  const [a, b] = v.forward ? [s.pts[0], s.pts[1]] : [s.pts[1], s.pts[0]]
  const f = Math.min(1, v.s / s.length)
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const L = Math.hypot(dx, dy) || 1
  // left-hand traffic: offset to the left of the direction of travel
  const ox = (-dy / L) * LANE_OFFSET, oy = (dx / L) * LANE_OFFSET
  v.x = a[0] + dx * f + ox
  v.y = a[1] + dy * f + oy
  v.heading = Math.atan2(dy, dx)
}

export function targetCount(w: World): number {
  const total = ROADS.reduce((a, s) => a + w.segs[s.id].flow, 0)
  return Math.round(Math.max(25, Math.min(320, total / 300)))
}

export function updateVehicles(w: World, dtReal: number, running: boolean) {
  const target = targetCount(w)
  if (vehicles.length < target) for (let i = 0; i < Math.min(4, target - vehicles.length); i++) { const v = spawn(w); if (v) vehicles.push(v) }
  if (vehicles.length > target + 5) vehicles.splice(0, Math.min(3, vehicles.length - target))
  if (!running) return
  for (const v of vehicles) {
    const st = w.segs[v.seg]
    const seg = ROAD_BY_ID.get(v.seg)!
    if (st.cap <= 0) {
      // segment closed by flooding: vehicle turns back
      v.forward = !v.forward
      v.s = seg.length - v.s
    }
    const speed = Math.max(4, st.speed) / 3.6 // m/s
    v.s += speed * VISUAL_SPEEDUP * v.k * dtReal
    if (v.s >= seg.length) {
      const node = v.forward ? seg.b : seg.a
      const options = (adjacency.get(node) ?? []).filter((s) => s.id !== v.seg && w.segs[s.id].cap > 0)
      const pickFrom = options.length ? options : [seg]
      const total = pickFrom.reduce((a, s) => a + w.segs[s.id].flow + 50, 0)
      let r = hashRandom(seq++, 17) * total
      let next = pickFrom[0]
      for (const s of pickFrom) { r -= w.segs[s.id].flow + 50; if (r <= 0) { next = s; break } }
      v.seg = next.id
      v.forward = next.a === node
      v.s = 0
    }
    place(v)
  }
}

export function resetVehicles() { vehicles.length = 0 }
