import type { FeatureCollection } from 'geojson'
import { HV_LINES, HV_TOWERS, HW_RANK, MINOR_DRAINS, PONDS, RIVERS, SIGNALS, STREETLIGHTS, SUBSTATION_POLY, nodePos, type HighwayClass } from '../engine/city'
import { CATCHMENTS, FEEDERS, FLOOD_CELLS, REACHES, ROADS, ROAD_BY_ID, WATER_MAINS, WATER_ZONES } from '../engine/city'
import { dist, pointAlong, toLngLat, type XY } from '../engine/geo'
import { aspectAt } from '../engine/signals'
import type { World } from '../engine/model'
import { CONGESTION_COLOR, fillColor } from './theme'
import { signalClock, vehicles } from './vehicles'

const line = (pts: XY[]) => ({ type: 'LineString' as const, coordinates: pts.map(toLngLat) })
const poly = (pts: XY[]) => ({ type: 'Polygon' as const, coordinates: [[...pts, pts[0]].map(toLngLat)] })

/** Map line width (px at zoom 13, scaled with zoom) per road class, in the style of web maps. */
const ROAD_WIDTH: Record<HighwayClass, number> = { trunk: 5, primary: 4.4, secondary: 3.8, tertiary: 3.2, unclassified: 2.2, residential: 1.8, living_street: 1.4 }

export function roadsFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: ROADS.map((s) => {
      const st = w.segs[s.id]
      return { type: 'Feature', id: s.id, properties: { id: s.id, name: s.name, cls: s.cls, hw: s.hw, rank: HW_RANK[s.hw], oneway: s.oneway ? 1 : 0, color: CONGESTION_COLOR[st.level], level: st.level, speed: Math.round(st.speed), width: ROAD_WIDTH[s.hw], m: s.width, user: st.closure === 'scenario' ? 1 : 0 }, geometry: line(s.pts) }
    }),
  }
}

export function corridorFC(w: World): FeatureCollection {
  const mk = (ids: string[], kind: string) => ids.map((id) => ({ type: 'Feature' as const, properties: { kind }, geometry: line(ROAD_BY_ID.get(id)!.pts) }))
  const diverted = w.corridor.path.join() !== w.corridor.basePath.join()
  return { type: 'FeatureCollection', features: [...(diverted ? mk(w.corridor.basePath, 'base') : []), ...mk(w.corridor.path, 'now')] }
}

export function drainageFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: REACHES.map((r) => ({ type: 'Feature', properties: { id: r.id, color: fillColor(w.reaches[r.id].fill / 100), width: r.id === 'D2' ? 4 : 6 }, geometry: line(r.pts) })),
  }
}

export function floodFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: FLOOD_CELLS.map((f) => ({ type: 'Feature', properties: { id: f.id, depth: w.flood[f.id].depth }, geometry: poly(f.poly) })),
  }
}

export function zonesFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: WATER_ZONES.map((z) => {
      const p = w.zones[z.id].pressure
      return { type: 'Feature', properties: { id: z.id, color: p < 150 ? '#ef4444' : p < 200 ? '#f59e0b' : '#38bdf8', low: p < 150 ? 1 : 0 }, geometry: poly(z.poly) }
    }),
  }
}

export const catchmentsFC: FeatureCollection = {
  type: 'FeatureCollection',
  features: CATCHMENTS.map((c) => ({ type: 'Feature', properties: { id: c.id }, geometry: poly(c.poly) })),
}

export function waterFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: WATER_MAINS.map((m) => {
      const flowing = m.id === 'WM-01' ? w.ps01.running : m.id === 'WM-05' ? w.ps02.running : true
      return { type: 'Feature', properties: { id: m.id, flowing: flowing ? 1 : 0, width: m.diameterMm / 110 }, geometry: line(m.pts) }
    }),
  }
}

export function powerFC(w: World): FeatureCollection {
  const feats: FeatureCollection['features'] = []
  for (const f of FEEDERS) for (const l of f.lines) if (l.length > 1 && (l[0][0] !== l[1][0] || l[0][1] !== l[1][1]))
    feats.push({ type: 'Feature', properties: { id: f.id, on: w.feeders[f.id].energized ? 1 : 0, color: f.color }, geometry: line(l) })
  return { type: 'FeatureCollection', features: feats }
}

