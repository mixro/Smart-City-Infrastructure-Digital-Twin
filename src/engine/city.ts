/**
 * Demonstration city model: a schematic district positioned near central Dar es Salaam.
 *
 * EVERYTHING HERE IS SAMPLE DATA. Layouts, ratings, capacities and names are invented for
 * demonstration. They do not represent TANESCO, DAWASA, TANROADS or any real asset, and the
 * geometry does not follow real streets, cables, pipes or drains.
 */
import { hashRandom } from './rng'
import { type XY, dist, pointInPolygon, polygonArea, rect } from './geo'

export type Dept = 'transport' | 'electrical' | 'water' | 'drainage' | 'environment' | 'waste' | 'buildings'
export type DataMode = 'verified' | 'calculated' | 'simulated' | 'live' | 'unknown'
export type LocationAccuracy = 'surveyed' | 'approximate' | 'schematic'

export const DEPT_LABEL: Record<Dept, string> = {
  transport: 'Transportation',
  electrical: 'Electrical',
  water: 'Water supply',
  drainage: 'Drainage & flood',
  environment: 'Environment',
  waste: 'Waste',
  buildings: 'Buildings & facilities',
}

export interface Attr { label: string; value: number | string; unit?: string }

export interface AssetDef {
  id: string
  name: string
  type: string
  dept: Dept
  pos: XY
  attrs: Attr[]
  related: string[]
  floodCell?: string
  description: string
}

// ---------------- Roads ----------------
export const GRID_X = [-1200, -800, -400, 0, 400, 800, 1200]
export const GRID_Y = [-900, -600, -300, 0, 300, 600, 900]
export type RoadClass = 'arterial' | 'collector' | 'local'

export interface RoadSeg {
  id: string
  name: string
  a: string
  b: string
  pts: XY[]
  cls: RoadClass
  lanes: number
  capacity: number // veh/h, both directions
  freeSpeed: number // km/h
  length: number // m
  floodCell?: string
}

export const nodeId = (c: number, r: number) => `N${c}_${r}`
export const nodePos = (id: string): XY => {
  const [c, r] = id.slice(1).split('_').map(Number)
  return [GRID_X[c], GRID_Y[r]]
}

function roadClass(horizontal: boolean, line: number): RoadClass {
  if (line === 3) return 'arterial'
  if (horizontal ? line === 1 || line === 5 : line === 1 || line === 5) return 'collector'
  return 'local'
}
const CLASS_PARAMS: Record<RoadClass, { capacity: number; speed: number; lanes: number }> = {
  arterial: { capacity: 3200, speed: 50, lanes: 4 },
  collector: { capacity: 1800, speed: 40, lanes: 2 },
  local: { capacity: 900, speed: 30, lanes: 2 },
}
const ROAD_NAME: Record<RoadClass, string> = { arterial: 'Arterial', collector: 'Collector', local: 'Local street' }

function buildRoads(): RoadSeg[] {
  const segs: RoadSeg[] = []
  for (let r = 0; r < GRID_Y.length; r++)
    for (let c = 0; c < GRID_X.length - 1; c++) {
      const cls = roadClass(true, r)
      const p = CLASS_PARAMS[cls]
      segs.push({
        id: `H${c}_${r}`, name: `${ROAD_NAME[cls]} E–W ${String.fromCharCode(65 + r)} · block ${c + 1}`,
        a: nodeId(c, r), b: nodeId(c + 1, r), pts: [nodePos(nodeId(c, r)), nodePos(nodeId(c + 1, r))],
        cls, lanes: p.lanes, capacity: p.capacity, freeSpeed: p.speed, length: GRID_X[c + 1] - GRID_X[c],
      })
    }
  for (let c = 0; c < GRID_X.length; c++)
    for (let r = 0; r < GRID_Y.length - 1; r++) {
      const cls = roadClass(false, c)
      const p = CLASS_PARAMS[cls]
      segs.push({
        id: `V${c}_${r}`, name: `${ROAD_NAME[cls]} N–S ${c + 1} · block ${String.fromCharCode(65 + r)}`,
        a: nodeId(c, r), b: nodeId(c, r + 1), pts: [nodePos(nodeId(c, r)), nodePos(nodeId(c, r + 1))],
        cls, lanes: p.lanes, capacity: p.capacity, freeSpeed: p.speed, length: GRID_Y[r + 1] - GRID_Y[r],
      })
    }
  return segs
}

