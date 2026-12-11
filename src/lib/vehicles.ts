/**
 * Illustrative vehicle animation on the real street network. Vehicle count and speeds follow the modelled
 * segment flow and speed, but individual vehicles are NOT tracked vehicles: they visualise the traffic model.
 *
 * Vehicles keep left (Tanzania), respect one-way streets, follow the vehicle ahead, and stop at red and
 * amber signals. A dark (unpowered) signal is treated as an all-way stop.
 */
import { APPROACH_AT, ROADS, ROAD_BY_ID, type RoadSeg } from '../engine/city'
import type { World } from '../engine/model'
import { hashRandom } from '../engine/rng'
import { pointAlong, type XY } from '../engine/geo'
import { aspectAt } from '../engine/signals'

export interface Vehicle { id: number; seg: string; forward: boolean; s: number; v: number; k: number; x: number; y: number; heading: number; kind: number; wait: number; stopped: number }

const VISUAL_SPEEDUP = 3.2 // visual compression so motion reads at a glance
const LANE_OFFSET = 3.2 // metres from centreline, drive on the left (Tanzania)
const MIN_GAP = 7.5 // bumper-to-bumper standstill gap incl. vehicle length (m)
const ACCEL = 2.2, DECEL = 4.5 // m/s²
const STOP_SIGN_WAIT = 1.6 // s at a dark signal

/** Animation clock (s) for signal phases. Advances with vehicle motion so lights and cars agree. */
export const signalClock = { t: 0 }

const outgoing = new Map<string, RoadSeg[]>() // node → segments a vehicle can leave by
for (const s of ROADS) {
  const add = (n: string) => { if (!outgoing.has(n)) outgoing.set(n, []); outgoing.get(n)!.push(s) }
  add(s.a)
  if (!s.oneway) add(s.b)
}
const reversed = new Map<string, XY[]>(ROADS.map((s) => [s.id, [...s.pts].reverse()]))

let seq = 1
export const vehicles: Vehicle[] = []

function spawn(w: World): Vehicle | null {
  const open = ROADS.filter((s) => w.segs[s.id].cap > 0)
  if (!open.length) return null
  const total = open.reduce((a, s) => a + w.segs[s.id].flow * s.length, 0)
  let r = hashRandom(seq++, 99) * total
  let seg = open[0]
  for (const s of open) { r -= w.segs[s.id].flow * s.length; if (r <= 0) { seg = s; break } }
  const forward = seg.oneway ? true : hashRandom(seq++, 5) > 0.5
  const v: Vehicle = { id: seq++, seg: seg.id, forward, s: hashRandom(seq++, 7) * seg.length * 0.8, v: 0, k: 0.85 + hashRandom(seq++, 3) * 0.3, x: 0, y: 0, heading: 0, kind: Math.floor(hashRandom(seq++, 11) * 10), wait: 0, stopped: 0 }
  // don't drop a vehicle on top of another
  if (vehicles.some((o) => o.seg === v.seg && o.forward === v.forward && Math.abs(o.s - v.s) < MIN_GAP * 1.5)) return null
  place(v)
  return v
}

function place(v: Vehicle) {
  const s = ROAD_BY_ID.get(v.seg)!
  const pts = v.forward ? s.pts : reversed.get(s.id)!
  const { p, heading } = pointAlong(pts, Math.min(v.s, s.length))
  // left-hand traffic: offset to the left of the direction of travel (none on one-way streets)
  const off = s.oneway ? (s.lanes > 2 ? LANE_OFFSET * 0.6 : 0) : LANE_OFFSET * (s.lanes > 2 ? 1.6 : 1)
  v.x = p[0] - Math.sin(heading) * off
  v.y = p[1] + Math.cos(heading) * off
  v.heading = heading
}

export function targetCount(w: World): number {
  const total = ROADS.reduce((a, s) => a + w.segs[s.id].flow * s.length, 0) / 1000
  return Math.round(Math.max(40, Math.min(420, total / 90)))
}

/** Signal state for a vehicle's current approach, if its segment ends at a signal. */
export function approachSignal(w: World, seg: string, forward: boolean) {
  const a = APPROACH_AT.get(`${seg}:${forward ? 'f' : 'b'}`)
  if (!a) return null
  return { ...a, aspect: aspectAt(a.sig, a.app.phase, signalClock.t, w.signals[a.sig.id]?.dark) }
}

