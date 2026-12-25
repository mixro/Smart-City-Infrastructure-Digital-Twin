/**
 * 3D twin view (React Three Fiber). Same local frame as the map: three.x = east, three.z = −north.
 * Streets, buildings, waterways, the substation and HV towers come from OpenStreetMap (via Overture Maps);
 * cable and pipe routes are modelled along streets;
 * water levels use vertical exaggeration.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { isSmallScreen } from '../lib/viewport'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Line } from '@react-three/drei'
import * as THREE from 'three'
import { X } from 'lucide-react'
import { HV_LINES, HV_TOWERS, facing, MINOR_DRAINS, PONDS, PS01_POS, PS02_POS, RIVERS, STREETLIGHTS, SUBSTATION_POLY, SUBSTATION_POS, ASSETS, FACILITIES, WASTE_VEHICLES, COLLECTION_POINTS, TRANSFER_STATION, FEEDERS, FLOOD_CELLS, HW_RANK, REACHES, RESERVOIR, ROADS, ROAD_BY_ID, SIGNALS, TRANSFORMERS, WATER_MAINS, nodePos, type RoadSeg } from '../engine/city'
import { ORIGIN, dist, pointAlong, type XY } from '../engine/geo'
import { aspectAt } from '../engine/signals'
import { localHour } from '../engine/model'
import { useSim, viewWorld } from '../store/sim'
import { useOps } from '../store/ops'
import { useTheme } from '../store/theme'
import { SEVERITY_COLOR } from '../lib/theme'
import { Buildings, MappedGround, Names, extrude, flatPoly, ribbonGeometry } from './TwinGround'
import { signalClock, updateVehicles, vehicles } from '../lib/vehicles'
import { CONGESTION_COLOR, DEPT_COLOR, fillColor } from '../lib/theme'

const V3 = ([x, y]: XY, h = 0) => new THREE.Vector3(x, h, -y)
const WATER_EXAG = 12
const world = () => viewWorld()

const SUB_GEOM = flatPoly(SUBSTATION_POLY, 0.4)

/** Mapped river, ponds and minor drains (OpenStreetMap), shown as context. */
function MappedWater() {
  const light = useTheme((s) => s.theme) === 'light'
  const ponds = useMemo(() => PONDS.map((p) => flatPoly(p.poly, 0.2)), [])
  const rivers = useMemo(() => RIVERS.map((r) => ribbonGeometry([r.pts], r.width, 0.15)), [])
  const drains = useMemo(() => {
    const v: number[] = []
    for (const l of MINOR_DRAINS) for (let i = 1; i < l.length; i++) v.push(l[i - 1][0], 0.5, -l[i - 1][1], l[i][0], 0.5, -l[i][1])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3))
    return g
  }, [])
  return (
    <group>
      {ponds.map((g, i) => <mesh key={i} geometry={g}><meshStandardMaterial color={light ? '#5fa8d3' : '#0e4a6e'} roughness={0.2} metalness={0.3} side={THREE.DoubleSide} /></mesh>)}
      {rivers.map((g, i) => <mesh key={i} geometry={g}><meshStandardMaterial color={light ? '#4f97c4' : '#2277ae'} roughness={0.2} metalness={0.3} side={THREE.DoubleSide} /></mesh>)}
      <lineSegments geometry={drains}><lineBasicMaterial color="#2b7a8c" transparent opacity={0.7} /></lineSegments>
    </group>
  )
}

// ---------------------------------------------------------------- lighting
/** Unit vector to the sun [east, up, north] for the city's latitude and longitude at time t (UTC ms). */
function sunDirection(t: number): [number, number, number] {
  const d = new Date(t)
  const day = (t - Date.UTC(d.getUTCFullYear(), 0, 0)) / 86400000
  const dec = -0.4093 * Math.cos((2 * Math.PI * (day + 10)) / 365.25)
  const b = (2 * Math.PI * (day - 81)) / 365
  const eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b) // minutes
  const solarH = d.getUTCHours() + d.getUTCMinutes() / 60 + ORIGIN.lon / 15 + eot / 60
  const ha = ((solarH - 12) * Math.PI) / 12, lat = (ORIGIN.lat * Math.PI) / 180
  return [-Math.cos(dec) * Math.sin(ha), Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha), Math.cos(lat) * Math.sin(dec) - Math.sin(lat) * Math.cos(dec) * Math.cos(ha)]
}

function Lighting() {
  const amb = useRef<THREE.AmbientLight>(null)
  const sun = useRef<THREE.DirectionalLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  useFrame(({ scene }) => {
    const w = world()
    const h = localHour(w.t)
    const day = Math.max(0, Math.sin(((h - 6) / 12) * Math.PI)) // 0 at night
    const rainDim = 1 - Math.min(0.5, w.rain.intensity / 140)
    const light = useTheme.getState().theme === 'light'
    if (amb.current) amb.current.intensity = (0.18 + 0.4 * day) * rainDim + (light ? 0.9 : 0.12)
    if (hemi.current) hemi.current.intensity = (0.15 + 0.35 * day) * rainDim
    if (sun.current) {
      const [e, up, n] = sunDirection(w.t)
      sun.current.position.set(e * 2400, Math.max(150, up * 2400), -n * 2400)
      sun.current.intensity = 1.6 * day * rainDim
    }
    const bg = scene.background as THREE.Color
    const d = day * rainDim
    // light theme: pale sky by day that dims to slate at night; dark theme: deep navy
    if (light) bg.setRGB(0.32 + 0.5 * d, 0.37 + 0.5 * d, 0.45 + 0.47 * d)
    else bg.setRGB(0.02 + 0.03 * d, 0.035 + 0.05 * d, 0.07 + 0.08 * d)
    if (scene.fog) (scene.fog as THREE.Fog).color.copy(bg)
  })
  return (
    <>
      <ambientLight ref={amb} intensity={0.4} />
      <hemisphereLight ref={hemi} args={['#9fb8d8', '#0b1220', 0.3]} />
      <directionalLight ref={sun} position={[1500, 2000, 800]} intensity={1.2} color="#fff4e0" />
    </>
  )
}

