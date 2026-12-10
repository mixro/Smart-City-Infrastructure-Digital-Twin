/**
 * Coordinate transformation between the local scene frame and WGS84.
 *
 * Local frame: metres, x = east, y = north, origin at ORIGIN.
 * Uses an equirectangular approximation, accurate to < 0.1 % over the ~3 km demo zone.
 * The 3D scene maps local (x, y) to three.js (x, -y) on the ground plane (y-up).
 */
export const ORIGIN = { lon: 39.2745, lat: -6.8165 }
const M_PER_DEG_LAT = 110574
const M_PER_DEG_LON = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180)

export type XY = [number, number]
export type LngLat = [number, number]

export function toLngLat([x, y]: XY): LngLat {
  return [ORIGIN.lon + x / M_PER_DEG_LON, ORIGIN.lat + y / M_PER_DEG_LAT]
}

export function fromLngLat([lon, lat]: LngLat): XY {
  return [(lon - ORIGIN.lon) * M_PER_DEG_LON, (lat - ORIGIN.lat) * M_PER_DEG_LAT]
}

export function dist(a: XY, b: XY): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1])
}

export function polylineLength(pts: XY[]): number {
  let L = 0
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i])
  return L
}

/** Point at distance s along a polyline, plus heading (radians, from +x). */
export function pointAlong(pts: XY[], s: number): { p: XY; heading: number } {
  let rem = s
  for (let i = 1; i < pts.length; i++) {
    const d = dist(pts[i - 1], pts[i])
    if (rem <= d || i === pts.length - 1) {
      const f = d === 0 ? 0 : Math.min(1, rem / d)
      const a = pts[i - 1], b = pts[i]
      return { p: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], heading: Math.atan2(b[1] - a[1], b[0] - a[0]) }
    }
    rem -= d
  }
  return { p: pts[0], heading: 0 }
}

export function pointInPolygon([x, y]: XY, poly: XY[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function polygonArea(poly: XY[]): number {
  let a = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]
  return Math.abs(a) / 2
}

export function rect(x0: number, y0: number, x1: number, y1: number): XY[] {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
}
