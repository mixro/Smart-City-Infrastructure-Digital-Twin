import { create } from 'zustand'
import { advance, createWorld, pushEvent, type World, type RainScenario } from '../engine/model'
import { History } from '../engine/history'
import { historyKeys, valueOf } from '../engine/telemetry'
import { resetTracker, track } from '../lib/scenarioTracker'
import { resetVehicles } from '../lib/vehicles'
import { autoIncidents } from '../lib/autoIncidents'
import { useOps } from './ops'
import type { ExperimentConfig } from '../engine/experiment'
import { SNAPSHOT_EVERY_S, clearSnapshots, recordSnapshot, snapshotAt, snapshotRange, truncateSnapshots } from '../lib/snapshots'

export type View = 'map' | '3d'
export const PAGES = ['learn', 'simulate', 'overview', 'electrical', 'water', 'drainage', 'transport', 'environment', 'waste', 'buildings', 'simlab', 'alarms', 'incidents', 'reports', 'sources'] as const
export type Page = (typeof PAGES)[number]
/** Pages that use the whole workspace instead of sitting beside the map. */
export const FULL_PAGES: readonly Page[] = ['learn', 'simulate']
export const isFullPage = (p: Page) => FULL_PAGES.includes(p)
export type LayerId = 'context' | 'waste' | 'incidents' | 'basemap' | 'zones' | 'catchments' | 'flood' | 'roads' | 'vehicles' | 'drainage' | 'water' | 'power' | 'assets' | 'corridor' | 'signals' | 'lights'

export const SPEEDS = [1, 10, 60, 300] as const

/** Demo start: today 07:00 East Africa Time, with history warmed up from 04:00. */
function demoStart(): number {
  const now = new Date(Date.now() + 3 * 3600_000)
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 4, 0, 0) // 07:00 EAT
}
const WARMUP_S = 3 * 3600
const SAMPLE_EVERY_S = 60

function freshWorld(): { world: World; history: History } {
  const start = demoStart() - WARMUP_S * 1000
  const world = createWorld(start)
  const history = new History(historyKeys(), 720)
  advance(world, 600) // settle state before recording history
  clearSnapshots()
  world.events = []
  pushEvent(world, 'info', 'system', 'Simulation started: all values are simulated demonstration data')
  for (let s = 0; s < WARMUP_S; s += SAMPLE_EVERY_S) {
    advance(world, SAMPLE_EVERY_S)
    history.push(world.t, (k) => valueOf(world, k))
    if ((s + SAMPLE_EVERY_S) % SNAPSHOT_EVERY_S === 0) recordSnapshot(world)
  }
  return { world, history }
}

export type Selection = { kind: 'asset' | 'road' | 'flood' | 'incident' | 'wo'; id: string } | null

interface SimState {
  world: World
  history: History
  tick: number
  running: boolean
  speed: number
  view: View
  page: Page
  /** Item open inside a page, such as a lesson id. */
  sub: string | null
  selection: Selection
  layers: Record<LayerId, boolean>
  basemap: 'loading' | 'ok' | 'fallback'
  focusParam: string | null
  reportOpen: boolean
  /** Mobile only: the side menu is shown as a slide-in drawer. */
  navOpen: boolean
  setNavOpen: (o: boolean) => void
  /** Desktop only: the side menu is widened to show page names next to the icons. */
  navWide: boolean
  setNavWide: (w: boolean) => void
  pickRoads: boolean
  /** Playback: null = live; otherwise the sim time being viewed. */
  playbackT: number | null
  playbackPlaying: boolean
  startPlayback: (t: number) => void
  setPlaybackPlaying: (v: boolean) => void
  stepPlayback: (deltaS: number) => void
  exitPlayback: () => void
  resumeFromPlayback: () => void
  setPickRoads: (v: boolean) => void
  toggleRoadClosure: (id: string) => void
  clearRoadClosures: () => void
  setRoute: (from: string, to: string) => void
  setRunning: (r: boolean) => void
  setSpeed: (s: number) => void
  setView: (v: View) => void
  setPage: (p: Page, sub?: string | null) => void
  select: (s: Selection) => void
  toggleLayer: (l: LayerId) => void
  setBasemap: (b: SimState['basemap']) => void
  setFocusParam: (p: string | null) => void
  setReportOpen: (o: boolean) => void
  startRain: (p: Omit<RainScenario, 'active' | 'startedAt'>) => void
  stopRain: () => void
  setFeederTrip: (id: string, v: boolean) => void
  setPumpFault: (id: string, v: boolean) => void
  setTrafficDemand: (v: number) => void
  /** Applies an experiment's settings to the live city and opens the map with the live controls. */
  runLive: (c: ExperimentConfig, title: string) => void
  acknowledge: (alertId: string) => void
  reset: () => void
  bump: () => void
}