export function vehiclesFC(): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: vehicles.map((v) => ({ type: 'Feature', properties: { k: v.kind }, geometry: { type: 'Point', coordinates: toLngLat([v.x, v.y]) } })),
  }
}

export function routeNodesFC(w: World): FeatureCollection {
  const pt = (id: string, kind: string) => ({ type: 'Feature' as const, properties: { kind }, geometry: { type: 'Point' as const, coordinates: toLngLat(nodePos(id)) } })
  return { type: 'FeatureCollection', features: [...w.corridor.affectedNodes.map((n) => pt(n, 'affected')), pt(w.corridor.from, 'from'), pt(w.corridor.to, 'to')] }
}

/** Remaining planned path of each waste vehicle. */
export function wasteRoutesFC(w: World): FeatureCollection {
  const feats: FeatureCollection['features'] = []
  for (const [id, v] of Object.entries(w.waste.vehicles)) {
    if (!v.path.length) continue
    const pts: XY[] = [v.pos]
    let node = v.node
    v.path.forEach((sid, k) => {
      const s = ROAD_BY_ID.get(sid)!
      const fwd = s.a === node
      const way = fwd ? s.pts : [...s.pts].reverse()
      let run = 0
      for (let i = 1; i < way.length; i++) {
        run += dist(way[i - 1], way[i])
        if (k > 0 || run > v.edgeProgress) pts.push(way[i]) // skip what the vehicle has already passed
      }
      node = fwd ? s.b : s.a
    })
    feats.push({ type: 'Feature', properties: { id }, geometry: line(pts) })
  }
  return { type: 'FeatureCollection', features: feats }
}

/** Signal controllers (junction markers), showing the main-road aspect. */
export function signalsFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: SIGNALS.map((g) => ({ type: 'Feature', properties: { id: g.id, name: g.name, dark: w.signals[g.id]?.dark ? 1 : 0, aspect: aspectAt(g, 0, signalClock.t, w.signals[g.id]?.dark) }, geometry: { type: 'Point', coordinates: toLngLat(g.pos) } })),
  }
}

/** One signal head per approach, at the stop line, showing the live aspect. */
const HEADS = SIGNALS.flatMap((sig) => sig.approaches.map((app) => {
  const s = ROAD_BY_ID.get(app.edge)!
  const { p } = pointAlong(app.forward ? s.pts : [...s.pts].reverse(), app.stopS)
  const off = s.width / 2 + 1 // left kerb
  return { sig, app, ll: toLngLat([p[0] - Math.sin(app.heading) * off, p[1] + Math.cos(app.heading) * off]) }
}))
export function signalHeadsFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: HEADS.map((h) => ({ type: 'Feature', properties: { id: h.sig.id, aspect: aspectAt(h.sig, h.app.phase, signalClock.t, w.signals[h.sig.id]?.dark) }, geometry: { type: 'Point', coordinates: h.ll } })),
  }
}

/** Mapped water: river, ponds and minor drains (OpenStreetMap). */
export const mappedWaterFC: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    ...PONDS.map((p) => ({ type: 'Feature' as const, properties: { kind: 'pond', name: p.name }, geometry: poly(p.poly) })),
    ...RIVERS.map((r) => ({ type: 'Feature' as const, properties: { kind: 'river', name: r.name, m: r.width }, geometry: line(r.pts) })),
    ...MINOR_DRAINS.map((d) => ({ type: 'Feature' as const, properties: { kind: 'drain', name: 'Drain (mapped)' }, geometry: line(d) })),
  ],
}

/** Mapped substation footprint and 132 kV lines. */
export const gridFC: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { kind: 'substation' }, geometry: poly(SUBSTATION_POLY) },
    ...HV_LINES.map((l) => ({ type: 'Feature' as const, properties: { kind: 'hv' }, geometry: line(l) })),
    ...HV_TOWERS.map((p) => ({ type: 'Feature' as const, properties: { kind: 'tower' }, geometry: { type: 'Point' as const, coordinates: toLngLat(p) } })),
  ],
}

/** Streetlights: lit when scheduled and their transformer is energised. */
export function streetlightsFC(w: World): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: STREETLIGHTS.map((l) => ({ type: 'Feature', properties: { on: w.tx[l.tx]?.lightsOn ? 1 : 0, tx: l.tx }, geometry: { type: 'Point', coordinates: toLngLat(l.p) } })),
  }
}
