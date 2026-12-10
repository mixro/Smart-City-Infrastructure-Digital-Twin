/**
 * 3D twin view (React Three Fiber). Same local frame as the map: three.x = east, three.z = −north.
 * Building massing is PROCEDURAL and schematic; water levels use vertical exaggeration.
 */
import { useMemo, useRef } from 'react'
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Line } from '@react-three/drei'
import * as THREE from 'three'
import { ASSETS, FACILITIES, WASTE_VEHICLES, COLLECTION_POINTS, TRANSFER_STATION, FEEDERS, FLOOD_CELLS, GRID_X, GRID_Y, REACHES, RESERVOIR, ROADS, TRANSFORMERS, WATER_MAINS, nodeId, nodePos } from '../engine/city'
import { dist, pointInPolygon, type XY } from '../engine/geo'
import { hashRandom } from '../engine/rng'
import { localHour } from '../engine/model'
import { useSim, viewWorld } from '../store/sim'
import { useOps } from '../store/ops'
import { SEVERITY_COLOR } from '../lib/theme'
import { updateVehicles, vehicles } from '../lib/vehicles'
import { CONGESTION_COLOR, DEPT_COLOR, fillColor } from '../lib/theme'

const V3 = ([x, y]: XY, h = 0) => new THREE.Vector3(x, h, -y)
const WATER_EXAG = 12
const world = () => viewWorld()

function distToPolyline(p: XY, pts: XY[]) {
  let best = Infinity
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i]
    const dx = bx - ax, dy = by - ay
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy))
  }
  return best
}

// ---------------------------------------------------------------- lighting
function Lighting() {
  const amb = useRef<THREE.AmbientLight>(null)
  const sun = useRef<THREE.DirectionalLight>(null)
  const hemi = useRef<THREE.HemisphereLight>(null)
  useFrame(({ scene }) => {
    const w = world()
    const h = localHour(w.t)
    const day = Math.max(0, Math.sin(((h - 6) / 12) * Math.PI)) // 0 at night
    const rainDim = 1 - Math.min(0.5, w.rain.intensity / 140)
    if (amb.current) amb.current.intensity = (0.18 + 0.4 * day) * rainDim
    if (hemi.current) hemi.current.intensity = (0.15 + 0.35 * day) * rainDim
    if (sun.current) {
      const a = ((h - 6) / 12) * Math.PI
      sun.current.position.set(Math.cos(a) * 2000, Math.max(150, Math.sin(a) * 2200), 800)
      sun.current.intensity = 1.6 * day * rainDim
    }
    const bg = scene.background as THREE.Color
    bg.setRGB(0.02 + 0.03 * day * rainDim, 0.035 + 0.05 * day * rainDim, 0.07 + 0.08 * day * rainDim)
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
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.5, 0]} receiveShadow>
        <planeGeometry args={[3400, 2900]} />
        <meshStandardMaterial color="#0d1625" roughness={1} />
      </mesh>
      <gridHelper args={[3400, 34, '#16233a', '#111b2d']} position={[0, -0.3, 0]} />
    </group>
  )
}

function Roads() {
  const mats = useRef<Record<string, THREE.MeshStandardMaterial>>({})
  const tmp = useMemo(() => new THREE.Color(), [])
  const last = useRef(0)
  useFrame(({ clock }) => {
    if (clock.elapsedTime - last.current < 0.25) return
    last.current = clock.elapsedTime
    const w = world()
    for (const s of ROADS) {
      const m = mats.current[s.id]
      if (!m) continue
      const lvl = w.segs[s.id].level
      tmp.set(CONGESTION_COLOR[lvl])
      m.emissive.copy(tmp).multiplyScalar(lvl === 'closed' ? 0.5 + 0.3 * Math.sin(clock.elapsedTime * 6) : 0.22)
    }
  })
  return (
    <group>
      {ROADS.map((s) => {
        const horiz = s.pts[0][1] === s.pts[1][1]
        const width = s.lanes * 4 + 6
        const mid: XY = [(s.pts[0][0] + s.pts[1][0]) / 2, (s.pts[0][1] + s.pts[1][1]) / 2]
        return (
          <mesh key={s.id} position={V3(mid, 0.3)} onClick={(e) => { e.stopPropagation(); const st = useSim.getState(); if (st.pickRoads) st.toggleRoadClosure(s.id); else st.select({ kind: 'road', id: s.id }) }}>
            <boxGeometry args={horiz ? [s.length + width, 0.6, width] : [width, 0.6, s.length + width]} />
            <meshStandardMaterial ref={(m) => { if (m) mats.current[s.id] = m }} color="#1b2638" roughness={0.9} emissive="#22c55e" emissiveIntensity={1} />
          </mesh>
        )
      })}
    </group>
  )
}