// ---------------------------------------------------------------- ground & roads
function Ground() {
  const light = useTheme((s) => s.theme) === 'light'
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.5, 0]} receiveShadow>
        <planeGeometry args={[3400, 2900]} />
        <meshStandardMaterial color={light ? '#b4bfcc' : '#1a2942'} roughness={1} />
      </mesh>
      <gridHelper key={light ? 'l' : 'd'} args={[3400, 34, light ? '#9aa8b8' : '#16233a', light ? '#a8b4c2' : '#111b2d']} position={[0, -0.3, 0]} />
    </group>
  )
}

// Road ribbons follow the real street centrelines. One merged mesh, coloured per segment by congestion.
const ROAD_HALF_WIDTH = (s: RoadSeg) => s.width / 2
const ASPHALT = new THREE.Color('#2a3344'), ASPHALT_LIGHT = new THREE.Color('#6b7684')

function buildRoadGeometry() {
  const pos: number[] = [], faceSeg: string[] = [], segRange = new Map<string, [number, number]>()
  for (const s of ROADS) {
    const hw = ROAD_HALF_WIDTH(s)
    const start = pos.length / 3
    const n = s.pts.length
    const left: XY[] = [], right: XY[] = []
    for (let i = 0; i < n; i++) {
      const p = s.pts[i]
      const a = s.pts[Math.max(0, i - 1)], b = s.pts[Math.min(n - 1, i + 1)]
      let dx = b[0] - a[0], dy = b[1] - a[1]
      const L = Math.hypot(dx, dy) || 1
      dx /= L; dy /= L
      left.push([p[0] - dy * hw, p[1] + dx * hw]); right.push([p[0] + dy * hw, p[1] - dx * hw])
    }
    for (let i = 1; i < n; i++) {
      const quad = [left[i - 1], right[i - 1], right[i], left[i - 1], right[i], left[i]]
      for (const q of quad) pos.push(q[0], 0.35, -q[1])
      faceSeg.push(s.id, s.id)
    }
    segRange.set(s.id, [start, pos.length / 3])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.2), 3))
  g.computeVertexNormals()
  // junction pads hide the seams where ribbons meet
  const pads: number[] = []
  const padR = new Map<string, number>()
  for (const s of ROADS) for (const n of [s.a, s.b]) padR.set(n, Math.max(padR.get(n) ?? 0, ROAD_HALF_WIDTH(s)))
  for (const [n, r] of padR) {
    const [x, y] = nodePos(n)
    for (let k = 0; k < 12; k++) {
      const a0 = (k / 12) * Math.PI * 2, a1 = ((k + 1) / 12) * Math.PI * 2
      pads.push(x, 0.3, -y, x + Math.cos(a0) * r, 0.3, -(y + Math.sin(a0) * r), x + Math.cos(a1) * r, 0.3, -(y + Math.sin(a1) * r))
    }
  }
  const pg = new THREE.BufferGeometry()
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pads, 3))
  pg.computeVertexNormals()
  // dashed centre lines on two-way main roads
  const lines: number[] = []
  for (const s of ROADS) {
    if (s.oneway || HW_RANK[s.hw] < 3) continue
    for (let d = 6; d < s.length - 6; d += 9) {
      const a = pointAlong(s.pts, d).p, b = pointAlong(s.pts, Math.min(s.length - 6, d + 4)).p
      lines.push(a[0], 0.45, -a[1], b[0], 0.45, -b[1])
    }
  }
  const lg = new THREE.BufferGeometry()
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
  return { g, pg, lg, faceSeg, segRange }
}

function Roads() {
  const light = useTheme((s) => s.theme) === 'light'
  const { g, pg, lg, faceSeg, segRange } = useMemo(buildRoadGeometry, [])
  const tmp = useMemo(() => new THREE.Color(), [])
  const last = useRef(0)
  useFrame(({ clock }) => {
    if (clock.elapsedTime - last.current < 0.25) return
    last.current = clock.elapsedTime
    const w = world()
    const asphalt = useTheme.getState().theme === 'light' ? ASPHALT_LIGHT : ASPHALT
    const col = g.getAttribute('color') as THREE.BufferAttribute
    const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 6)
    for (const s of ROADS) {
      const lvl = w.segs[s.id].level
      tmp.set(CONGESTION_COLOR[lvl])
      const mix = lvl === 'closed' ? 0.4 + 0.5 * pulse : lvl === 'free' ? 0.28 : 0.6
      tmp.lerpColors(asphalt, tmp, mix)
      const [a, b] = segRange.get(s.id)!
      for (let i = a; i < b; i++) col.setXYZ(i, tmp.r, tmp.g, tmp.b)
    }
    col.needsUpdate = true
  })
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.faceIndex == null) return
    e.stopPropagation()
    const id = faceSeg[e.faceIndex]
    const st = useSim.getState()
    if (st.pickRoads) st.toggleRoadClosure(id); else st.select({ kind: 'road', id })
  }
  return (
    <group>
      <mesh geometry={pg}><meshStandardMaterial color={light ? ASPHALT_LIGHT : ASPHALT} roughness={0.95} side={THREE.DoubleSide} /></mesh>
      <mesh geometry={g} onClick={onClick}><meshStandardMaterial vertexColors roughness={0.85} side={THREE.DoubleSide} emissive="#ffffff" emissiveIntensity={0.02} /></mesh>
      <lineSegments geometry={lg}><lineBasicMaterial color="#e5e7eb" transparent opacity={0.55} /></lineSegments>
    </group>
  )
}