// ---------------- Drainage ----------------
export interface Reach {
  id: string
  name: string
  pts: XY[]
  catchment: string
  downstream: string | null
  capacity: number // m³/s design capacity (sample)
  fullDepth: number // m
  floodCell: string | null
}
export interface Catchment { id: string; name: string; poly: XY[]; areaHa: number; runoffC: number }
export interface FloodCell { id: string; name: string; poly: XY[]; storageArea: number; center: XY }

function blob(center: XY, r: number, seed: number, n = 28): XY[] {
  const pts: XY[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const k = 0.78 + 0.32 * hashRandom(i, seed) + 0.12 * Math.sin(a * 3 + seed)
    pts.push([center[0] + Math.cos(a) * r * k * 1.25, center[1] + Math.sin(a) * r * k * 0.85])
  }
  return pts
}

const mkCatch = (id: string, name: string, poly: XY[], C: number): Catchment => ({
  id, name, poly, areaHa: polygonArea(poly) / 10000, runoffC: C,
})

export const CATCHMENTS: Catchment[] = [
  mkCatch('C1', 'Upper catchment (NW)', rect(-1150, 350, -150, 1050), 0.7),
  mkCatch('C2', 'Central catchment', rect(-750, -350, 150, 350), 0.85),
  mkCatch('C3', 'Eastern tributary catchment', rect(150, -350, 1200, 350), 0.75),
  mkCatch('C4', 'Lower catchment (S)', rect(-550, -1050, 650, -350), 0.65),
]

export const FLOOD_CELLS: FloodCell[] = [
  { id: 'FC-1', name: 'Low-lying area FC-1 (north)', center: [-470, 520], poly: blob([-470, 520], 150, 3), storageArea: 8000 },
  { id: 'FC-2', name: 'Low-lying area FC-2 (central)', center: [-200, -20], poly: blob([-200, -20], 200, 7), storageArea: 9000 },
  { id: 'FC-3', name: 'Low-lying area FC-3 (south)', center: [80, -640], poly: blob([80, -640], 170, 11), storageArea: 9000 },
]

export const REACHES: Reach[] = [
  { id: 'D1-N', name: 'Main channel D1 · upper reach', pts: [[-650, 1050], [-600, 820], [-470, 520], [-420, 420]], catchment: 'C1', downstream: 'D1-M', capacity: 6.5, fullDepth: 2.2, floodCell: 'FC-1' },
  { id: 'D2', name: 'Tributary channel D2', pts: [[1150, -60], [800, -40], [500, -120], [150, -130], [-160, -60]], catchment: 'C3', downstream: 'D1-M', capacity: 11, fullDepth: 1.8, floodCell: null },
  { id: 'D1-M', name: 'Main channel D1 · middle reach', pts: [[-420, 420], [-300, 150], [-200, -20], [-60, -300]], catchment: 'C2', downstream: 'D1-S', capacity: 19, fullDepth: 2.8, floodCell: 'FC-2' },
  { id: 'D1-S', name: 'Main channel D1 · lower reach', pts: [[-60, -300], [60, -560], [80, -640], [180, -820], [260, -1080]], catchment: 'C4', downstream: null, capacity: 25, fullDepth: 3.2, floodCell: 'FC-3' },
]

// ---------------- Electrical ----------------
export interface Feeder { id: string; name: string; color: string; lines: XY[][]; transformers: string[] }
export interface TransformerDef { id: string; feeder: string; pos: XY; ratedKVA: number; profile: 'residential' | 'commercial'; baseLoadPU: number; lights: number }

export const SUBSTATION_POS: XY = [650, 480]

export const TRANSFORMERS: TransformerDef[] = [
  { id: 'TX-01', feeder: 'F1', pos: [-1030, 760], ratedKVA: 630, profile: 'residential', baseLoadPU: 0.32, lights: 40 },
  { id: 'TX-02', feeder: 'F1', pos: [-500, 640], ratedKVA: 500, profile: 'residential', baseLoadPU: 0.72, lights: 55 },
  { id: 'TX-03', feeder: 'F1', pos: [150, 640], ratedKVA: 1000, profile: 'commercial', baseLoadPU: 0.78, lights: 60 },
  { id: 'TX-04', feeder: 'F2', pos: [-185, -110], ratedKVA: 630, profile: 'commercial', baseLoadPU: 0.5, lights: 45 },
  { id: 'TX-05', feeder: 'F2', pos: [260, 30], ratedKVA: 1000, profile: 'commercial', baseLoadPU: 0.82, lights: 70 },
  { id: 'TX-06', feeder: 'F2', pos: [-760, -320], ratedKVA: 500, profile: 'residential', baseLoadPU: 0.8, lights: 50 },
  { id: 'TX-07', feeder: 'F3', pos: [1010, 100], ratedKVA: 630, profile: 'residential', baseLoadPU: 0.74, lights: 50 },
  { id: 'TX-08', feeder: 'F3', pos: [650, -510], ratedKVA: 500, profile: 'residential', baseLoadPU: 0.86, lights: 45 },
  { id: 'TX-09', feeder: 'F3', pos: [300, -760], ratedKVA: 630, profile: 'residential', baseLoadPU: 0.7, lights: 40 },
]