/** Red/white barriers at both ends of scenario-closed roads. */
function Barriers() {
  const closures = useSim((st) => (st.tick, Object.keys(viewWorld().inputs.roadClosures).join()))
  useSim((st) => st.tick)
  const ids = closures ? closures.split(',') : []
  return (
    <group>
      {ids.flatMap((id) => {
        const s = ROADS.find((r) => r.id === id)
        if (!s) return []
        const [a, b] = s.pts
        const L = s.length
        const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L
        const horiz = a[1] === b[1]
        return [30, L - 30].map((d, k) => (
          <group key={`${id}-${k}`} position={V3([a[0] + ux * d, a[1] + uy * d], 0)} rotation-y={horiz ? Math.PI / 2 : 0}>
            {[-8, 0, 8].map((o, j) => <mesh key={j} position={[o, 3, 0]}><boxGeometry args={[6.5, 3, 1.5]} /><meshStandardMaterial color={j % 2 ? '#f8fafc' : '#dc2626'} emissive={j % 2 ? '#94a3b8' : '#dc2626'} emissiveIntensity={0.5} /></mesh>)}
          </group>
        ))
      })}
    </group>
  )
}

/** Pulsing beacons over open incidents. */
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
        const side = Math.sqrt(f.areaM2 / f.floors)
        const h = f.floors * 4.2
        return (
          <group key={f.id} position={V3(f.pos)} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: f.id }) }}>
            <mesh position={[0, h / 2, 0]}><boxGeometry args={[side, h, side * 0.8]} /><meshStandardMaterial ref={(m) => { if (m) mats.current[f.id] = m }} color="#4a3a52" roughness={0.6} metalness={0.2} /></mesh>
            {f.profile === 'hospital' && (
              <group position={[0, h + 0.6, 0]} rotation-x={-Math.PI / 2}>
                <mesh><planeGeometry args={[24, 7]} /><meshBasicMaterial color="#ef4444" /></mesh>
                <mesh><planeGeometry args={[7, 24]} /><meshBasicMaterial color="#ef4444" /></mesh>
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
        <group key={c.id} position={V3(c.pos)}>
          <mesh position={[0, 4, 0]}><boxGeometry args={[12, 8, 7]} /><meshStandardMaterial color="#334155" transparent opacity={0.35} /></mesh>
          <mesh ref={(m) => { if (m) bins.current[c.id] = m }}><boxGeometry args={[11, 8, 6]} /><meshStandardMaterial color="#a3e635" emissive="#365314" emissiveIntensity={0.4} /></mesh>
        </group>
      ))}
      <group position={V3(TRANSFER_STATION.pos)}>
        <mesh position={[0, 7, 0]}><boxGeometry args={[60, 14, 36]} /><meshStandardMaterial color="#3f4a2a" roughness={0.8} /></mesh>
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
          <mesh position={[0, 4.5, 0]}><boxGeometry args={[18, 8, 7]} /><meshStandardMaterial color="#65a30d" emissive="#a3e635" emissiveIntensity={0.25} /></mesh>
          <mesh position={[10, 3.5, 0]}><boxGeometry args={[5, 6, 6.5]} /><meshStandardMaterial color="#e2e8f0" /></mesh>
        </group>
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- buildings
function windowTexture() {
  const c = document.createElement('canvas')
  c.width = 64; c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 64, 128)
  for (let y = 4; y < 128; y += 10) for (let x = 4; x < 64; x += 10) {
    const on = hashRandom(x * 31 + y, 4) > 0.45
    g.fillStyle = on ? `rgba(255,${200 + Math.floor(hashRandom(x + y * 7, 2) * 40)},140,${0.6 + hashRandom(x, y) * 0.4})` : '#05080d'
    g.fillRect(x, y, 6, 6)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function Buildings() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const mat = useRef<THREE.MeshStandardMaterial>(null)
  const lots = useMemo(() => {
    const out: { x: number; y: number; w: number; d: number; h: number; tint: number }[] = []
    const avoid: XY[] = ASSETS.map((a) => a.pos)
    let i = 0
    for (let c = 0; c < GRID_X.length - 1; c++) for (let r = 0; r < GRID_Y.length - 1; r++) {
      const x0 = GRID_X[c] + 26, x1 = GRID_X[c + 1] - 26, y0 = GRID_Y[r] + 26, y1 = GRID_Y[r + 1] - 26
      const nx = 4, ny = 3
      for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) {
        i++
        const cw = (x1 - x0) / nx, ch = (y1 - y0) / ny
        const p: XY = [x0 + cw * (a + 0.5), y0 + ch * (b + 0.5)]
        if (hashRandom(i, 1) < 0.18) continue
        if (FLOOD_CELLS.some((f) => pointInPolygon(p, f.poly))) continue
        if (REACHES.some((rc) => distToPolyline(p, rc.pts) < 55)) continue
        if (avoid.some((q) => dist(p, q) < 60)) continue
        const core = Math.max(0, 1 - Math.hypot(p[0] - 250, p[1] - 150) / 1100)
        const h = 8 + hashRandom(i, 2) * 18 + Math.pow(hashRandom(i, 3), 3) * 110 * core * core
        out.push({ x: p[0], y: p[1], w: cw * (0.55 + hashRandom(i, 4) * 0.35), d: ch * (0.55 + hashRandom(i, 5) * 0.35), h, tint: hashRandom(i, 6) })
      }
    }
    return out
  }, [])
  const tex = useMemo(windowTexture, [])
  useMemo(() => {
    requestAnimationFrame(() => {
      const m = ref.current
      if (!m) return
      const o = new THREE.Object3D()
      const col = new THREE.Color()
      lots.forEach((l, k) => {
        o.position.set(l.x, l.h / 2, -l.y)
        o.scale.set(l.w, l.h, l.d)
        o.updateMatrix()
        m.setMatrixAt(k, o.matrix)
        col.setHSL(0.6, 0.14, 0.28 + l.tint * 0.16)
        m.setColorAt(k, col)
      })
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    })
  }, [lots])
  useFrame(() => {
    const h = localHour(world().t)
    const night = h < 6.3 || h > 18.3 ? 1 : h < 7 ? (7 - h) / 0.7 : h > 17.6 ? (h - 17.6) / 0.7 : 0
    if (mat.current) mat.current.emissiveIntensity = 0.08 + 0.9 * night
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, lots.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial ref={mat} emissiveMap={tex} emissive="#ffd9a0" emissiveIntensity={0.2} roughness={0.7} metalness={0.2} />
    </instancedMesh>
  )
}

