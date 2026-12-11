import { ASSET_BY_ID, FLOOD_CELLS, ROAD_BY_ID, roadMid } from '../engine/city'
import type { XY } from '../engine/geo'

/** Local position of any selectable id (asset, road segment or flood cell). */
export function positionOf(id: string): XY | null {
  const a = ASSET_BY_ID.get(id)
  if (a) return a.pos
  const r = ROAD_BY_ID.get(id)
  if (r) return roadMid(r)
  const f = FLOOD_CELLS.find((x) => x.id === id)
  return f ? f.center : null
}

export function kindOf(id: string): 'asset' | 'road' | 'flood' {
  if (id.startsWith('FC-')) return 'flood'
  if (ROAD_BY_ID.has(id)) return 'road'
  return 'asset'
}