const initial = freshWorld()

const NAV_WIDE_KEY = 'sc-nav-wide'
function initialNavWide(): boolean {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(NAV_WIDE_KEY) === '1' } catch { return false }
}

export const useSim = create<SimState>((set, get) => ({
  world: initial.world,
  history: initial.history,
  tick: 0,
  running: true,
  speed: 60,
  view: 'map',
  page: 'learn',
  sub: null,
  selection: null,
  layers: { context: true, waste: true, incidents: true, basemap: true, zones: false, catchments: false, flood: true, roads: true, vehicles: true, drainage: true, water: true, power: true, assets: true, corridor: true, signals: true, lights: true },
  basemap: 'loading',
  focusParam: null,
  reportOpen: false,
  navOpen: false,
  setNavOpen: (navOpen) => set({ navOpen }),
  navWide: initialNavWide(),
  setNavWide: (navWide) => {
    try { window.localStorage.setItem(NAV_WIDE_KEY, navWide ? '1' : '0') } catch { /* storage blocked */ }
    set({ navWide })
  },
  pickRoads: false,
  playbackT: null,
  playbackPlaying: false,
  startPlayback: (t) => {
    const r = snapshotRange()
    if (!r) return
    set({ playbackT: Math.max(r[0], Math.min(t, get().world.t)), playbackPlaying: false, pickRoads: false })
  },
  setPlaybackPlaying: (playbackPlaying) => set({ playbackPlaying }),
  stepPlayback: (d) => {
    const t = get().playbackT
    if (t == null) return
    const r = snapshotRange()!
    const nt = Math.max(r[0], t + d * 1000)
    if (nt >= get().world.t) set({ playbackT: null, playbackPlaying: false })
    else set({ playbackT: nt })
  },
  exitPlayback: () => set({ playbackT: null, playbackPlaying: false }),
  resumeFromPlayback: () => {
    const t = get().playbackT
    if (t == null) return
    const snap = snapshotAt(t)
    if (!snap) return
    const w = structuredClone(snap)
    truncateSnapshots(w.t)
    get().history.truncateAfter(w.t)
    pushEvent(w, 'info', 'system', 'Live simulation resumed from a recorded state (later history discarded)')
    resetTracker()
    set({ world: w, playbackT: null, playbackPlaying: false, tick: get().tick + 1 })
  },
  setPickRoads: (pickRoads) => set({ pickRoads }),
  toggleRoadClosure: (id) => {
    const w = get().world
    const closed = !w.inputs.roadClosures[id]
    if (closed) w.inputs.roadClosures[id] = true
    else delete w.inputs.roadClosures[id]
    pushEvent(w, closed ? 'medium' : 'info', 'transport', closed ? `Road ${id} closed (scenario); traffic rerouting` : `Road ${id} reopened (scenario)`, id)
    set({ tick: get().tick + 1 })
  },
  clearRoadClosures: () => {
    const w = get().world
    if (Object.keys(w.inputs.roadClosures).length) pushEvent(w, 'info', 'transport', 'All scenario road closures cleared')
    w.inputs.roadClosures = {}
    set({ tick: get().tick + 1 })
  },
  setRoute: (from, to) => { get().world.inputs.route = { from, to }; set({ tick: get().tick + 1 }) },
  setRunning: (running) => set({ running }),
  setSpeed: (speed) => set({ speed }),
  // choosing the map or the 3D twin from a full-width page goes back to the city
  setView: (view) => set(isFullPage(get().page) ? { view, page: 'overview', sub: null } : { view }),
  setPage: (page, sub = null) => set({ page, sub, selection: null, navOpen: false }),
  select: (selection) => set({ selection, focusParam: null }),
  toggleLayer: (l) => set({ layers: { ...get().layers, [l]: !get().layers[l] } }),
  setBasemap: (basemap) => set({ basemap }),
  setFocusParam: (focusParam) => set({ focusParam }),
  setReportOpen: (reportOpen) => set({ reportOpen }),
  startRain: (p) => {
    const w = get().world
    w.inputs.rain = { ...p, active: true, startedAt: w.t }
    for (const f of Object.values(w.flood)) f.peak = 0
    pushEvent(w, 'medium', 'drainage', `Heavy rainfall scenario started: peak ${p.peakIntensity} mm/h, ${p.durationMin} min, ${p.profile}, blockage ${p.blockagePct}%`)
    set({ tick: get().tick + 1, running: true })
  },
  stopRain: () => {
    const w = get().world
    w.inputs.rain = { ...w.inputs.rain, active: false }
    pushEvent(w, 'info', 'drainage', 'Rainfall scenario stopped by user')
    set({ tick: get().tick + 1 })
  },
  setFeederTrip: (id, v) => { get().world.inputs.feederTrip[id] = v; set({ tick: get().tick + 1 }) },
  setPumpFault: (id, v) => {
    const w = get().world
    w.inputs.pumpFault[id] = v
    pushEvent(w, v ? 'high' : 'info', 'water', v ? `${id} simulated pump fault injected` : `${id} fault cleared (scenario)`, id)
    set({ tick: get().tick + 1 })
  },
  setTrafficDemand: (v) => { get().world.inputs.trafficDemand = v; set({ tick: get().tick + 1 }) },
  runLive: (c, title) => {
    const w = get().world, i = w.inputs
    i.feederTrip = Object.fromEntries(Object.keys(i.feederTrip).map((f) => [f, c.feeders.includes(f)]))
    i.pumpFault = Object.fromEntries(Object.keys(i.pumpFault).map((p) => [p, c.pumps.includes(p)]))
    i.trafficDemand = c.trafficDemand
    i.roadClosures = Object.fromEntries(c.closedRoads.map((id) => [id, true]))
    i.rain = { ...i.rain, active: false, peakIntensity: c.rain.peak, durationMin: c.rain.durationMin, profile: c.rain.profile, blockagePct: c.blockagePct }
    pushEvent(w, 'info', 'system', `Scenario applied to the live city: ${title}`)
    if (c.rain.on) get().startRain({ peakIntensity: c.rain.peak, durationMin: c.rain.durationMin, profile: c.rain.profile, blockagePct: c.blockagePct })
    get().setPage('simlab')
    set({ running: true, playbackT: null, playbackPlaying: false, speed: Math.max(60, get().speed), tick: get().tick + 1 })
  },
  acknowledge: (id) => { const a = get().world.alerts[id]; if (a) a.acknowledged = true; set({ tick: get().tick + 1 }) },
  reset: () => { resetTracker(); useOps.getState().clearAll(); resetVehicles(); const f = freshWorld(); set({ world: f.world, history: f.history, tick: get().tick + 1, selection: null, playbackT: null, playbackPlaying: false }) },
  bump: () => set({ tick: get().tick + 1 }),
}))