export const FEEDERS: Feeder[] = [
  { id: 'F1', name: 'Feeder F1 (north-west)', color: '#f5b942', transformers: ['TX-01', 'TX-02', 'TX-03'],
    lines: [[SUBSTATION_POS, [650, 640], [-1030, 640], [-1030, 760]], [[-500, 640], [-500, 640]], [[150, 640], [150, 640]]] },
  { id: 'F2', name: 'Feeder F2 (central)', color: '#f59e42', transformers: ['TX-04', 'TX-05', 'TX-06'],
    lines: [[SUBSTATION_POS, [620, 480], [620, 30], [-185, 30], [-185, -110]], [[-185, 30], [-760, 30], [-760, -320]]] },
  { id: 'F3', name: 'Feeder F3 (south-east)', color: '#e8c35a', transformers: ['TX-07', 'TX-08', 'TX-09'],
    lines: [[SUBSTATION_POS, [1010, 480], [1010, -510], [300, -510], [300, -760]]] },
]

// ---------------- Water ----------------
export interface WaterZone { id: string; name: string; poly: XY[]; center: XY; baseDemandLs: number; elevation: number }
export const WATER_ZONES: WaterZone[] = [
  { id: 'WZ-A', name: 'Service zone A (west)', poly: rect(-1250, -250, -500, 950), center: [-900, 150], baseDemandLs: 42, elevation: 8 },
  { id: 'WZ-B', name: 'Service zone B (south)', poly: rect(-1250, -1100, 1250, -250), center: [350, -850], baseDemandLs: 36, elevation: 6 },
  { id: 'WZ-C', name: 'Service zone C (east)', poly: rect(-500, -250, 1250, 950), center: [450, 250], baseDemandLs: 46, elevation: 7 },
]
export const RESERVOIR = { id: 'R-01', capacityM3: 4200, depthM: 6, baseElevation: 38, pos: [-780, 780] as XY }

export interface Main { id: string; name: string; pts: XY[]; zone?: string; diameterMm: number }
export const WATER_MAINS: Main[] = [
  { id: 'WM-01', name: 'Rising main BSP-01 → R-01', pts: [[-1150, 870], [-1050, 840], [-780, 780]], diameterMm: 450 },
  { id: 'WM-02', name: 'Trunk main R-01 → zone C', pts: [[-780, 780], [-780, 560], [820, 560], [820, -180]], zone: 'WZ-C', diameterMm: 400 },
  { id: 'WM-03', name: 'Trunk main R-01 → zone A', pts: [[-780, 560], [-780, 180], [-1050, 180]], zone: 'WZ-A', diameterMm: 300 },
  { id: 'WM-04', name: 'Suction main → PS-02', pts: [[-780, 180], [-130, 180], [-130, -170]], diameterMm: 300 },
  { id: 'WM-05', name: 'Delivery main PS-02 → zone B', pts: [[-130, -170], [-130, -440], [420, -440], [420, -820]], zone: 'WZ-B', diameterMm: 300 },
]

// ---------------- Assets register ----------------
const A = (label: string, value: number | string, unit?: string): Attr => ({ label, value, unit })

export const ROADS: RoadSeg[] = buildRoads()

function floodCellAt(p: XY): string | undefined {
  return FLOOD_CELLS.find((f) => pointInPolygon(p, f.poly))?.id
}

// tag road segments that pass through flood cells (sample several points along each)
for (const s of ROADS) {
  for (let f = 0.15; f <= 0.85; f += 0.1) {
    const p: XY = [s.pts[0][0] + (s.pts[1][0] - s.pts[0][0]) * f, s.pts[0][1] + (s.pts[1][1] - s.pts[0][1]) * f]
    const fc = floodCellAt(p)
    if (fc) { s.floodCell = fc; break }
  }
}