// ---------------------------------------------------------------- streetlights (outage visible at night)
function Streetlights() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const nodes = useMemo(() => {
    const out: { p: XY; tx: string }[] = []
    for (let c = 0; c < GRID_X.length; c++) for (let r = 0; r < GRID_Y.length; r++) {
      const p = nodePos(nodeId(c, r))
      for (const off of [[14, 14], [-14, -14]] as XY[]) {
        const q: XY = [p[0] + off[0], p[1] + off[1]]
        let best = TRANSFORMERS[0], bd = Infinity
        for (const t of TRANSFORMERS) { const d = dist(q, t.pos); if (d < bd) { bd = d; best = t } }
        out.push({ p: q, tx: best.id })
      }
    }
    return out
  }, [])
  const col = useMemo(() => new THREE.Color(), [])
  const last = useRef(-1)
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m || clock.elapsedTime - last.current < 0.3) return
    if (last.current < 0) {
      const o = new THREE.Object3D()
      nodes.forEach((n, k) => { o.position.set(n.p[0], 9, -n.p[1]); o.updateMatrix(); m.setMatrixAt(k, o.matrix) })
      m.instanceMatrix.needsUpdate = true
    }
    last.current = clock.elapsedTime
    const w = world()
    nodes.forEach((n, k) => { col.set(w.tx[n.tx].lightsOn ? '#ffd27a' : '#1f2937'); m.setColorAt(k, col) })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  })
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, nodes.length]}>
      <sphereGeometry args={[3.2, 8, 8]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  )
}

// ---------------------------------------------------------------- drainage & floods
function Drainage() {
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
        const W = r.id === 'D2' ? 16 : 24
        return (
          <group key={`${r.id}-${i}`} position={V3(mid)} rotation-y={ang} onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: r.id }) }}>
            <mesh position={[0, -3, 0]}><boxGeometry args={[L + W * 0.6, 6.4, W + 8]} /><meshStandardMaterial color="#132027" roughness={1} /></mesh>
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
    if (resWater.current) { resWater.current.scale.y = Math.max(0.02, f); resWater.current.position.y = 36 + (24 * Math.max(0.02, f)) / 2 }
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
    <group position={V3(pos)} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id }) }}>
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
        {[[-16, -16], [16, -16], [-16, 16], [16, 16]].map(([x, z], i) => <mesh key={i} position={[x, 18, z]}><cylinderGeometry args={[1.8, 1.8, 36]} /><meshStandardMaterial color="#334155" /></mesh>)}
        <mesh position={[0, 48, 0]}><cylinderGeometry args={[30, 30, 24, 32, 1, true]} /><meshStandardMaterial color="#94a3b8" transparent opacity={0.25} side={THREE.DoubleSide} /></mesh>
        <mesh position={[0, 60.5, 0]}><cylinderGeometry args={[31, 31, 1, 32]} /><meshStandardMaterial color="#475569" /></mesh>
        <mesh ref={resWater} position={[0, 48, 0]}><cylinderGeometry args={[29, 29, 24, 32]} /><meshStandardMaterial color="#0ea5e9" emissive="#0369a1" emissiveIntensity={0.5} transparent opacity={0.85} /></mesh>
      </group>
      {pump([-1050, 840], imp1, 'PS-01')}
      {pump([-130, -170], imp2, 'PS-02')}
    </group>
  )
}

