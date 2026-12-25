/**
 * Mapped ground context: building outlines, green space, wetland, railways, busway, trees and place names
 * (OpenStreetMap via Overture Maps; built by scripts/mapdata). Loaded on demand because the outlines are large.
 */
import type { FeatureCollection } from 'geojson'
import { FACILITIES } from '../engine/city'
import { toLngLat, type XY } from '../engine/geo'

export type AreaKind = 'wetland' | 'grass' | 'park' | 'wood' | 'cemetery' | 'pitch' | 'station'
export interface Context {
  areas: { k: AreaKind; poly: XY[] }[]
  rail: { sgr: boolean; pts: XY[] }[]
  busway: XY[][]
  trees: XY[]
  places: { name: string; pos: XY }[]
}
/** Building outline, anticlockwise, in local metres. height 0 = not mapped. */
export interface Building { height: number; ring: XY[] }

let ctx: Promise<Context> | null = null
export const loadContext = () => (ctx ??= import('../data/context.json').then((m) => m.default as unknown as Context))

let blds: Promise<Building[]> | null = null
export const loadBuildings = () => (blds ??= import('../data/buildings.json').then((m) => (m.default as unknown as { b: number[][] }).b.map((row) => {
  let x = row[1], y = row[2]
  const ring: XY[] = [[x / 10, y / 10]]
  for (let i = 3; i < row.length; i += 2) { x += row[i]; y += row[i + 1]; ring.push([x / 10, y / 10]) }
  return { height: row[0] / 10, ring }
})))

const poly = (pts: XY[]) => ({ type: 'Polygon' as const, coordinates: [[...pts, pts[0]].map(toLngLat)] })
const line = (pts: XY[]) => ({ type: 'LineString' as const, coordinates: pts.map(toLngLat) })

export function contextFC(c: Context): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      ...c.areas.map((a) => ({ type: 'Feature' as const, properties: { kind: a.k }, geometry: poly(a.poly) })),
      ...c.rail.map((r) => ({ type: 'Feature' as const, properties: { kind: 'rail', sgr: r.sgr ? 1 : 0 }, geometry: line(r.pts) })),
      ...c.busway.map((b) => ({ type: 'Feature' as const, properties: { kind: 'busway' }, geometry: line(b) })),
    ],
  }
}

export function buildingsFC(b: Building[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      ...b.map((x) => ({ type: 'Feature' as const, properties: { fac: 0 }, geometry: poly(x.ring) })),
      ...FACILITIES.filter((f) => f.outline).map((f) => ({ type: 'Feature' as const, properties: { fac: 1 }, geometry: poly(f.outline!) })),
    ],
  }
}