export const TRAFFIC_COUNTERS: { id: string; seg: string }[] = [
  { id: 'TC-01', seg: 'H2_3' },
  { id: 'TC-02', seg: 'V3_3' },
  { id: 'TC-03', seg: 'H4_3' },
  { id: 'TC-04', seg: 'H1_5' },
]

export const ENV_STATIONS: { id: string; pos: XY; nearSeg: string }[] = [
  { id: 'ENV-01', pos: [-600, 40], nearSeg: 'H1_3' },
  { id: 'ENV-02', pos: [420, 360], nearSeg: 'V4_3' },
  { id: 'ENV-03', pos: [720, -760], nearSeg: 'H4_1' },
]
export const RAIN_GAUGES: { id: string; pos: XY }[] = [
  { id: 'RG-01', pos: [-700, 960] },
  { id: 'RG-02', pos: [560, -940] },
]

// ---------------- Waste ----------------
export interface CollectionPoint { id: string; node: string; pos: XY; capacityT: number; rateFactor: number; label: string }
const cpAt = (id: string, c: number, r: number, f: number, label: string): CollectionPoint => ({ id, node: nodeId(c, r), pos: [GRID_X[c] + 22, GRID_Y[r] - 22], capacityT: 1.1, rateFactor: f, label })
export const COLLECTION_POINTS: CollectionPoint[] = [
  cpAt('CP-01', 1, 5, 0.9, 'Residential block NW'),
  cpAt('CP-02', 2, 4, 1.1, 'Mixed-use block'),
  cpAt('CP-03', 4, 4, 1.0, 'Commercial strip'),
  cpAt('CP-04', 5, 2, 0.8, 'Residential block E'),
  cpAt('CP-05', 4, 1, 0.9, 'Residential block S'),
  cpAt('CP-06', 2, 1, 1.0, 'Residential block SW'),
  cpAt('CP-07', 1, 2, 0.85, 'Residential block W'),
  cpAt('CP-08', 3, 3, 2.0, 'Central market'),
]
export const TRANSFER_STATION = { id: 'TS-01', node: nodeId(6, 1), pos: [GRID_X[6] + 40, GRID_Y[1] - 30] as XY }
export const WASTE_VEHICLES = [
  { id: 'WV-01', route: ['CP-01', 'CP-02', 'CP-08', 'CP-07', 'CP-06'], capacityT: 6 },
  { id: 'WV-02', route: ['CP-03', 'CP-08', 'CP-04', 'CP-05'], capacityT: 6 },
]

// ---------------- Buildings & public facilities ----------------
export interface FacilityDef { id: string; name: string; kind: string; pos: XY; floors: number; areaM2: number; tx: string; zone: string; peakKW: number; waterLs: number; backup: boolean; profile: 'hospital' | 'office' | 'school' | 'market' | 'terminal' }
export const FACILITIES: FacilityDef[] = [
  { id: 'BLD-HOSP', name: 'District hospital (sample)', kind: 'Hospital', pos: [-300, -200], floors: 4, areaM2: 9800, tx: 'TX-04', zone: 'WZ-B', peakKW: 210, waterLs: 3.2, backup: true, profile: 'hospital' },
  { id: 'BLD-SCH', name: 'Primary school (sample)', kind: 'School', pos: [-930, -420], floors: 2, areaM2: 3600, tx: 'TX-06', zone: 'WZ-B', peakKW: 45, waterLs: 0.9, backup: false, profile: 'school' },
  { id: 'BLD-MKT', name: 'Central market hall (sample)', kind: 'Market', pos: [130, 90], floors: 1, areaM2: 6400, tx: 'TX-05', zone: 'WZ-C', peakKW: 120, waterLs: 1.6, backup: false, profile: 'market' },
  { id: 'BLD-GOV', name: 'Municipal office (sample)', kind: 'Government office', pos: [330, 720], floors: 6, areaM2: 8200, tx: 'TX-03', zone: 'WZ-C', peakKW: 160, waterLs: 1.1, backup: true, profile: 'office' },
  { id: 'BLD-TERM', name: 'Bus terminal (sample)', kind: 'Transport terminal', pos: [1080, 220], floors: 1, areaM2: 5200, tx: 'TX-07', zone: 'WZ-C', peakKW: 70, waterLs: 0.8, backup: false, profile: 'terminal' },
]

function segMid(id: string): XY {
  const s = ROADS.find((r) => r.id === id)!
  return [(s.pts[0][0] + s.pts[1][0]) / 2 + 18, (s.pts[0][1] + s.pts[1][1]) / 2 + 18]
}