function Barriers() {
  const closures = useSim((st) => (st.tick, Object.keys(viewWorld().inputs.roadClosures).join()))
  useSim((st) => st.tick)
  const ids = closures ? closures.split(',') : []
  return (
    <group>
      {ids.flatMap((id) => {
        const s = ROAD_BY_ID.get(id)
        if (!s) return []
        const d0 = Math.min(20, s.length * 0.25)
        return [d0, s.length - d0].map((d, k) => {
          const { p, heading } = pointAlong(s.pts, d)
          return (
            <group key={`${id}-${k}`} position={V3(p, 0)} rotation-y={heading + Math.PI / 2}>
              {[-1, 0, 1].map((o, j) => <mesh key={j} position={[(o * s.width) / 3, 1.2, 0]}><boxGeometry args={[s.width / 3 - 0.2, 1.4, 0.6]} /><meshStandardMaterial color={j % 2 ? '#f8fafc' : '#dc2626'} emissive={j % 2 ? '#94a3b8' : '#dc2626'} emissiveIntensity={0.5} /></mesh>)}
            </group>
          )
        })
      })}
    </group>
  )
}

function IncidentBeacons() {
  const incidents = useOps((s) => s.incidents)
  const refs = useRef<THREE.Mesh[]>([])
  useFrame(({ clock }) => refs.current.forEach((m, i) => { if (m) { m.position.y = 70 + 6 * Math.sin(clock.elapsedTime * 2 + i); m.rotation.y = clock.elapsedTime } }))
  const open = Object.values(incidents).filter((i) => i.status !== 'Closed')
  return (
    <group>
      {open.map((inc, i) => (
        <group key={inc.id} position={V3(inc.pos)}>
          <mesh ref={(m) => { if (m) refs.current[i] = m }} rotation-x={Math.PI} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'incident', id: inc.id }) }}>
            <coneGeometry args={[9, 18, 4]} />
            <meshBasicMaterial color={SEVERITY_COLOR[inc.severity]} toneMapped={false} />
          </mesh>
          <mesh position={[0, 30, 0]}><cylinderGeometry args={[0.6, 0.6, 60]} /><meshBasicMaterial color={SEVERITY_COLOR[inc.severity]} transparent opacity={0.5} /></mesh>
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- facilities, bins & waste trucks
/** Public facilities, extruded from their mapped outlines. */
const FACILITY_GEOM = Object.fromEntries(FACILITIES.map((f) => {
  const a = Math.sqrt(f.areaM2 / f.floors) / 2
  const [x, y] = f.pos
  const ring: XY[] = f.outline ? (signedArea(f.outline) < 0 ? [...f.outline].reverse() : f.outline) : [[x - a, y - a], [x + a, y - a], [x + a, y + a], [x - a, y + a]]
  return [f.id, extrude([{ height: 0, ring }], () => f.floors * 4.2)]
}))
function signedArea(p: XY[]): number {
  return p.reduce((a, q, i) => { const o = p[(i + 1) % p.length]; return a + q[0] * o[1] - o[0] * q[1] }, 0) / 2
}

function Facilities() {
  const mats = useRef<Record<string, THREE.MeshStandardMaterial>>({})
  useFrame(({ clock }) => {
    const w = world()
    for (const f of FACILITIES) {
      const m = mats.current[f.id]
      if (!m) continue
      const sup = w.facilities[f.id].supply
      m.emissive.set(sup === 'grid' ? '#f472b6' : sup === 'backup' ? '#f59e0b' : '#000000')
      m.emissiveIntensity = sup === 'grid' ? 0.18 : sup === 'backup' ? 0.25 + 0.15 * Math.sin(clock.elapsedTime * 4) : 0
    }
  })
  return (
    <group>
      {FACILITIES.map((f) => {
        const h = f.floors * 4.2
        const g = FACILITY_GEOM[f.id]
        const [cx, cy] = f.pos
        return (
          <group key={f.id} position={V3(f.pos)} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: f.id }) }}>
            <group position={[-cx, 0, cy]}>
              <mesh geometry={g.walls}><meshStandardMaterial flatShading ref={(m) => { if (m) mats.current[f.id] = m }} color="#7a5a80" roughness={0.6} metalness={0.2} /></mesh>
              <mesh geometry={g.roofs}><meshStandardMaterial flatShading color="#94749a" roughness={0.8} side={THREE.DoubleSide} /></mesh>
            </group>
            {f.profile === 'hospital' && (
              <group position={[0, h + 0.6, 0]} rotation-x={-Math.PI / 2}>
                <mesh><planeGeometry args={[14, 4]} /><meshBasicMaterial color="#ef4444" /></mesh>
                <mesh><planeGeometry args={[4, 14]} /><meshBasicMaterial color="#ef4444" /></mesh>
              </group>
            )}
          </group>
        )
      })}
    </group>
  )
}