function chooseNext(w: World, seg: RoadSeg, forward: boolean, node: string): RoadSeg | null {
  const all = (outgoing.get(node) ?? []).filter((s) => w.segs[s.id].cap > 0)
  const options = all.filter((s) => s.id !== seg.id)
  const pickFrom = options.length ? options : all.filter((s) => s.id === seg.id && !s.oneway) // U-turn only at dead ends
  if (!pickFrom.length) return null
  // prefer carrying on roughly straight, and busier roads
  const hIn = pointAlong(forward ? seg.pts : reversed.get(seg.id)!, seg.length).heading
  const score = (s: RoadSeg) => {
    const pts = s.a === node ? s.pts : reversed.get(s.id)!
    const h = pointAlong(pts, Math.min(8, s.length)).heading
    let d = Math.abs(h - hIn) % (2 * Math.PI)
    if (d > Math.PI) d = 2 * Math.PI - d
    return (w.segs[s.id].flow + 60) * (1.6 - d / Math.PI)
  }
  const total = pickFrom.reduce((a, s) => a + score(s), 0)
  let r = hashRandom(seq++, 17) * total
  for (const s of pickFrom) { r -= score(s); if (r <= 0) return s }
  return pickFrom[0]
}

export function updateVehicles(w: World, dtReal: number, running: boolean) {
  const target = targetCount(w)
  if (vehicles.length < target) for (let i = 0; i < Math.min(6, target - vehicles.length); i++) { const v = spawn(w); if (v) vehicles.push(v) }
  if (vehicles.length > target + 5) vehicles.splice(0, Math.min(3, vehicles.length - target))
  if (!running) { for (const v of vehicles) place(v); return }
  const dt = dtReal * VISUAL_SPEEDUP
  signalClock.t += dt

  // leaders: vehicles on the same segment and direction, sorted by position
  const lanes = new Map<string, Vehicle[]>()
  for (const v of vehicles) {
    const key = `${v.seg}:${v.forward ? 'f' : 'b'}`
    let l = lanes.get(key)
    if (!l) lanes.set(key, (l = []))
    l.push(v)
  }
  for (const l of lanes.values()) l.sort((a, b) => b.s - a.s)

  const remove = new Set<Vehicle>()
  for (const [key, list] of lanes) {
    const seg = ROAD_BY_ID.get(key.slice(0, key.lastIndexOf(':')))!
    const st = w.segs[seg.id]
    const forward = key.endsWith(':f')
    const sig = approachSignal(w, seg.id, forward)
    for (let i = 0; i < list.length; i++) {
      const v = list[i]
      if (st.cap <= 0) {
        // segment closed by flooding or a scenario closure: vehicle turns back (or leaves on a one-way)
        if (seg.oneway) { remove.add(v); continue }
        v.forward = !v.forward
        v.s = seg.length - v.s
        v.v = 0
        place(v)
        continue
      }
      const vmax = (Math.max(8, st.runSpeed) / 3.6) * v.k
      // distance to the nearest obstacle ahead: leader, or a stop line
      let gap = Infinity
      if (i > 0) gap = list[i - 1].s - v.s - MIN_GAP
      if (sig) {
        const toLine = sig.app.stopS - v.s
        const brakeDist = (v.v * v.v) / (2 * DECEL)
        const mustStop = sig.aspect === 'R' || (sig.aspect === 'Y' && toLine > brakeDist + 2) || (sig.aspect === 'off' && v.wait < STOP_SIGN_WAIT)
        if (toLine > -0.5 && mustStop) gap = Math.min(gap, toLine)
        if (sig.aspect === 'off' && toLine < 1.5 && toLine > -0.5 && v.v < 0.5) v.wait += dt
      }
      // speed that allows stopping within the gap
      const safe = gap === Infinity ? vmax : Math.sqrt(Math.max(0, 2 * DECEL * Math.max(0, gap - 0.5)))
      const want = Math.min(vmax, safe)
      v.v = want > v.v ? Math.min(want, v.v + ACCEL * dt) : Math.max(want, v.v - DECEL * 1.6 * dt)
      if (v.v < 0.3) v.stopped += dt; else v.stopped = 0
      v.s += Math.max(0, Math.min(v.v * dt, gap === Infinity ? Infinity : Math.max(0, gap)))
      if (v.s >= seg.length) {
        const node = forward ? seg.b : seg.a
        const next = chooseNext(w, seg, forward, node)
        if (!next) { remove.add(v); continue } // left the zone through a one-way gateway
        const over = v.s - seg.length
        v.seg = next.id
        v.forward = next.a === node
        v.s = Math.min(over, next.length * 0.5)
        v.wait = 0
      }
      // gridlock breaker: a vehicle stuck far longer than any signal cycle is respawned
      if (v.stopped > 400) { remove.add(v); continue }
      place(v)
    }
  }
  if (remove.size) for (let i = vehicles.length - 1; i >= 0; i--) if (remove.has(vehicles[i])) vehicles.splice(i, 1)
}

export function resetVehicles() { vehicles.length = 0 }
