/** Mapped surroundings for the 3D twin: building outlines, green space, wetland, railways, trees and place names. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { hashRandom } from '../engine/rng'
import { localHour } from '../engine/model'
import { viewWorld } from '../store/sim'
import { useTheme } from '../store/theme'
import { ROADS } from '../engine/city'
import { dist, pointAlong, type XY } from '../engine/geo'
import { loadBuildings, loadContext, type AreaKind, type Building, type Context } from '../lib/context'

/** Flat polygon on the ground at height h. */
export function flatPoly(poly: XY[], h: number) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(x, y))))
  g.rotateX(-Math.PI / 2)
  g.translate(0, h, 0)
  return g
}

/** Vertical walls and flat roof for a set of outlines, as one mesh each. Outlines run anticlockwise. */
export function extrude(list: Building[], heightOf: (b: Building, k: number) => number, colorOf?: (h: number, k: number) => THREE.Color) {
  const wp: number[] = [], wuv: number[] = [], wi: number[] = [], wc: number[] = []
  const rp: number[] = [], ri: number[] = [], rc: number[] = []
  list.forEach((b, k) => {
    const h = heightOf(b, k)
    const c = colorOf?.(h, k)
    const n = b.ring.length
    for (let i = 0; i < n; i++) {
      const p = b.ring[i], q = b.ring[(i + 1) % n]
      const L = dist(p, q), v = wp.length / 3
      wp.push(p[0], 0, -p[1], q[0], 0, -q[1], q[0], h, -q[1], p[0], h, -p[1])
      // window texture: 6 bays × 12 storeys per repeat, 3 m bays and 3.2 m storeys, so windows keep their size
      const u = Math.max(1, Math.round(L / 3)) / 6, t = Math.max(1, Math.round(h / 3.2)) / 12, u0 = Math.floor(hashRandom(k, i) * 6) / 6
      wuv.push(u0, 0, u0 + u, 0, u0 + u, t, u0, t)
      wi.push(v, v + 1, v + 2, v, v + 2, v + 3)
      if (c) for (let j = 0; j < 4; j++) wc.push(c.r * 255, c.g * 255, c.b * 255)
    }
    const base = rp.length / 3
    for (const p of b.ring) { rp.push(p[0], h, -p[1]); if (c) rc.push(c.r * 290, c.g * 290, c.b * 290) }
    for (const f of THREE.ShapeUtils.triangulateShape(b.ring.map(([x, y]) => new THREE.Vector2(x, y)), [])) ri.push(base + f[0], base + f[1], base + f[2])
  })
  const mk = (pos: number[], idx: number[], col: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    if (col.length) g.setAttribute('color', new THREE.BufferAttribute(new Uint8ClampedArray(col), 3, true))
    return g
  }
  return { walls: mk(wp, wi, wc, wuv), roofs: mk(rp, ri, rc) }
}

function windowTexture() {
  const c = document.createElement('canvas')
  c.width = 96; c.height = 192
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 96, 192)
  for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) {
    const on = hashRandom(x * 31 + y, 4) > 0.45
    g.fillStyle = on ? `rgba(255,${200 + Math.floor(hashRandom(x + y * 7, 2) * 40)},140,${0.6 + hashRandom(x, y) * 0.4})` : '#05080d'
    g.fillRect(x * 16 + 4, y * 16 + 4, 8, 8)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}

/** Height where none is mapped: 1 to 3 storeys, taller only on larger plots. */
const guessHeight = (b: Building, k: number) => {
  let a = 0
  for (let i = 0, j = b.ring.length - 1; i < b.ring.length; j = i++) a += b.ring[j][0] * b.ring[i][1] - b.ring[i][0] * b.ring[j][1]
  return 3.4 + Math.floor(hashRandom(k, 2) * (Math.abs(a) / 2 > 120 ? 3 : 1.6)) * 3.2
}

export function Buildings() {
  const [list, setList] = useState<Building[]>([])
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const light = useTheme((s) => s.theme) === 'light'
  useEffect(() => { let on = true; loadBuildings().then((b) => { if (on) setList(b) }); return () => { on = false } }, [])
  const tex = useMemo(windowTexture, [])
  const geo = useMemo(() => {
    if (!list.length) return null
    const col = new THREE.Color()
    return extrude(list, (b, k) => (b.height > 0 ? b.height : guessHeight(b, k)), (h, k) => (light ? col.setHSL(0.09, 0.14, 0.7 + hashRandom(k, 6) * 0.16) : col.setHSL(0.6, 0.12, 0.3 + hashRandom(k, 6) * 0.14 + Math.min(0.12, h / 400))))
  }, [list, light])
  useEffect(() => () => { geo?.walls.dispose(); geo?.roofs.dispose() }, [geo])
  useFrame(() => {
    const h = localHour(viewWorld().t)
    const night = h < 6.3 || h > 18.3 ? 1 : h < 7 ? (7 - h) / 0.7 : h > 17.6 ? (h - 17.6) / 0.7 : 0
    if (mat.current) mat.current.emissiveIntensity = 0.08 + 0.9 * night
  })
  if (!geo) return null
  return (
    <group>
      <mesh geometry={geo.walls}><meshStandardMaterial ref={mat} vertexColors flatShading emissiveMap={tex} emissive="#ffd9a0" emissiveIntensity={0.2} roughness={0.75} metalness={0.1} /></mesh>
      <mesh geometry={geo.roofs}><meshStandardMaterial vertexColors flatShading roughness={0.9} side={THREE.DoubleSide} /></mesh>
    </group>
  )
}