function WasteSites() {
  const bins = useRef<Record<string, THREE.Mesh>>({})
  useFrame(() => {
    const w = world()
    for (const c of COLLECTION_POINTS) {
      const m = bins.current[c.id]
      if (!m) continue
      const f = Math.min(1.2, w.waste.bins[c.id].fill / 100)
      m.scale.y = Math.max(0.05, f)
      m.position.y = (8 * Math.max(0.05, f)) / 2
      ;(m.material as THREE.MeshStandardMaterial).color.set(f >= 1 ? '#ef4444' : f > 0.8 ? '#f59e0b' : '#a3e635')
    }
  })
  return (
    <group>
      {COLLECTION_POINTS.map((c) => (
        <group key={c.id} position={V3(c.pos)} rotation-y={facing(c.id)} scale={0.36}>
          <mesh position={[0, 4, 0]}><boxGeometry args={[12, 8, 7]} /><meshStandardMaterial color="#334155" transparent opacity={0.35} /></mesh>
          <mesh ref={(m) => { if (m) bins.current[c.id] = m }}><boxGeometry args={[11, 8, 6]} /><meshStandardMaterial color="#a3e635" emissive="#365314" emissiveIntensity={0.4} /></mesh>
        </group>
      ))}
      <group position={V3(TRANSFER_STATION.pos)} rotation-y={facing('TS-01')}>
        <mesh position={[0, 4, 0]}><boxGeometry args={[22, 8, 15]} /><meshStandardMaterial color="#3f4a2a" roughness={0.8} /></mesh>
      </group>
    </group>
  )
}

function WasteTrucks() {
  const refs = useRef<Record<string, THREE.Group>>({})
  useFrame(() => {
    const w = world()
    for (const v of WASTE_VEHICLES) {
      const g = refs.current[v.id]
      const st = w.waste.vehicles[v.id]
      if (!g || !st) continue
      g.position.set(st.pos[0], 0, -st.pos[1])
      g.rotation.y = st.heading
    }
  })
  return (
    <group>
      {WASTE_VEHICLES.map((v) => (
        <group key={v.id} ref={(g) => { if (g) refs.current[v.id] = g }} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: v.id }) }}>
          <mesh position={[-0.8, 1.9, 0]}><boxGeometry args={[6.4, 2.8, 2.5]} /><meshStandardMaterial color="#65a30d" emissive="#a3e635" emissiveIntensity={0.25} /></mesh>
          <mesh position={[3.5, 1.6, 0]}><boxGeometry args={[1.9, 2.2, 2.4]} /><meshStandardMaterial color="#e2e8f0" /></mesh>
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- traffic signals
/** One signal head per approach, on a pole at the stop line (left kerb, as in Tanzania). Lamps show the live aspect. */
function TrafficSignals() {
  const heads = useMemo(() => SIGNALS.flatMap((sig) => sig.approaches.map((app) => {
    const s = ROAD_BY_ID.get(app.edge)!
    const { p } = pointAlong(app.forward ? s.pts : [...s.pts].reverse(), app.stopS)
    const off = ROAD_HALF_WIDTH(s) + 1.2
    // left of the direction of travel
    const pos: XY = [p[0] - Math.sin(app.heading) * off, p[1] + Math.cos(app.heading) * off]
    return { sig, app, pos }
  })), [])
  const lamps = useRef<THREE.InstancedMesh>(null)
  const col = useMemo(() => new THREE.Color(), [])
  const o = useMemo(() => new THREE.Object3D(), [])
  const placed = useRef(false)
  useFrame(({ clock }) => {
    const m = lamps.current
    if (!m) return
    if (!placed.current) {
      heads.forEach((h, k) => {
        for (let j = 0; j < 3; j++) {
          o.position.set(h.pos[0], 7.6 - j * 1.1, -h.pos[1])
          o.rotation.set(0, h.app.heading, 0)
          o.updateMatrix()
          m.setMatrixAt(k * 3 + j, o.matrix)
        }
      })
      m.instanceMatrix.needsUpdate = true
      placed.current = true
    }
    const w = world()
    heads.forEach((h, k) => {
      const a = aspectAt(h.sig, h.app.phase, signalClock.t, w.signals[h.sig.id]?.dark)
      const flash = a === 'off' && Math.sin(clock.elapsedTime * 6) > 0
      m.setColorAt(k * 3, col.set(a === 'R' ? '#ff2a2a' : '#2a0c0c'))
      m.setColorAt(k * 3 + 1, col.set(a === 'Y' || flash ? '#ffb020' : '#2a1d05'))
      m.setColorAt(k * 3 + 2, col.set(a === 'G' ? '#22ff77' : '#062a14'))
    })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  return (
    <group>
      {heads.map((h, k) => (
        <group key={k} position={V3(h.pos)} rotation-y={h.app.heading} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: h.sig.id }) }}>
          <mesh position={[0, 3.6, 0]}><cylinderGeometry args={[0.18, 0.22, 7.2, 6]} /><meshStandardMaterial color="#9ca3af" metalness={0.6} roughness={0.4} /></mesh>
          <mesh position={[0.35, 6.5, 0]}><boxGeometry args={[0.7, 3.6, 1.2]} /><meshStandardMaterial color="#111827" /></mesh>
        </group>
      ))}
      <instancedMesh ref={lamps} args={[undefined, undefined, heads.length * 3]} frustumCulled={false}>
        <sphereGeometry args={[0.48, 10, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  )
}

// ---------------------------------------------------------------- streetlights (outage visible at night)
const ARM = 1.8 // m, lamp arm reaching over the carriageway
interface Pole { p: XY; y: number; tilt?: number }
const COLUMNS: Pole[] = STREETLIGHTS.map((l) => ({ p: l.p, y: 4.1 }))
const ARMS: Pole[] = STREETLIGHTS.map((l) => ({ p: [l.p[0] + (Math.cos(l.arm) * ARM) / 2, l.p[1] + (Math.sin(l.arm) * ARM) / 2], y: 8.15, tilt: l.arm }))

/** Many identical poles in one draw call; tilt lays a pole flat, pointing in that direction. */
function Poles({ at, height, radius, color }: { at: Pole[]; height: number; radius: number; color: string }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  useEffect(() => {
    const o = new THREE.Object3D()
    o.rotation.order = 'YXZ'
    at.forEach((a, k) => {
      o.position.set(a.p[0], a.y, -a.p[1])
      o.rotation.set(0, a.tilt ?? 0, a.tilt === undefined ? 0 : -Math.PI / 2)
      o.updateMatrix()
      ref.current!.setMatrixAt(k, o.matrix)
    })
    ref.current!.instanceMatrix.needsUpdate = true
    ref.current!.computeBoundingSphere()
  }, [at])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, at.length]}>
      <cylinderGeometry args={[radius, radius, height, 5]} />
      <meshStandardMaterial color={color} metalness={0.5} roughness={0.5} />
    </instancedMesh>
  )
}