export const ASSETS: AssetDef[] = [
  { id: 'SS-01', name: 'Distribution substation SS-01', type: 'Substation 33/11 kV', dept: 'electrical', pos: SUBSTATION_POS,
    attrs: [A('Transformation', '33/11', 'kV'), A('Firm capacity (sample)', 15, 'MVA'), A('Outgoing feeders', 3)],
    related: ['F1', 'F2', 'F3'], description: 'Sample primary substation feeding three 11 kV feeders.' },
  ...TRANSFORMERS.map<AssetDef>((t) => ({
    id: t.id, name: `Distribution transformer ${t.id}`, type: 'Transformer 11/0.4 kV', dept: 'electrical', pos: t.pos,
    attrs: [A('Rated power (sample)', t.ratedKVA, 'kVA'), A('Voltage ratio', '11/0.415', 'kV'), A('Supplied by', t.feeder), A('Load type', t.profile), A('Streetlights served', t.lights)],
    related: ['SS-01', ...(t.id === 'TX-01' ? ['PS-01'] : t.id === 'TX-04' ? ['PS-02'] : [])],
    floodCell: floodCellAt(t.pos),
    description: `Sample ${t.profile} distribution transformer on ${t.feeder}.`,
  })),
  { id: 'BSP-01', name: 'Bulk supply point BSP-01', type: 'Bulk water supply', dept: 'water', pos: [-1150, 870],
    attrs: [A('Max supply (sample)', 400, 'L/s')], related: ['PS-01'], description: 'Sample bulk supply connection into the demonstration zone.' },
  { id: 'PS-01', name: 'Pumping station PS-01', type: 'Pumping station', dept: 'water', pos: [-1050, 840],
    attrs: [A('Duty pumps', 2), A('Duty point per pump (sample)', 150, 'L/s'), A('Duty head', 46, 'm'), A('Efficiency (assumed)', 72, '%'), A('Power from', 'TX-01')],
    related: ['BSP-01', 'R-01', 'TX-01'], description: 'Sample pumping station lifting water to reservoir R-01. Level-controlled duty/assist pumps.' },
  { id: 'R-01', name: 'Elevated reservoir R-01', type: 'Reservoir', dept: 'water', pos: RESERVOIR.pos,
    attrs: [A('Capacity (sample)', RESERVOIR.capacityM3, 'm³'), A('Operating depth', RESERVOIR.depthM, 'm'), A('Base elevation', RESERVOIR.baseElevation, 'm'), A('Serves', 'WZ-A, WZ-C, PS-02')],
    related: ['PS-01', 'PS-02', 'WZ-A', 'WZ-C'], description: 'Sample elevated storage serving zones A and C by gravity, and zone B via booster PS-02.' },
  { id: 'PS-02', name: 'Booster station PS-02', type: 'Booster pumping station', dept: 'water', pos: [-130, -170],
    attrs: [A('Duty head', 28, 'm'), A('Efficiency (assumed)', 68, '%'), A('Power from', 'TX-04')],
    related: ['R-01', 'WZ-B', 'TX-04'], floodCell: floodCellAt([-130, -170]),
    description: 'Sample booster station supplying zone B. Its transformer sits in a low-lying area.' },
  ...WATER_ZONES.map<AssetDef>((z) => ({
    id: z.id, name: z.name, type: 'Water service zone', dept: 'water', pos: z.center,
    attrs: [A('Average demand (sample)', z.baseDemandLs, 'L/s'), A('Ground elevation', z.elevation, 'm'), A('Estimated leakage (assumed)', 18, '%')],
    related: z.id === 'WZ-B' ? ['PS-02'] : ['R-01'], description: 'Zone-based demand model (no pipe-level hydraulics).',
  })),
  ...REACHES.map<AssetDef>((r) => {
    const mid = r.pts[Math.floor(r.pts.length / 2)]
    return {
      id: r.id, name: r.name, type: 'Stormwater channel', dept: 'drainage', pos: mid,
      attrs: [A('Design capacity (sample)', r.capacity, 'm³/s'), A('Full depth', r.fullDepth, 'm'), A('Catchment', r.catchment), A('Length', Math.round(r.pts.reduce((L, p, i) => (i ? L + dist(r.pts[i - 1], p) : 0), 0)), 'm')],
      related: [r.catchment, ...(r.downstream ? [r.downstream] : []), ...(r.floodCell ? [r.floodCell] : [])],
      description: 'Open channel. Capacity and depth are sample values for illustration.',
    }
  }),
  ...RAIN_GAUGES.map<AssetDef>((g) => ({
    id: g.id, name: `Rain gauge ${g.id}`, type: 'Rain gauge', dept: 'drainage', pos: g.pos,
    attrs: [A('Resolution', 0.2, 'mm'), A('Reporting interval', 60, 's')], related: [],
    description: g.id === 'RG-02' ? 'Simulated gauge with intermittent communications, used to demonstrate stale-data handling.' : 'Simulated tipping-bucket rain gauge.',
  })),
  ...TRAFFIC_COUNTERS.map<AssetDef>((c) => ({
    id: c.id, name: `Traffic counter ${c.id}`, type: 'Traffic counter', dept: 'transport', pos: segMid(c.seg),
    attrs: [A('Road segment', c.seg), A('Detection', 'Loop (simulated)')], related: [c.seg], floodCell: ROADS.find((r) => r.id === c.seg)?.floodCell,
    description: 'Simulated traffic counter on the road segment.',
  })),
  ...ENV_STATIONS.map<AssetDef>((e) => ({
    id: e.id, name: `Environmental station ${e.id}`, type: 'Air quality & weather station', dept: 'environment', pos: e.pos,
    attrs: [A('Parameters', 'PM2.5, temperature, RH, noise, wind'), A('Nearest road', e.nearSeg)], related: [e.nearSeg],
    description: 'Simulated low-cost environmental station.',
  })),
  ...COLLECTION_POINTS.map<AssetDef>((c) => ({
    id: c.id, name: `Collection point ${c.id}`, type: 'Waste collection point', dept: 'waste', pos: c.pos,
    attrs: [A('Serves', c.label), A('Bin capacity (sample)', c.capacityT, 't'), A('Generation factor (assumed)', c.rateFactor)],
    related: WASTE_VEHICLES.filter((v) => v.route.includes(c.id)).map((v) => v.id), description: 'Simulated communal bin; fill grows with a diurnal generation profile.',
  })),
  { id: TRANSFER_STATION.id, name: 'Transfer station TS-01', type: 'Waste transfer station', dept: 'waste', pos: TRANSFER_STATION.pos,
    attrs: [A('Role', 'Depot and unloading')], related: WASTE_VEHICLES.map((v) => v.id), description: 'Sample transfer station and vehicle depot.' },
  ...WASTE_VEHICLES.map<AssetDef>((v) => ({
    id: v.id, name: `Collection vehicle ${v.id}`, type: 'Waste collection vehicle', dept: 'waste', pos: TRANSFER_STATION.pos,
    attrs: [A('Payload (sample)', v.capacityT, 't'), A('Route', v.route.join(' → ')), A('Shift', '06:00–18:00')],
    related: [...v.route, 'TS-01'], description: 'Simulated vehicle. Position comes from the model, not GPS tracking.',
  })),
  ...FACILITIES.map<AssetDef>((f) => ({
    id: f.id, name: f.name, type: f.kind, dept: 'buildings', pos: f.pos,
    attrs: [A('Floors (sample)', f.floors), A('Floor area (sample)', f.areaM2, 'm²'), A('Supplied by transformer', f.tx), A('Water service zone', f.zone), A('Backup generator', f.backup ? 'Yes (documented in sample)' : 'None recorded')],
    related: [f.tx, f.zone], floodCell: floodCellAt(f.pos), description: 'Sample public facility. Occupancy and ownership are not inferred.',
  })),
]

export const ASSET_BY_ID = new Map(ASSETS.map((a) => [a.id, a]))
export const ROAD_BY_ID = new Map(ROADS.map((r) => [r.id, r]))

/** Reference corridor used for route-impact analysis (west edge → east edge on the arterial row). */
export const CORRIDOR = { from: nodeId(0, 3), to: nodeId(6, 3), name: 'West → East cross-town trip' }

/** Named route end points for the route comparison tool. */
export const ROUTE_POINTS: { id: string; name: string }[] = [
  { id: nodeId(0, 3), name: 'West gate' },
  { id: nodeId(6, 3), name: 'East gate' },
  { id: nodeId(3, 6), name: 'North gate' },
  { id: nodeId(3, 0), name: 'South gate' },
  { id: nodeId(0, 6), name: 'North-west corner' },
  { id: nodeId(6, 0), name: 'South-east corner' },
  { id: nodeId(5, 5), name: 'Substation district' },
  { id: nodeId(1, 1), name: 'South-west estate' },
]