/** Drives the shared simulation clock. Runs outside React rendering; UI refreshes at ~5 Hz. */
let started = false
export function startLoop() {
  if (started) return
  started = true
  let last = performance.now()
  let sinceUi = 0
  let sampleAcc = 0
  let snapAcc = 0
  const frame = (now: number) => {
    const realDt = Math.min(0.25, (now - last) / 1000)
    last = now
    const s = useSim.getState()
    if (s.running) {
      const simDt = realDt * s.speed
      const w = s.world
      // advance in sample-sized chunks so history is sampled at exact minute boundaries
      let rem = simDt
      while (rem > 0) {
        const chunk = Math.min(rem, SAMPLE_EVERY_S - sampleAcc)
        advance(w, chunk, 10)
        track(w, chunk)
        sampleAcc += chunk
        rem -= chunk
        if (sampleAcc >= SAMPLE_EVERY_S - 1e-6) {
          sampleAcc = 0
          s.history.push(w.t, (k) => valueOf(w, k))
          snapAcc += SAMPLE_EVERY_S
          if (snapAcc >= SNAPSHOT_EVERY_S) { snapAcc = 0; recordSnapshot(w) }
        }
      }
    }
    if (s.running) autoIncidents(s.world)
    if (s.playbackT != null && s.playbackPlaying) s.stepPlayback(realDt * s.speed)
    sinceUi += realDt
    if (sinceUi > 0.2) { sinceUi = 0; s.bump() }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

/** The world being displayed: a recorded snapshot during playback, otherwise the live world. */
export function viewWorld(): World {
  const s = useSim.getState()
  return s.playbackT != null ? snapshotAt(s.playbackT) ?? s.world : s.world
}

/** Subscribe a component to the UI tick and return the displayed world. */
export function useWorld(): World {
  useSim((s) => s.tick)
  useSim((s) => s.playbackT)
  return viewWorld()
}

// expose the store for debugging and automated browser checks in development builds
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __sim: typeof useSim }).__sim = useSim