function Streetlights() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const nodes = STREETLIGHTS
  const col = useMemo(() => new THREE.Color(), [])
  const last = useRef(-1)
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m || clock.elapsedTime - last.current < 0.3) return
    if (last.current < 0) {
      const o = new THREE.Object3D()
      nodes.forEach((n, k) => { o.position.set(n.p[0] + Math.cos(n.arm) * ARM, 8, -(n.p[1] + Math.sin(n.arm) * ARM)); o.updateMatrix(); m.setMatrixAt(k, o.matrix) })
      m.instanceMatrix.needsUpdate = true
    }
    last.current = clock.elapsedTime
    const w = world()
    nodes.forEach((n, k) => { col.set(w.tx[n.tx].lightsOn ? '#ffd27a' : '#1f2937'); m.setColorAt(k, col) })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, nodes.length]}>
        <sphereGeometry args={[0.8, 8, 8]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <Poles at={COLUMNS} height={8.2} radius={0.14} color="#7c8797" />
      <Poles at={ARMS} height={ARM} radius={0.09} color="#7c8797" />
    </group>
  )
}

// ---------------------------------------------------------------- drainage & floods
function Drainage() {
  const light = useTheme((s) => s.theme) === 'light'
  const water = useRef<Record<string, THREE.Mesh[]>>({})
  const tmp = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const w = world()
    for (const r of REACHES) {
      const st = w.reaches[r.id]
      tmp.set(fillColor(st.fill / 100))
      for (const m of water.current[r.id] ?? []) {
        const hgt = 0.4 + (st.level / r.fullDepth) * 7
        m.scale.y = hgt
        m.position.y = -6 + hgt / 2
        ;(m.material as THREE.MeshStandardMaterial).color.copy(tmp)
        ;(m.material as THREE.MeshStandardMaterial).emissive.copy(tmp).multiplyScalar(0.35)
      }
    }
  })
  return (
    <group>
      {REACHES.map((r) => r.pts.slice(1).map((b, i) => {
        const a = r.pts[i]
        const L = dist(a, b)
        const mid: XY = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
        const W = r.id === 'D2' ? 5 : 8
        return (
          <group key={`${r.id}-${i}`} position={V3(mid)} rotation-y={ang} onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: r.id }) }}>
            <mesh position={[0, -3, 0]}><boxGeometry args={[L + W * 0.6, 6.4, W + 3]} /><meshStandardMaterial color={light ? '#8a9aa6' : '#132027'} roughness={1} /></mesh>
            <mesh ref={(m) => { if (m) { (water.current[r.id] ||= []); if (!water.current[r.id].includes(m)) water.current[r.id].push(m) } }}>
              <boxGeometry args={[L + W * 0.5, 1, W]} />
              <meshStandardMaterial color="#2dd4bf" transparent opacity={0.85} roughness={0.2} metalness={0.3} />
            </mesh>
          </group>
        )
      }))}
    </group>
  )
}