const AREA_COLOR: Record<AreaKind, [string, string]> = { // [dark, light]
  wetland: ['#1f5c50', '#8fbfa8'], grass: ['#2a5c3d', '#a9c99a'], park: ['#2c683d', '#9cc78d'], wood: ['#28653a', '#86b579'],
  cemetery: ['#35584a', '#b3c6aa'], pitch: ['#48773f', '#b5d49b'], station: ['#33425f', '#a7b0c4'],
}

const SGR_DECK = 9 // m, assumed height of the SGR viaduct deck

/** Ribbon of the given width along a polyline, at height h. */
function ribbon(pts: XY[], width: number, h: number, out: number[]) {
  const half = width / 2
  const side = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
    const L = dist(a, b) || 1
    const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L
    return [[p[0] + nx * half, p[1] + ny * half], [p[0] - nx * half, p[1] - ny * half]] as [XY, XY]
  })
  for (let i = 1; i < pts.length; i++) {
    const [l0, r0] = side[i - 1], [l1, r1] = side[i]
    for (const q of [l0, r0, r1, l0, r1, l1]) out.push(q[0], h, -q[1])
  }
}
function flatMesh(pos: number[]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}
export function ribbonGeometry(lines: XY[][], width: number, h: number) {
  const v: number[] = []
  for (const l of lines) ribbon(l, width, h, v)
  return flatMesh(v)
}

export function MappedGround() {
  const light = useTheme((s) => s.theme) === 'light'
  const [ctx, setCtx] = useState<Context | null>(null)
  useEffect(() => { let on = true; loadContext().then((c) => { if (on) setCtx(c) }); return () => { on = false } }, [])
  const g = useMemo(() => {
    if (!ctx) return null
    // each area sits a few mm above the previous one, so overlapping polygons do not flicker
    const areas = ctx.areas.map((a, i) => ({ k: a.k, geom: flatPoly(a.poly, -0.25 + i * 0.002) }))
    const grade = ctx.rail.filter((r) => !r.sgr).map((r) => r.pts), sgr = ctx.rail.filter((r) => r.sgr).map((r) => r.pts)
    const piers: XY[] = []
    for (const l of sgr.slice(0, 1)) { const L = l.reduce((a, p, i) => (i ? a + dist(l[i - 1], p) : 0), 0); for (let d = 15; d < L; d += 32) piers.push(pointAlong(l, d).p) }
    return {
      areas, piers,
      ballast: ribbonGeometry(grade, 3.4, 0.22), rails: ribbonGeometry(grade, 1.1, 0.3),
      deck: ribbonGeometry(sgr, 5, SGR_DECK), deckUnder: ribbonGeometry(sgr, 5, SGR_DECK - 1.2), sgrRails: ribbonGeometry(sgr, 1.4, SGR_DECK + 0.15),
      busway: ribbonGeometry(ctx.busway, 3.5, 0.3),
    }
  }, [ctx])
  if (!ctx || !g) return null
  return (
    <group>
      {g.areas.map((a, i) => <mesh key={i} geometry={a.geom}><meshStandardMaterial color={AREA_COLOR[a.k][light ? 1 : 0]} roughness={1} /></mesh>)}
      <mesh geometry={g.ballast}><meshStandardMaterial color={light ? '#8b8378' : '#3a3733'} roughness={1} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.rails}><meshStandardMaterial color="#8b95a5" metalness={0.6} roughness={0.4} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.deck}><meshStandardMaterial color={light ? '#b8bec8' : '#59647a'} roughness={0.9} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.deckUnder}><meshStandardMaterial color="#475569" roughness={1} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g.sgrRails}><meshStandardMaterial color="#a3adbd" metalness={0.6} roughness={0.4} side={THREE.DoubleSide} /></mesh>
      {g.piers.map((p, i) => <mesh key={i} position={[p[0], (SGR_DECK - 1.2) / 2, -p[1]]}><cylinderGeometry args={[1.1, 1.1, SGR_DECK - 1.2, 10]} /><meshStandardMaterial color={light ? '#a3abb8' : '#4b5568'} roughness={1} /></mesh>)}
      <mesh geometry={g.busway}><meshStandardMaterial color={light ? '#b98a8a' : '#5c3a40'} roughness={0.95} side={THREE.DoubleSide} /></mesh>
      <Trees at={ctx.trees} />
    </group>
  )
}