// ---------------------------------------------------------------- electrical
const FEEDER_LINES = FEEDERS.flatMap((f) => f.lines.filter((l) => l.length > 1 && dist(l[0], l[1]) > 0).map((l) => ({ f, l })))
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
      <group position={V3([650, 480])} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: 'SS-01' }) }}>
        <mesh position={[0, 0.5, 0]}><boxGeometry args={[90, 1, 70]} /><meshStandardMaterial color="#1f2937" /></mesh>
        {[[-25, -15], [0, -15], [25, -15]].map(([x, z], i) => <mesh key={i} position={[x, 9, z]}><boxGeometry args={[16, 18, 14]} /><meshStandardMaterial color="#4b5563" metalness={0.5} roughness={0.4} emissive="#f5b942" emissiveIntensity={0.08} /></mesh>)}
        <mesh position={[0, 7, 18]}><boxGeometry args={[70, 14, 16]} /><meshStandardMaterial color="#374151" /></mesh>
      </group>
      {TRANSFORMERS.map((t) => (
        <group key={t.id} position={V3(t.pos)} onClick={(e) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: t.id }) }}>
          <mesh position={[0, 0.5, 0]}><boxGeometry args={[22, 1, 18]} /><meshStandardMaterial color="#1f2937" /></mesh>
          <mesh ref={(m) => { if (m) tx.current[t.id] = m }} position={[0, 7, 0]}><boxGeometry args={[12, 12, 9]} /><meshStandardMaterial color="#64748b" metalness={0.4} roughness={0.5} /></mesh>
          <mesh ref={(m) => { if (m) rings.current[t.id] = m }} position={[0, 1.5, 0]} rotation-x={-Math.PI / 2} visible={false}><ringGeometry args={[16, 19, 32]} /><meshBasicMaterial color="#ef4444" transparent opacity={0.8} /></mesh>
        </group>
      ))}
      {FEEDER_LINES.map(({ f, l }, k) => (
        <Line key={`${f.id}-${k}`} ref={(x: any) => { if (x) { x.userData = { feeder: f.id, color: f.color }; lines.current[k] = x } }} points={l.map((p) => V3(p, 14))} color={f.color} lineWidth={1.6} dashed dashSize={10} gapSize={6} />
      ))}
    </group>
  )
}

// ---------------------------------------------------------------- vehicles & rain
function Vehicles() {
  const ref = useRef<THREE.InstancedMesh>(null)
  const o = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const MAX = 340
  useFrame((_, dt) => {
    const st = useSim.getState()
    updateVehicles(viewWorld(), Math.min(0.1, dt), st.running)
    const m = ref.current
    if (!m) return
    const night = (() => { const h = localHour(viewWorld().t); return h < 6.3 || h > 18.3 })()
    vehicles.forEach((v, i) => {
      if (i >= MAX) return
      o.position.set(v.x, 2.2, -v.y)
      o.rotation.set(0, v.heading, 0)
      const big = v.kind < 2
      o.scale.set(big ? 13 : 8, big ? 5 : 3.2, big ? 4.6 : 4)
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
      {ASSETS.filter((a) => a.type !== 'Stormwater channel').map((a) => {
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
const pinHeight = (id: string) => (id === 'R-01' ? 78 : id.startsWith('WZ') ? 30 : id.startsWith('BLD') ? 52 : id.startsWith('CP') ? 22 : 38)

export default function Twin3D() {
  return (
    <div className="twin3d">
      <Canvas camera={{ position: [1350, 1150, 1500], fov: 38, near: 5, far: 14000 }} dpr={[1, 2]} gl={{ antialias: true }}
        onCreated={({ scene }) => { scene.background = new THREE.Color('#050b16'); scene.fog = new THREE.Fog('#050b16', 2600, 7500) }}
        onPointerMissed={() => {}}>
        <Lighting />
        <Ground />
        <Roads />
        <Barriers />
        <Buildings />
        <Streetlights />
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
        <IncidentBeacons />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} maxPolarAngle={1.38} minDistance={150} maxDistance={5200} target={[0, 0, 0]} />
      </Canvas>
      <div className="pin-label pin-float" ref={(el) => { label.el = el }} style={{ display: 'none' }} />
      <div className="twin-note">
        <b>3D twin · schematic</b>
        <span>Procedural building massing, not surveyed geometry. Water levels exaggerated ×{WATER_EXAG} vertically. Drag to orbit, right-drag to pan, scroll to zoom.</span>
      </div>
    </div>
  )
}