function Floods() {
  const refs = useRef<Record<string, THREE.Mesh>>({})
  const shapes = useMemo(() => FLOOD_CELLS.map((f) => ({ id: f.id, geom: new THREE.ShapeGeometry(new THREE.Shape(f.poly.map(([x, y]) => new THREE.Vector2(x, y)))) })), [])
  useFrame(({ clock }) => {
    const w = world()
    for (const f of FLOOD_CELLS) {
      const m = refs.current[f.id]
      if (!m) continue
      const d = w.flood[f.id].depth
      m.visible = d > 0.005
      m.position.y = 0.6 + d * WATER_EXAG
      const mat = m.material as THREE.MeshStandardMaterial
      mat.opacity = Math.min(0.8, 0.25 + d * 1.2) * (0.9 + 0.1 * Math.sin(clock.elapsedTime * 2))
      mat.color.set(d > 0.3 ? '#2563eb' : '#60a5fa')
    }
  })
  return (
    <group>
      {shapes.map((s) => (
        <mesh key={s.id} ref={(m) => { if (m) refs.current[s.id] = m }} geometry={s.geom} rotation-x={-Math.PI / 2} visible={false}
          onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'flood', id: s.id }) }}>
          <meshStandardMaterial color="#60a5fa" transparent opacity={0.5} roughness={0.1} metalness={0.4} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- water assets
function WaterNet() {
  const resWater = useRef<THREE.Mesh>(null)
  const imp1 = useRef<THREE.Mesh>(null)
  const imp2 = useRef<THREE.Mesh>(null)
  const lines = useRef<Record<string, any>>({})
  useFrame((_, dt) => {
    const w = world()
    const running = useSim.getState().running
    const f = w.reservoir.levelPct / 100
    if (resWater.current) { resWater.current.scale.y = Math.max(0.02, f); resWater.current.position.y = 36 + (10 * Math.max(0.02, f)) / 2 }
    if (imp1.current && running) imp1.current.rotation.y += dt * (w.ps01.running ? 4 * w.ps01.pumpsOn : 0)
    if (imp2.current && running) imp2.current.rotation.y += dt * (w.ps02.running ? 5 : 0)
    if (imp1.current) (imp1.current.material as THREE.MeshStandardMaterial).color.set(w.ps01.running ? '#38bdf8' : w.ps01.status === 'stopped' ? '#64748b' : '#ef4444')
    if (imp2.current) (imp2.current.material as THREE.MeshStandardMaterial).color.set(w.ps02.running ? '#38bdf8' : '#ef4444')
    for (const m of WATER_MAINS) {
      const l = lines.current[m.id]
      if (!l) continue
      const flowing = m.id === 'WM-01' ? w.ps01.running : m.id === 'WM-05' ? w.ps02.running : true
      if (running && flowing) l.material.dashOffset -= dt * 18
      l.material.color.set(flowing ? '#38bdf8' : '#475569')
    }
  })
  const pump = (pos: XY, ref: React.RefObject<THREE.Mesh | null>, id: string) => (
    <group position={V3(pos)} rotation-y={facing(id)} scale={0.3} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id }) }}>
      <mesh position={[0, 8, 0]}><boxGeometry args={[40, 16, 26]} /><meshStandardMaterial color="#1e3a5f" metalness={0.3} roughness={0.6} /></mesh>
      <mesh ref={ref} position={[0, 20, 0]}><torusGeometry args={[9, 2, 8, 24]} /><meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.4} /></mesh>
    </group>
  )
  return (
    <group>
      {WATER_MAINS.map((m) => (
        <Line key={m.id} ref={(l: any) => { if (l) lines.current[m.id] = l }} points={m.pts.map((p) => V3(p, 2.5))} color="#38bdf8" lineWidth={m.diameterMm / 120} dashed dashSize={14} gapSize={10} />
      ))}
      <group position={V3(RESERVOIR.pos)} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: 'R-01' }) }}>
        {[[-9, -9], [9, -9], [-9, 9], [9, 9]].map(([x, z], i) => <mesh key={i} position={[x, 18, z]}><cylinderGeometry args={[1, 1, 36]} /><meshStandardMaterial color="#334155" /></mesh>)}
        <mesh position={[0, 41, 0]}><cylinderGeometry args={[15, 15, 10, 32, 1, true]} /><meshStandardMaterial color="#94a3b8" transparent opacity={0.25} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 46.4, 0]}><cylinderGeometry args={[15.4, 15.4, 0.8, 32]} /><meshStandardMaterial color="#475569" /></mesh>
        <mesh ref={resWater} position={[0, 41, 0]}><cylinderGeometry args={[14.5, 14.5, 10, 32]} /><meshStandardMaterial color="#0ea5e9" emissive="#0369a1" emissiveIntensity={0.5} transparent opacity={0.85} /></mesh>
      </group>
      {pump(PS01_POS, imp1, 'PS-01')}
      {pump(PS02_POS, imp2, 'PS-02')}
    </group>
  )
}

// ---------------------------------------------------------------- electrical
const FEEDER_LINES = FEEDERS.flatMap((f) => f.lines.filter((l) => l.length > 1 && dist(l[0], l[1]) > 0).map((l) => ({ f, l })))
/** Direction of the nearest 132 kV span at a tower. */
function lineHeading(p: XY): number {
  let best = 0, bd = Infinity
  for (const l of HV_LINES) for (let i = 1; i < l.length; i++) {
    const d = dist(p, l[i - 1]) + dist(p, l[i]) - dist(l[i - 1], l[i])
    if (d < bd) { bd = d; best = Math.atan2(l[i][1] - l[i - 1][1], l[i][0] - l[i - 1][0]) }
  }
  return best
}
/** 11 kV poles every ~45 m under the feeder lines. */
const FEEDER_POLES: Pole[] = (() => {
  const out: Pole[] = []
  for (const { l } of FEEDER_LINES) {
    const L = l.reduce((a, q, i) => (i ? a + dist(l[i - 1], q) : 0), 0)
    for (let d = 20; d < L; d += 45) {
      const { p } = pointAlong(l, d)
      if (!out.some((o) => dist(o.p, p) < 20)) out.push({ p, y: 4.6 })
    }
  }
  return out
})()

