import { beforeAll, describe, expect, it } from 'vitest'
import { ASSETS, COLLECTION_POINTS, FEEDERS, HV_LINES, REACHES, ROADS, ROAD_BY_ID, SIGNALS, STREETLIGHTS, SUBSTATION_POLY, WATER_MAINS, distToPolyline, laneOffset } from './city'
import { dist, fromLngLat, pointAlong, pointInPolygon, polylineLength, toLngLat, type XY } from './geo'
import { advance, createWorld } from './model'
import { loadBuildings, type Building } from '../lib/context'

let houses: Building[] = []
beforeAll(async () => { houses = await loadBuildings() })
const inHouse = (p: XY) => houses.some((b) => Math.abs(b.ring[0][0] - p[0]) < 250 && Math.abs(b.ring[0][1] - p[1]) < 250 && pointInPolygon(p, b.ring))
const onRoad = (p: XY) => ROADS.some((s) => distToPolyline(p, s.pts) < s.width / 2)

const EQUIPMENT = ASSETS.filter((a) => /^(TX|BSP|PS|R|CP|TS|ENV|RG)-/.test(a.id))

describe('positions on the real map', () => {
  it('frame: x is east and y is north', () => {
    const [lon0, lat0] = toLngLat([0, 0])
    expect(toLngLat([100, 0])[0]).toBeGreaterThan(lon0)
    expect(toLngLat([0, 100])[1]).toBeGreaterThan(lat0)
    // published location of the Clock Tower roundabout, central Dar es Salaam: east and south of the origin
    const [x, y] = fromLngLat([39.2839, -6.8203])
    expect(x).toBeGreaterThan(900); expect(y).toBeLessThan(-300)
  })
  it('equipment stands off the carriageway, outside buildings and clear of streams', () => {
    expect(EQUIPMENT.length).toBeGreaterThan(25)
    for (const a of EQUIPMENT) {
      expect(onRoad(a.pos), `${a.id} on a road`).toBe(false)
      expect(inHouse(a.pos), `${a.id} in a building`).toBe(false)
      expect(Math.min(...REACHES.map((r) => distToPolyline(a.pos, r.pts))), `${a.id} in a stream`).toBeGreaterThan(4)
    }
  })
  it('no two pieces of equipment share a spot', () => {
    EQUIPMENT.forEach((a, i) => EQUIPMENT.slice(i + 1).forEach((b) => expect(dist(a.pos, b.pos), `${a.id} and ${b.id}`).toBeGreaterThan(5)))
  })
  it('streetlight columns stand on the kerb with the arm over the carriageway', () => {
    for (const l of STREETLIGHTS) {
      expect(onRoad(l.p)).toBe(false)
      expect(inHouse(l.p)).toBe(false)
      expect(onRoad([l.p[0] + Math.cos(l.arm) * 1.8, l.p[1] + Math.sin(l.arm) * 1.8])).toBe(true)
    }
  })
  it('bins are within reach of the corner their truck stops at', () => {
    for (const c of COLLECTION_POINTS) {
      const near = ROADS.filter((s) => s.a === c.node || s.b === c.node).map((s) => (s.a === c.node ? s.pts[0] : s.pts[s.pts.length - 1]))
      expect(Math.min(...near.map((n) => dist(n, c.pos)))).toBeLessThan(30)
    }
  })
  it('cables and pipes follow the streets instead of cutting through blocks', () => {
    const routes = [...FEEDERS.flatMap((f) => f.lines), ...WATER_MAINS.map((m) => m.pts)]
    for (const r of routes) {
      const L = polylineLength(r)
      let off = 0, n = 0
      for (let d = 0; d < L; d += 8) { const { p } = pointAlong(r, d); if (pointInPolygon(p, SUBSTATION_POLY)) continue; n++; if (inHouse(p)) off++ }
      expect(off / n).toBeLessThan(0.08)
    }
  })
  it('both 132 kV lines end at the substation', () => {
    for (const l of HV_LINES) expect(distToPolyline(l[l.length - 1], [...SUBSTATION_POLY, SUBSTATION_POLY[0]])).toBeLessThan(25)
  })
})

describe('directions', () => {
  it('traffic keeps left', () => {
    for (const s of ROADS) if (!s.oneway) expect(laneOffset(s)).toBeGreaterThan(0)
  })
  it('opposing carriageways of dual roads run the right way round for left-hand traffic', () => {
    const named = ['Morogoro Road', 'Bibi Titi Mohamed Road', 'Nyerere Road', 'Msimbazi Street', 'Lumumba Street']
    let right = 0, wrong = 0
    for (const s of ROADS) {
      if (!s.oneway || !named.includes(s.name) || s.length < 60) continue
      const { p, heading } = pointAlong(s.pts, s.length / 2)
      for (const o of ROADS) {
        if (o === s || !o.oneway || o.name !== s.name || o.length < 60) continue
        let bd = Infinity, q: XY = [0, 0], h = 0
        for (let d = 0; d <= o.length; d += 3) { const c = pointAlong(o.pts, d); const e = dist(c.p, p); if (e < bd) { bd = e; q = c.p; h = c.heading } }
        if (bd > 25 || Math.cos(h - heading) > -0.8) continue
        // the opposite carriageway must lie to the right of travel
        const side = Math.cos(heading) * (q[1] - p[1]) - Math.sin(heading) * (q[0] - p[0])
        if (side < 0) right++; else wrong++
      }
    }
    expect(right).toBeGreaterThan(10)
    expect(wrong).toBe(0)
  })
  it('signal stop lines lie on their approach, before the junction', () => {
    for (const g of SIGNALS) for (const a of g.approaches) {
      const s = ROAD_BY_ID.get(a.edge)!
      expect(a.stopS).toBeGreaterThan(0)
      expect(a.stopS).toBeLessThan(s.length)
    }
  })
  it('collection trucks stay on the carriageway for a whole shift', () => {
    const w = createWorld(Date.UTC(2026, 11, 10, 4))
    for (let i = 0; i < 240; i++) {
      advance(w, 60)
      for (const v of Object.values(w.waste.vehicles)) expect(Math.min(...ROADS.map((s) => distToPolyline(v.pos, s.pts) - s.width / 2))).toBeLessThan(0.1)
    }
  })
})