function Trees({ at }: { at: XY[] }) {
  const crown = useRef<THREE.InstancedMesh>(null)
  const trunk = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color()
    at.forEach(([x, y], k) => {
      const r = 1.8 + hashRandom(k, 21) * 1.6
      o.position.set(x, 3 + r * 0.7, -y); o.scale.set(r, r * 0.9, r); o.updateMatrix()
      crown.current!.setMatrixAt(k, o.matrix)
      crown.current!.setColorAt(k, c.setHSL(0.3 + hashRandom(k, 22) * 0.06, 0.42, 0.22 + hashRandom(k, 23) * 0.1))
      o.position.set(x, 1.7, -y); o.scale.set(1, 1, 1); o.updateMatrix()
      trunk.current!.setMatrixAt(k, o.matrix)
    })
    for (const m of [crown.current!, trunk.current!]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere() }
  }, [at])
  return (
    <group>
      <instancedMesh ref={crown} args={[undefined, undefined, at.length]}><icosahedronGeometry args={[1, 1]} /><meshStandardMaterial roughness={1} /></instancedMesh>
      <instancedMesh ref={trunk} args={[undefined, undefined, at.length]}><cylinderGeometry args={[0.18, 0.25, 3.4, 5]} /><meshStandardMaterial color="#5b4636" roughness={1} /></instancedMesh>
    </group>
  )
}

// ---------------------------------------------------------------- names
function textSprite(text: string, ink: string, halo: string, bold: boolean) {
  const c = document.createElement('canvas')
  const font = `${bold ? 600 : 500} 44px system-ui, sans-serif`
  let g = c.getContext('2d')!
  g.font = font
  c.width = Math.ceil(g.measureText(text).width) + 24; c.height = 64
  g = c.getContext('2d')!
  g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round'
  g.lineWidth = 9; g.strokeStyle = halo; g.strokeText(text, 12, 32)
  g.fillStyle = ink; g.fillText(text, 12, 32)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return { t, aspect: c.width / c.height }
}

/** Longest segment of each main street, named flat on the carriageway like a paper map. */
const STREET_NAMES = (() => {
  const best = new Map<string, (typeof ROADS)[number]>()
  for (const s of ROADS) {
    if (s.name.startsWith('Unnamed') || (s.hw === 'residential' && s.length < 220)) continue
    const b = best.get(s.name)
    if (!b || s.length > b.length) best.set(s.name, s)
  }
  return [...best.values()].filter((s) => s.length > 110).map((s) => {
    const { p, heading } = pointAlong(s.pts, s.length / 2)
    // text reads left to right when seen from the south (north up)
    return { name: s.name, p, angle: Math.cos(heading) < 0 ? heading + Math.PI : heading, h: s.hw === 'residential' ? 11 : 18 }
  })
})()

export function Names() {
  const light = useTheme((s) => s.theme) === 'light'
  const [ctx, setCtx] = useState<Context | null>(null)
  useEffect(() => { let on = true; loadContext().then((c) => { if (on) setCtx(c) }); return () => { on = false } }, [])
  const ink = light ? '#0f172a' : '#f1f5f9', halo = light ? 'rgba(255,255,255,0.9)' : 'rgba(5,11,22,0.9)'
  const streets = useMemo(() => STREET_NAMES.map((s) => ({ ...s, ...textSprite(s.name, ink, halo, false) })), [ink, halo])
  const places = useMemo(() => (ctx?.places ?? []).map((p) => ({ ...p, ...textSprite(p.name, light ? '#7c2d12' : '#fcd9a8', halo, true) })), [ctx, light, halo])
  useEffect(() => () => streets.forEach((s) => s.t.dispose()), [streets])
  useEffect(() => () => places.forEach((s) => s.t.dispose()), [places])
  return (
    <group>
      {streets.map((s) => (
        <mesh key={s.name} position={[s.p[0], 1, -s.p[1]]} rotation={[-Math.PI / 2, 0, s.angle]} renderOrder={2}>
          <planeGeometry args={[s.h * s.aspect, s.h]} /><meshBasicMaterial map={s.t} transparent depthWrite={false} depthTest={false} opacity={0.9} toneMapped={false} />
        </mesh>
      ))}
      {places.map((p) => (
        <sprite key={p.name} position={[p.pos[0], 48, -p.pos[1]]} scale={[0.021 * p.aspect, 0.021, 1]} renderOrder={3}>
          <spriteMaterial map={p.t} transparent depthWrite={false} depthTest={false} sizeAttenuation={false} toneMapped={false} />
        </sprite>
      ))}
    </group>
  )
}