function Electrical() {
  const tx = useRef<Record<string, THREE.Mesh>>({})
  const rings = useRef<Record<string, THREE.Mesh>>({})
  const lines = useRef<any[]>([])
  const tmp = useMemo(() => new THREE.Color(), [])
  useFrame(({ clock }, dt) => {
    const w = world()
    const running = useSim.getState().running
    for (const t of TRANSFORMERS) {
      const s = w.tx[t.id]
      const m = tx.current[t.id]
      if (!m) continue
      tmp.set(!s.energized ? '#475569' : s.loading > 95 ? '#ef4444' : s.loading > 80 ? '#f59e0b' : '#22c55e')
      const mat = m.material as THREE.MeshStandardMaterial
      mat.emissive.copy(tmp).multiplyScalar(s.energized ? 0.5 : 0)
      const ring = rings.current[t.id]
      if (ring) { ring.visible = !s.energized; ring.scale.setScalar(1 + 0.3 * Math.sin(clock.elapsedTime * 5)) }
    }
    for (const l of lines.current) {
      if (!l) continue
      const on = w.feeders[l.userData.feeder]?.energized
      if (running && on) l.material.dashOffset -= dt * 30
      l.material.color.set(on ? l.userData.color : '#475569')
    }
  })
  return (
    <group>
      <group onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: 'SS-01' }) }}>
        <mesh geometry={SUB_GEOM}><meshStandardMaterial color="#6b7280" side={THREE.DoubleSide} /></mesh>
        <group position={V3(SUBSTATION_POS)}>
          {[[-18, -10], [0, -10], [18, -10]].map(([x, z], i) => <mesh key={i} position={[x, 4.5, z]}><boxGeometry args={[9, 9, 7]} /><meshStandardMaterial color="#4b5563" metalness={0.5} roughness={0.4} emissive="#f5b942" emissiveIntensity={0.08} /></mesh>)}
          <mesh position={[0, 4, 14]}><boxGeometry args={[40, 8, 10]} /><meshStandardMaterial color="#374151" /></mesh>
        </group>
      </group>
      {/* the two incoming 132 kV circuits and their towers, as mapped; cross-arms stand square to the line */}
      {HV_LINES.map((l, i) => <Line key={i} points={l.map((p) => V3(p, 25))} color="#fde68a" lineWidth={1.4} transparent opacity={0.85} />)}
      {HV_TOWERS.map((p, i) => (
        <group key={i} position={V3(p)} rotation-y={lineHeading(p) + Math.PI / 2}>
          <mesh position={[0, 13, 0]}><cylinderGeometry args={[0.6, 2.2, 26, 4]} /><meshStandardMaterial color="#94a3b8" metalness={0.6} wireframe /></mesh>
          <mesh position={[0, 25, 0]}><boxGeometry args={[12, 0.6, 0.6]} /><meshStandardMaterial color="#94a3b8" /></mesh>
        </group>
      ))}
      {TRANSFORMERS.map((t) => (
        <group key={t.id} position={V3(t.pos)} rotation-y={facing(t.id)} scale={0.7} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: t.id }) }}>
          <mesh position={[0, 0.3, 0]}><boxGeometry args={[7, 0.6, 6]} /><meshStandardMaterial color="#1f2937" /></mesh>
          <mesh ref={(m) => { if (m) tx.current[t.id] = m }} position={[0, 2, 0]}><boxGeometry args={[4, 3, 3]} /><meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.5} /></mesh>
          <mesh ref={(m) => { if (m) rings.current[t.id] = m }} position={[0, 1, 0]} rotation-x={-Math.PI / 2} visible={false}><ringGeometry args={[9, 11, 32]} /><meshBasicMaterial color="#ef4444" transparent opacity={0.8} /></mesh>
        </group>
      ))}
      <Poles at={FEEDER_POLES} height={9.2} radius={0.16} color="#8a7460" />
      {FEEDER_LINES.map(({ f, l }, k) => (
        <Line key={`${f.id}-${k}`} ref={(x: any) => { if (x) { x.userData = { feeder: f.id, color: f.color }; lines.current[k] = x } }} points={l.map((p) => V3(p, 9))} color={f.color} lineWidth={1.4} dashed dashSize={8} gapSize={5} />
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- vehicles & rain
function Vehicles() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const o = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const MAX = 440
  useFrame((_, dt) => {
    const st = useSim.getState()
    updateVehicles(viewWorld(), Math.min(0.1, dt), st.running)
    const m = ref.current
    if (!m) return
    const night = (() => { const h = localHour(viewWorld().t); return h < 6.3 || h > 18.3 })()
    vehicles.forEach((v, i) => {
      if (i >= MAX) return
      o.position.set(v.x, 1.4, -v.y)
      o.rotation.set(0, v.heading, 0)
      const big = v.kind < 2
      o.scale.set(big ? 9.5 : 4.4, big ? 3 : 1.5, big ? 2.5 : 1.8)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      col.set(night ? (v.kind % 2 ? '#fde68a' : '#fca5a5') : big ? '#fbbf24' : ['#e2e8f0', '#93c5fd', '#cbd5e1', '#f8fafc'][v.kind % 4])
      m.setColorAt(i, col)
    })
    m.count = Math.min(MAX, vehicles.length)
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, MAX]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial emissive="#ffffff" emissiveIntensity={0.25} roughness={0.5} />
    </instancedMesh>
  )
}

function Rain() {
  const N = 9000
  const geom = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const pos = new Float32Array(N * 6)
    for (let i = 0; i < N; i++) {
      const x = (Math.random() - 0.5) * 3000, y = Math.random() * 900, z = (Math.random() - 0.5) * 2600
      pos.set([x, y, z, x - 2, y - 18, z], i * 6)
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    return g
  }, [])
  const ref = useRef<THREE.LineSegments>(null)
  useFrame((_, dt) => {
    const w = world()
    const n = Math.min(N, Math.round(w.rain.intensity * 110))
    geom.setDrawRange(0, n * 2)
    if (!n || !useSim.getState().running) return
    const pos = geom.attributes.position.array as Float32Array
    const fall = 520 * Math.min(0.05, dt)
    for (let i = 0; i < n; i++) {
      const k = i * 6
      pos[k + 1] -= fall; pos[k + 4] -= fall; pos[k] -= fall * 0.1; pos[k + 3] -= fall * 0.1
      if (pos[k + 1] < 0) { const y = 700 + Math.random() * 200; pos[k + 1] = y; pos[k + 4] = y - 18; const x = (Math.random() - 0.5) * 3000; pos[k] = x; pos[k + 3] = x - 2 }
    }
    geom.attributes.position.needsUpdate = true
  })
  return (
    <lineSegments ref={ref} geometry={geom} frustumCulled={false}>
      <lineBasicMaterial color="#a5c8ff" transparent opacity={0.4} />
    </lineSegments>
  )
}

// ---------------------------------------------------------------- asset pins + labels
/** Label state is written in the render loop and read by a plain DOM overlay (no React re-render per frame). */
const label = { el: null as HTMLDivElement | null, hover: null as string | null }

function Pins() {
  const selection = useSim((s) => s.selection)
  const v = useMemo(() => new THREE.Vector3(), [])
  const groups = useRef<Record<string, THREE.Group>>({})
  useFrame(({ camera, size }) => {
    const w = world()
    for (const id in w.waste.vehicles) { const g = groups.current[id]; if (g) g.position.set(w.waste.vehicles[id].pos[0], 0, -w.waste.vehicles[id].pos[1]) }
    const el = label.el
    if (!el) return
    const id = label.hover ?? (selection?.kind === 'asset' ? selection.id : null)
    const a = id ? ASSETS.find((x) => x.id === id) : null
    if (!a || a.type === 'Stormwater channel') { el.style.display = 'none'; return }
    const h = pinHeight(a.id)
    const p = w.waste.vehicles[a.id]?.pos ?? a.pos
    v.set(p[0], h + 10, -p[1]).project(camera)
    if (v.z > 1) { el.style.display = 'none'; return }
    el.style.display = 'flex'
    el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px)`
    if (el.dataset.id !== a.id) { el.dataset.id = a.id; el.innerHTML = `<b>${a.id}</b><span>${a.type}</span><em>SIMULATED</em>` }
  })
  return (
    <group>
      {ASSETS.filter((a) => a.type !== 'Stormwater channel' && a.type !== 'Traffic signal').map((a) => {
        const h = pinHeight(a.id)
        return (
          <group key={a.id} position={V3(a.pos)} ref={(g) => { if (g && a.id.startsWith('WV-')) groups.current[a.id] = g }}>
            <mesh position={[0, h, 0]} onPointerOver={(e) => { e.stopPropagation(); label.hover = a.id; document.body.style.cursor = 'pointer' }} onPointerOut={() => { label.hover = null; document.body.style.cursor = '' }}
              onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: a.id }) }}>
              <sphereGeometry args={[selection?.id === a.id ? 7 : 5, 16, 16]} />
              <meshBasicMaterial color={DEPT_COLOR[a.dept]} toneMapped={false} />
            </mesh>
            <mesh position={[0, h / 2, 0]}><cylinderGeometry args={[0.5, 0.5, h]} /><meshBasicMaterial color={DEPT_COLOR[a.dept]} transparent opacity={0.4} /></mesh>
          </group>
        )
      })}
    </group>
  )
}
const pinHeight = (id: string) => (id === 'R-01' ? 58 : id.startsWith('WZ') ? 30 : id.startsWith('BLD') ? 52 : id.startsWith('CP') ? 22 : 38)

/** Compass: the needle follows the camera, and a click turns the view back to north up. */
const compass = { el: null as SVGSVGElement | null, north: false }
function CompassSync() {
  useFrame(({ camera, controls }) => {
    const c = controls as unknown as { target: THREE.Vector3; update: () => void } | null
    if (!c) return
    const dx = camera.position.x - c.target.x, dz = camera.position.z - c.target.z
    const az = Math.atan2(dx, dz) // 0 when the camera is due south of the target
    if (compass.north) {
      const r = Math.hypot(dx, dz), next = Math.abs(az) < 0.01 ? 0 : az * 0.82
      camera.position.x = c.target.x + r * Math.sin(next)
      camera.position.z = c.target.z + r * Math.cos(next)
      c.update()
      if (next === 0) compass.north = false
    }
    if (compass.el) compass.el.style.transform = `rotate(${az}rad)`
  })
  return null
}

export default function Twin3D() {
  // Dismissed only for this page load: a refresh shows the note again.
  const [noteOpen, setNoteOpen] = useState(true)
  return (
    <div className="twin3d">
      <Canvas camera={{ position: [0, 1650, 1800], fov: 38, near: 5, far: 14000 }} dpr={[1, 2]} gl={{ antialias: true }}
        onCreated={({ scene }) => { scene.background = new THREE.Color('#050b16'); scene.fog = new THREE.Fog('#050b16', 2600, 7500) }}
        onPointerMissed={() => {}}>
        <Lighting />
        <Ground />
        <MappedGround />
        <Roads />
        <Barriers />
        <Buildings />
        <Streetlights />
        <TrafficSignals />
        <MappedWater />
        <Drainage />
        <Floods />
        <WaterNet />
        <Electrical />
        <Vehicles />
        <Rain />
        <Facilities />
        <WasteSites />
        <WasteTrucks />
        <Pins />
        <Names />
        <CompassSync />
        <IncidentBeacons />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={1.38} minDistance={40} maxDistance={5200} target={[0, 0, 0]} />
      </Canvas>
      <div className="pin-label pin-float" ref={(el) => { label.el = el }} style={{ display: 'none' }} />
      <button className="compass" onClick={() => { compass.north = true }} aria-label="Turn the view to north up" title="North up">
        <svg ref={(el) => { compass.el = el }} viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
          <path d="M20 13 L24.5 23 L20 21 L15.5 23 Z" fill="#ef4444" /><path d="M20 34 L16.5 25 L20 26.5 L23.5 25 Z" fill="currentColor" opacity="0.45" />
          <text x="20" y="10" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="currentColor">N</text>
        </svg>
      </button>
      {noteOpen && <div className="twin-note">
        <button className="twin-note-x" onClick={() => setNoteOpen(false)} aria-label="Close 3D twin info" title="Close"><X size={14} /></button>
        <b>3D twin</b>
        {isSmallScreen()
          ? <span>Drag to turn, pinch to zoom, two fingers to move. Water levels exaggerated ×{WATER_EXAG}.</span>
          : <span>Streets, building outlines, railways, parks, trees, streams, the substation and 132 kV towers from OpenStreetMap; river traced from satellite imagery. North is up. Equipment positions, cables and pipes are modelled along streets. Water levels exaggerated ×{WATER_EXAG} vertically. Drag to orbit, right-drag to pan, scroll to zoom.</span>}
      </div>}
    </div>
  )
}
