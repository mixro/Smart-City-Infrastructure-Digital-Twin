import { useEffect, useRef } from 'react'
import { isSmallScreen } from '../lib/viewport'
import * as maplibregl from 'maplibre-gl'
import { type GeoJSONSource, type Map as MLMap, type StyleSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { ASSETS, ROAD_BY_ID, roadMid } from '../engine/city'
import { ORIGIN, toLngLat } from '../engine/geo'
import { activeAlerts } from '../engine/model'
import { SEVERITY_ORDER } from '../engine/alerts'
import { useSim, viewWorld, type LayerId } from '../store/sim'
import * as G from '../lib/geojson'
import { buildingsFC, contextFC, loadBuildings, loadContext } from '../lib/context'
import { updateVehicles } from '../lib/vehicles'
import { ASPECTS, SIGNAL_ICON_RATIO, signalIcon } from '../lib/signalIcons'
import { DEPT_COLOR, SEVERITY_COLOR } from '../lib/theme'
import { useOps } from '../store/ops'
import { useTheme, type Theme } from '../store/theme'

// bundlers relocate MapLibre's worker; point it at the Vite-bundled copy
maplibregl.setWorkerUrl(workerUrl)

const BASEMAPS: Record<Theme, string[]> = {
  dark: ['https://tiles.openfreemap.org/styles/dark', 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'],
  light: ['https://tiles.openfreemap.org/styles/positron', 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'],
}
const blank = (theme: Theme): StyleSpecification => ({ version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': theme === 'light' ? '#e8edf4' : '#0a1120' } }] })

/** Overlay colours that sit on the basemap itself and so differ between themes. Data colours stay the same. */
const MAP_INK = {
  dark: { casing: '#070d18', minorRoad: '#56657d', closed: '#ffffff', corridor: '#e2e8f0', corridorNow: '#f8fafc', node: '#f8fafc', nodeFill: '#0f172a', pond: '#0c4a6e', drainBed: '#0f3b3a', waterBed: '#0c3a57', towerFill: '#0f172a', hv: '#fde68a', off: '#334155', idle: '#475569', vehicle: '#e2e8f0', bigVehicle: '#fde68a', arrow: '#e2e8f0', floodLow: '#334155', building: '#1c2840', buildingLine: '#33435f', facility: '#5b3a5a', wetland: '#0f2f2c', grass: '#12291f', wood: '#12331f', cemetery: '#1a2b26', pitch: '#1f3423', station: '#1d2536', rail: '#7c8aa3', busway: '#7a4b52', label: '#dbe4f0', halo: '#0a1120' },
  light: { casing: '#ffffff', minorRoad: '#94a3b8', closed: '#0f172a', corridor: '#334155', corridorNow: '#0f172a', node: '#0f172a', nodeFill: '#ffffff', pond: '#7dd3fc', drainBed: '#ccfbf1', waterBed: '#bae6fd', towerFill: '#ffffff', hv: '#d97706', off: '#cbd5e1', idle: '#94a3b8', vehicle: '#334155', bigVehicle: '#b45309', arrow: '#334155', floodLow: '#94a3b8', building: '#d5dce6', buildingLine: '#b3bfce', facility: '#eec3da', wetland: '#cfe8df', grass: '#d9ecd0', wood: '#c3e0bb', cemetery: '#d3e2cf', pitch: '#c9e6b8', station: '#dfe3ee', rail: '#64748b', busway: '#e3a3a3', label: '#1e293b', halo: '#ffffff' },
}

// last camera, so a theme switch (which rebuilds the map) keeps the view
let lastCamera: { center: [number, number]; zoom: number; pitch: number; bearing: number } | null = null

async function resolveStyle(theme: Theme): Promise<{ style: string | StyleSpecification; ok: boolean }> {
  for (const url of BASEMAPS[theme]) {
    try {
      const ctl = new AbortController()
      const timer = setTimeout(() => ctl.abort(), 5000)
      const res = await fetch(url, { signal: ctl.signal })
      clearTimeout(timer)
      if (res.ok) return { style: url, ok: true }
    } catch { /* try next */ }
  }
  return { style: blank(theme), ok: false }
}

const LAYER_GROUPS: Record<LayerId, string[]> = {
  basemap: [],
  context: ['tw-areas', 'tw-pitch-line', 'tw-buildings', 'tw-busway', 'tw-rail', 'tw-rail-ties'],
  zones: ['tw-zones-fill', 'tw-zones-line'],
  catchments: ['tw-catch-line'],
  flood: ['tw-flood-fill', 'tw-flood-line'],
  roads: ['tw-roads-casing', 'tw-roads', 'tw-roads-closed', 'tw-oneway', 'tw-street-names'],
  signals: ['tw-signal-junction', 'tw-signal-heads'],
  corridor: ['tw-corridor-base', 'tw-corridor', 'tw-route-nodes'],
  drainage: ['tw-ponds', 'tw-river', 'tw-minor-drains', 'tw-drain-bed', 'tw-drain-flow'],
  water: ['tw-water-bed', 'tw-water-flow'],
  power: ['tw-substation', 'tw-hv', 'tw-hv-towers', 'tw-power'],
  lights: ['tw-streetlights'],
  vehicles: ['tw-vehicles'],
  assets: [],
  incidents: [],
  waste: ['tw-waste-route'],
}

// dash animation frames (marching ants), see MapLibre "animate a line" pattern
const DASH_FRAMES = [
  [0, 4, 3], [0.5, 4, 2.5], [1, 4, 2], [1.5, 4, 1.5], [2, 4, 1], [2.5, 4, 0.5], [3, 4, 0],
  [0, 0.5, 3, 3.5], [0, 1, 3, 3], [0, 1.5, 3, 2.5], [0, 2, 3, 2], [0, 2.5, 3, 1.5], [0, 3, 3, 1], [0, 3.5, 3, 0.5],
]

/** Small one-way arrow drawn on a canvas (no sprite sheet needed). */
function arrowImage(color: string): ImageData {
  const c = document.createElement('canvas')
  c.width = 28; c.height = 16
  const g = c.getContext('2d')!
  g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 2.2
  g.beginPath(); g.moveTo(3, 8); g.lineTo(19, 8); g.stroke()
  g.beginPath(); g.moveTo(25, 8); g.lineTo(17, 3); g.lineTo(17, 13); g.closePath(); g.fill()
  return g.getImageData(0, 0, 28, 16)
}

export default function MapView() {
  const el = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MLMap | null>(null)
  const markers = useRef(new Map<string, HTMLDivElement>())
  const movers = useRef(new Map<string, maplibregl.Marker>())
  const opsMarkers = useRef(new Map<string, maplibregl.Marker>())
  const layers = useSim((s) => s.layers)
  const selection = useSim((s) => s.selection)
  const ready = useRef(false)
  const theme = useTheme((s) => s.theme)
  const ink = MAP_INK[theme]

  useEffect(() => {
    let cancelled = false
    let raf = 0
    let map: MLMap | null = null
    let unsubOps: (() => void) | null = null
    resolveStyle(theme).then(({ style, ok }) => {
      if (cancelled || !el.current) return
      useSim.getState().setBasemap(ok ? 'ok' : 'fallback')
      const m = new maplibregl.Map({
        container: el.current, style, center: lastCamera?.center ?? [ORIGIN.lon, ORIGIN.lat], zoom: lastCamera?.zoom ?? (isSmallScreen() ? 13.7 : 14.3), pitch: lastCamera?.pitch ?? 0, bearing: lastCamera?.bearing ?? 0, // north up, straight down
        attributionControl: { compact: true }, maxPitch: 70,
      })
      map = m
      mapRef.current = m
      m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
      m.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left')
      m.on('error', (e) => { if (String(e.error?.message ?? '').includes('Failed to fetch')) useSim.getState().setBasemap('fallback') })
      m.on('load', () => {
        if (!map) return
        addLayers(map, ok)
        addMarkers(map)
        ready.current = true
        // phones: fold the credits into their (i) button, as the map itself does on the first drag
        const credits = el.current?.querySelector('.maplibregl-ctrl-attrib')
        if (credits && isSmallScreen()) { credits.classList.remove('maplibregl-compact-show'); credits.removeAttribute('open') }
        syncOps(map)
        unsubOps = useOps.subscribe(() => map && syncOps(map))
        applyVisibility(map, useSim.getState().layers)
        refresh(map)
        let lastData = 0, lastSig = 0, lastDash = 0, dashStep = 0, lastT = performance.now()
        const loop = (now: number) => {
          const st = useSim.getState()
          const dt = Math.min(0.1, (now - lastT) / 1000)
          lastT = now
          updateVehicles(viewWorld(), dt, st.running)
          if (st.layers.vehicles) (map!.getSource('vehicles') as GeoJSONSource)?.setData(G.vehiclesFC())
          if (st.layers.signals && now - lastSig > 200) {
            lastSig = now
            const z = map!.getZoom()
            if (z >= 16.4) (map!.getSource('signalHeads') as GeoJSONSource)?.setData(G.signalHeadsFC(viewWorld()))
            else (map!.getSource('signals') as GeoJSONSource)?.setData(G.signalsFC(viewWorld()))
          }
          const vw = viewWorld()
          for (const [id, mk] of movers.current) { const v = vw.waste.vehicles[id]; if (v) mk.setLngLat(toLngLat(v.pos)) }
          if (now - lastData > 250) { lastData = now; refresh(map!) }
          if (now - lastDash > 70 && st.running) {
            lastDash = now
            dashStep = (dashStep + 1) % DASH_FRAMES.length
            map!.setPaintProperty('tw-water-flow', 'line-dasharray', DASH_FRAMES[dashStep])
            map!.setPaintProperty('tw-drain-flow', 'line-dasharray', DASH_FRAMES[(DASH_FRAMES.length - 1 - dashStep)])
            const pulse = 0.35 + 0.2 * Math.sin(now / 400)
            map!.setPaintProperty('tw-flood-fill', 'fill-opacity', ['min', 0.75, ['*', ['get', 'depth'], pulse * 4]])
          }
          raf = requestAnimationFrame(loop)
        }
        raf = requestAnimationFrame(loop)
      })
    })
    return () => {
      if (map) { const c = map.getCenter(); lastCamera = { center: [c.lng, c.lat], zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() } }
      cancelled = true; cancelAnimationFrame(raf); unsubOps?.(); opsMarkers.current.clear(); map?.remove(); mapRef.current = null; ready.current = false; markers.current.clear(); movers.current.clear() }
    // the map is rebuilt when the theme changes, because the basemap style and overlay colours change with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme])

  useEffect(() => { if (mapRef.current && ready.current) applyVisibility(mapRef.current, layers) }, [layers])

  useEffect(() => {
    const map = mapRef.current
    for (const [id, m] of markers.current) m.classList.toggle('selected', selection?.id === id)
    if (!map || !selection) return
    let target: [number, number] | null = null
    if (selection.kind === 'asset') { const a = ASSETS.find((x) => x.id === selection.id); if (a) target = toLngLat(a.pos) }
    if (selection.kind === 'road') { const r = ROAD_BY_ID.get(selection.id); if (r) target = toLngLat(roadMid(r)) }
    if (target) map.easeTo({ center: target, zoom: Math.max(map.getZoom(), 15), duration: 900 })
  }, [selection])

  function addLayers(map: MLMap, hasBasemap: boolean) {
    const w = viewWorld()
    // ground, streets and networks go under the basemap's own street and place names
    // (some styles mix a few labels in among their streets and buildings, so start after the last of those)
    const base = map.getStyle().layers ?? []
    const firstLabel = base.slice(base.reduce((last, l, i) => (l.type !== 'symbol' && !('source-layer' in l && l['source-layer'] === 'boundary') ? i : last), -1) + 1).find((l) => l.type === 'symbol')?.id
    // street names now sit on our coloured streets: give them readable ink
    for (const l of base) if (l.type === 'symbol' && l['source-layer'] === 'transportation_name' && l.layout?.['text-field'] && !/shield/.test(l.id)) {
      map.setPaintProperty(l.id, 'text-color', ink.label)
      map.setPaintProperty(l.id, 'text-halo-color', ink.halo)
      map.setPaintProperty(l.id, 'text-halo-width', 1.5)
    }
    const ground = (l: maplibregl.LayerSpecification) => map.addLayer(l, firstLabel)
    const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
    map.addSource('context', { type: 'geojson', data: empty })
    map.addSource('buildings', { type: 'geojson', data: empty })
    const fill = (id: string, data: GeoJSON.FeatureCollection) => { if (mapRef.current === map) (map.getSource(id) as GeoJSONSource | undefined)?.setData(data) }
    loadContext().then((c) => fill('context', contextFC(c)))
    loadBuildings().then((b) => fill('buildings', buildingsFC(b)))
    map.addSource('zones', { type: 'geojson', data: G.zonesFC(w) })
    map.addSource('catchments', { type: 'geojson', data: G.catchmentsFC })
    map.addSource('flood', { type: 'geojson', data: G.floodFC(w) })
    map.addSource('roads', { type: 'geojson', data: G.roadsFC(w) })
    map.addSource('corridor', { type: 'geojson', data: G.corridorFC(w) })
    map.addSource('drainage', { type: 'geojson', data: G.drainageFC(w) })
    map.addSource('water', { type: 'geojson', data: G.waterFC(w) })
    map.addSource('power', { type: 'geojson', data: G.powerFC(w) })
    map.addSource('routeNodes', { type: 'geojson', data: G.routeNodesFC(w) })
    map.addSource('wasteRoutes', { type: 'geojson', data: G.wasteRoutesFC(w) })
    map.addSource('vehicles', { type: 'geojson', data: G.vehiclesFC() })
    map.addSource('mappedWater', { type: 'geojson', data: G.mappedWaterFC })
    map.addSource('grid', { type: 'geojson', data: G.gridFC })
    map.addSource('streetlights', { type: 'geojson', data: G.streetlightsFC(w) })
    map.addSource('signals', { type: 'geojson', data: G.signalsFC(w) })
    map.addSource('signalHeads', { type: 'geojson', data: G.signalHeadsFC(w) })
    map.addImage('tw-arrow', arrowImage(ink.arrow), { pixelRatio: 2 })

    // true-to-scale widths from zoom 16 up (px = metres × 0.843 × 2^(zoom − 16) at this latitude); a legible minimum below that
    const PX16 = 0.843
    const metres = (m: number | maplibregl.ExpressionSpecification, at13: number | maplibregl.ExpressionSpecification, pad = 0): maplibregl.ExpressionSpecification =>
      ['interpolate', ['exponential', 2], ['zoom'], 13, at13, 16, ['+', ['*', m, PX16], pad], 20, ['+', ['*', m, PX16 * 16], pad]] as unknown as maplibregl.ExpressionSpecification
    ground({ id: 'tw-areas', type: 'fill', source: 'context', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-opacity': 0.9, 'fill-color': ['match', ['get', 'kind'], 'wetland', ink.wetland, 'wood', ink.wood, 'cemetery', ink.cemetery, 'pitch', ink.pitch, 'station', ink.station, ink.grass] } })
    ground({ id: 'tw-pitch-line', type: 'line', source: 'context', minzoom: 15, filter: ['==', ['get', 'kind'], 'pitch'], paint: { 'line-color': ink.label, 'line-opacity': 0.25, 'line-width': 1 } })
    ground({ id: 'tw-zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['case', ['==', ['get', 'low'], 1], 0.22, 0.06] } })
    ground({ id: 'tw-zones-line', type: 'line', source: 'zones', paint: { 'line-color': ['get', 'color'], 'line-width': 1.2, 'line-opacity': 0.6, 'line-dasharray': [4, 3] } })
    ground({ id: 'tw-catch-line', type: 'line', source: 'catchments', paint: { 'line-color': '#2dd4bf', 'line-width': 1, 'line-opacity': 0.55, 'line-dasharray': [2, 2] } })
    ground({ id: 'tw-flood-fill', type: 'fill', source: 'flood', paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0 } })
    ground({ id: 'tw-flood-line', type: 'line', source: 'flood', paint: { 'line-color': ['case', ['>', ['get', 'depth'], 0.3], '#ef4444', ['>', ['get', 'depth'], 0.05], '#60a5fa', ink.floodLow], 'line-width': ['case', ['>', ['get', 'depth'], 0.05], 2, 1], 'line-dasharray': [3, 2] } })
    ground({ id: 'tw-ponds', type: 'fill', source: 'mappedWater', filter: ['==', ['get', 'kind'], 'pond'], paint: { 'fill-color': ink.pond, 'fill-opacity': 0.75, 'fill-outline-color': '#38bdf8' } })
    ground({ id: 'tw-river', type: 'line', source: 'mappedWater', filter: ['==', ['get', 'kind'], 'river'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1d6fa5', 'line-width': metres(['get', 'm'], 3) } })
    ground({ id: 'tw-minor-drains', type: 'line', source: 'mappedWater', filter: ['==', ['get', 'kind'], 'drain'], paint: { 'line-color': '#2b8a9c', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.6, 17, 2], 'line-opacity': 0.8 } })
    ground({ id: 'tw-drain-bed', type: 'line', source: 'drainage', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ink.drainBed, 'line-width': ['*', ['get', 'width'], 1.6] } })
    ground({ id: 'tw-drain-flow', type: 'line', source: 'drainage', layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'], 'line-dasharray': DASH_FRAMES[0] } })
    ground({ id: 'tw-buildings', type: 'fill', source: 'buildings', minzoom: 13.6, paint: { 'fill-color': ['case', ['==', ['get', 'fac'], 1], ink.facility, ink.building], 'fill-outline-color': ink.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.6, 0.4, 15, 0.95] } })
    ground({ id: 'tw-busway', type: 'line', source: 'context', filter: ['==', ['get', 'kind'], 'busway'], layout: { 'line-join': 'round' }, paint: { 'line-color': ink.busway, 'line-width': metres(3.5, 1) } })
    ground({ id: 'tw-rail', type: 'line', source: 'context', filter: ['==', ['get', 'kind'], 'rail'], paint: { 'line-color': ink.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, ['case', ['==', ['get', 'sgr'], 1], 1.4, 0.6], 18, ['case', ['==', ['get', 'sgr'], 1], 3, 1.6]] } })
    ground({ id: 'tw-rail-ties', type: 'line', source: 'context', minzoom: 15, filter: ['==', ['get', 'kind'], 'rail'], paint: { 'line-color': ink.rail, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 15, 3, 18, 9], 'line-dasharray': [0.25, 1.6], 'line-opacity': 0.8 } })
    // street hierarchy styled like a web map: casing + fill, real carriageway widths; free-flowing minor streets stay neutral
    ground({ id: 'tw-roads-casing', type: 'line', source: 'roads', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'rank'] }, paint: { 'line-color': ink.casing, 'line-opacity': 0.9, 'line-width': metres(['get', 'm'], ['*', ['get', 'width'], 0.9], 2) } })
    ground({ id: 'tw-roads', type: 'line', source: 'roads', layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'rank'] }, paint: {
      'line-color': ['case', ['all', ['==', ['get', 'level'], 'free'], ['<', ['get', 'rank'], 3]], ink.minorRoad, ['get', 'color']],
      'line-opacity': 0.92, 'line-width': metres(['get', 'm'], ['*', ['get', 'width'], 0.55]) } })
    ground({ id: 'tw-oneway', type: 'symbol', source: 'roads', minzoom: 15.3, filter: ['==', ['get', 'oneway'], 1], layout: { 'symbol-placement': 'line', 'symbol-spacing': 90, 'icon-image': 'tw-arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 15.3, 0.55, 18, 1], 'icon-allow-overlap': true, 'icon-rotation-alignment': 'map' }, paint: { 'icon-opacity': 0.75 } })
    ground({ id: 'tw-roads-closed', type: 'line', source: 'roads', filter: ['==', ['get', 'user'], 1], paint: { 'line-color': ink.closed, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 3, 17, 9], 'line-dasharray': [0.6, 0.6], 'line-opacity': 0.9 } })
    ground({ id: 'tw-corridor-base', type: 'line', source: 'corridor', filter: ['==', ['get', 'kind'], 'base'], paint: { 'line-color': ink.corridor, 'line-width': 2, 'line-opacity': 0.5, 'line-dasharray': [1, 2] } })
    ground({ id: 'tw-corridor', type: 'line', source: 'corridor', filter: ['==', ['get', 'kind'], 'now'], paint: { 'line-color': ink.corridorNow, 'line-width': 1.5, 'line-opacity': 0.8, 'line-gap-width': 6, 'line-blur': 0.5 } })
    ground({ id: 'tw-route-nodes', type: 'circle', source: 'routeNodes', paint: {
      'circle-radius': ['match', ['get', 'kind'], 'affected', 9, 7],
      'circle-color': ['match', ['get', 'kind'], 'affected', 'rgba(0,0,0,0)', 'from', ink.node, ink.nodeFill],
      'circle-stroke-color': ['match', ['get', 'kind'], 'affected', '#f43f5e', ink.node],
      'circle-stroke-width': ['match', ['get', 'kind'], 'affected', 2, 2.5] } })
    ground({ id: 'tw-water-bed', type: 'line', source: 'water', layout: { 'line-join': 'round' }, paint: { 'line-color': ink.waterBed, 'line-width': ['+', ['get', 'width'], 2] } })
    ground({ id: 'tw-water-flow', type: 'line', source: 'water', layout: { 'line-join': 'round' }, paint: { 'line-color': ['case', ['==', ['get', 'flowing'], 1], '#38bdf8', ink.idle], 'line-width': ['get', 'width'], 'line-dasharray': DASH_FRAMES[0] } })
    ground({ id: 'tw-substation', type: 'fill', source: 'grid', filter: ['==', ['get', 'kind'], 'substation'], paint: { 'fill-color': '#f5b942', 'fill-opacity': 0.18, 'fill-outline-color': '#f5b942' } })
    ground({ id: 'tw-hv', type: 'line', source: 'grid', filter: ['==', ['get', 'kind'], 'hv'], paint: { 'line-color': ink.hv, 'line-width': 1.8, 'line-opacity': 0.9 } })
    ground({ id: 'tw-hv-towers', type: 'circle', source: 'grid', filter: ['==', ['get', 'kind'], 'tower'], paint: { 'circle-radius': 3, 'circle-color': ink.towerFill, 'circle-stroke-color': ink.hv, 'circle-stroke-width': 1.5 } })
    ground({ id: 'tw-power', type: 'line', source: 'power', layout: { 'line-join': 'round' }, paint: { 'line-color': ['case', ['==', ['get', 'on'], 1], ['get', 'color'], ink.idle], 'line-width': 1.6, 'line-dasharray': [6, 2] } })
    ground({ id: 'tw-waste-route', type: 'line', source: 'wasteRoutes', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#a3e635', 'line-width': 2, 'line-opacity': 0.7, 'line-dasharray': [1, 1.5] } })
    ground({ id: 'tw-streetlights', type: 'circle', source: 'streetlights', minzoom: 14, paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 1, 17, 2.6],
      'circle-color': ['case', ['==', ['get', 'on'], 1], '#ffd27a', ink.off],
      'circle-blur': ['case', ['==', ['get', 'on'], 1], 0.6, 0] } })
    ground({ id: 'tw-vehicles', type: 'circle', source: 'vehicles', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 1.4, 17, 3.6, 19, 6], 'circle-color': ['case', ['<', ['get', 'k'], 2], ink.bigVehicle, ink.vehicle], 'circle-opacity': 0.95, 'circle-blur': 0.2 } })

    // no basemap: draw our own street names, so the map can still be read
    if (!hasBasemap) map.addLayer({ id: 'tw-street-names', type: 'symbol', source: 'roads', minzoom: 14.5, filter: ['all', ['>=', ['get', 'rank'], 1], ['!', ['in', 'Unnamed', ['get', 'name']]]],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['get', 'name'], 'text-font': ['Open Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 10, 18, 14], 'symbol-sort-key': ['-', 0, ['get', 'rank']] },
      paint: { 'text-color': ink.label, 'text-halo-color': ink.halo, 'text-halo-width': 1.6 } })

    // traffic-signal icons above the traffic: one per junction when zoomed out, one per approach close in
    for (const a of ASPECTS) {
      map.addImage(`tw-sig-${a}`, signalIcon(a), { pixelRatio: SIGNAL_ICON_RATIO })
      map.addImage(`tw-sig-sm-${a}`, signalIcon(a, 11, 25), { pixelRatio: SIGNAL_ICON_RATIO })
    }
    const sigLayout = (img: string, size: maplibregl.ExpressionSpecification): maplibregl.SymbolLayerSpecification['layout'] => ({
      'icon-image': ['concat', img, ['get', 'aspect']], 'icon-size': size, 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
    })
    map.addLayer({ id: 'tw-signal-junction', type: 'symbol', source: 'signals', maxzoom: 16.4, layout: sigLayout('tw-sig-', ['interpolate', ['linear'], ['zoom'], 12.5, 0.5, 14.5, 0.75, 16, 1]) })
    map.addLayer({ id: 'tw-signal-heads', type: 'symbol', source: 'signalHeads', minzoom: 16.4, layout: sigLayout('tw-sig-sm-', ['interpolate', ['linear'], ['zoom'], 16.4, 0.85, 18, 1.15, 19, 1.4]) })

    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'tw-popup', offset: 10 })
    map.on('mousemove', 'tw-roads', (e) => {
      map.getCanvas().style.cursor = 'pointer'
      const p = e.features?.[0]?.properties
      if (p) popup.setLngLat(e.lngLat).setHTML(`<b>${p.name}</b><br/>${p.level === 'closed' ? 'Impassable (simulated flooding)' : `${p.speed} km/h · ${p.level}`}<br/><span class="sim-tag">SIMULATED</span>`).addTo(map)
    })
    map.on('mouseleave', 'tw-roads', () => { map.getCanvas().style.cursor = ''; popup.remove() })
    map.on('click', 'tw-roads', (e) => {
      const id = e.features?.[0]?.properties?.id
      if (!id) return
      const st = useSim.getState()
      if (st.pickRoads) st.toggleRoadClosure(id)
      else st.select({ kind: 'road', id })
    })
    for (const l of ['tw-signal-junction', 'tw-signal-heads']) {
      map.on('click', l, (e) => { const id = e.features?.[0]?.properties?.id; if (id) useSim.getState().select({ kind: 'asset', id }) })
      map.on('mousemove', l, (e) => {
        map.getCanvas().style.cursor = 'pointer'
        const p = e.features?.[0]?.properties
        if (p) popup.setLngLat(e.lngLat).setHTML(`<b>${p.id} · traffic signal</b><br/>${p.name ?? ''}${p.dark === 1 ? '<br/>Dark: no power (all-way stop)' : ''}<br/><span class="sim-tag">SIMULATED TIMING</span>`).addTo(map)
      })
      map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; popup.remove() })
    }
    map.on('click', 'tw-flood-fill', (e) => { const id = e.features?.[0]?.properties?.id; if (id) useSim.getState().select({ kind: 'flood', id }) })
    map.on('click', 'tw-drain-flow', (e) => { const id = e.features?.[0]?.properties?.id; if (id) useSim.getState().select({ kind: 'asset', id }) })
    for (const l of ['tw-flood-fill', 'tw-drain-flow']) {
      map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer'))
      map.on('mouseleave', l, () => (map.getCanvas().style.cursor = ''))
    }
  }

  function addMarkers(map: MLMap) {
    for (const a of ASSETS) {
      if (a.type === 'Stormwater channel' || a.type === 'Traffic signal') continue
      const div = document.createElement('div')
      div.className = `mk dept-${a.dept}`
      div.style.setProperty('--c', DEPT_COLOR[a.dept])
      div.innerHTML = `<span class="mk-dot"></span><span class="mk-label">${a.id}</span>`
      div.title = `${a.name} (simulated)`
      div.setAttribute('role', 'button')
      div.setAttribute('tabindex', '0')
      div.setAttribute('aria-label', `${a.name}, simulated asset`)
      const onSel = (e: Event) => { e.stopPropagation(); useSim.getState().select({ kind: 'asset', id: a.id }) }
      div.addEventListener('click', onSel)
      div.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') onSel(e) })
      const mk = new maplibregl.Marker({ element: div }).setLngLat(toLngLat(a.pos)).addTo(map)
      markers.current.set(a.id, div)
      if (a.id.startsWith('WV-')) { div.classList.add('mover'); movers.current.set(a.id, mk) }
    }
  }

  /** Incident and work-order markers, kept in step with the ops store. */
  function syncOps(map: MLMap) {
    const { incidents, workOrders } = useOps.getState()
    const want = new Map<string, { pos: [number, number]; html: string; cls: string; color: string; sel: { kind: 'incident' | 'wo'; id: string } }>()
    for (const i of Object.values(incidents)) if (i.status !== 'Closed')
      want.set(i.id, { pos: i.pos, cls: `inc ${i.status === 'Open' || i.status === 'Reopened' ? 'new' : ''}`, color: SEVERITY_COLOR[i.severity], html: `<span class="inc-ico">!</span><span class="mk-label">${i.id} · ${i.status}</span>`, sel: { kind: 'incident', id: i.id } })
    let k = 0
    for (const o of Object.values(workOrders)) if (o.status !== 'Closed') {
      const a = ASSETS.find((x) => x.id === o.assetId)
      const base = a ? a.pos : incidents[o.incidentId ?? '']?.pos
      if (!base) continue
      want.set(o.id, { pos: [base[0] + 26 + (k++ % 3) * 14, base[1] - 22], cls: 'wo', color: '#cbd5e1', html: `<span class="wo-ico">⚒</span><span class="mk-label">${o.id} · ${o.status}</span>`, sel: { kind: 'wo', id: o.id } })
    }
    for (const [id, m] of opsMarkers.current) if (!want.has(id)) { m.remove(); opsMarkers.current.delete(id) }
    for (const [id, d] of want) {
      let m = opsMarkers.current.get(id)
      if (!m) {
        const el = document.createElement('div')
        el.setAttribute('role', 'button')
        el.setAttribute('tabindex', '0')
        el.addEventListener('click', (e) => { e.stopPropagation(); useSim.getState().select(d.sel) })
        m = new maplibregl.Marker({ element: el }).setLngLat(toLngLat(d.pos)).addTo(map)
        opsMarkers.current.set(id, m)
      }
      const el = m.getElement()
      el.style.setProperty('--c', d.color)
      el.innerHTML = `<div class="opsmk ${d.cls}">${d.html}</div>`
      el.style.display = useSim.getState().layers.incidents ? '' : 'none'
    }
  }

  function refresh(map: MLMap) {
    const w = viewWorld()
    const set = (id: string, data: GeoJSON.FeatureCollection) => (map.getSource(id) as GeoJSONSource | undefined)?.setData(data)
    set('roads', G.roadsFC(w))
    if (useSim.getState().layers.lights) set('streetlights', G.streetlightsFC(w))
    set('drainage', G.drainageFC(w))
    set('flood', G.floodFC(w))
    set('zones', G.zonesFC(w))
    set('water', G.waterFC(w))
    set('power', G.powerFC(w))
    set('corridor', G.corridorFC(w))
    set('routeNodes', G.routeNodesFC(w))
    set('wasteRoutes', G.wasteRoutesFC(w))
    const sev = new Map<string, number>()
    for (const al of activeAlerts(w)) sev.set(al.assetId, Math.max(sev.get(al.assetId) ?? -1, SEVERITY_ORDER.indexOf(al.severity)))
    for (const [id, m] of markers.current) {
      const s = sev.get(id) ?? -1
      m.classList.toggle('alarm', s >= 3)
      m.classList.toggle('warn', s === 2)
      const off = (w.facilities[id] && w.facilities[id].supply === 'none') || (w.tx[id] && !w.tx[id].energized) || (id === 'PS-02' && !w.ps02.running) || (id === 'PS-01' && (w.ps01.status === 'fault' || w.ps01.status === 'no supply'))
      m.classList.toggle('off', !!off)
      m.classList.toggle('stale', !!w.gauges[id]?.stale)
      m.classList.toggle('warn', s === 2 || (!!w.waste.bins[id] && w.waste.bins[id].fill >= 90) || w.facilities[id]?.supply === 'backup')
    }
  }

  function applyVisibility(map: MLMap, l: Record<LayerId, boolean>) {
    for (const [group, ids] of Object.entries(LAYER_GROUPS)) for (const id of ids) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', l[group as LayerId] ? 'visible' : 'none')
    for (const layer of map.getStyle().layers ?? []) {
      if (layer.id.startsWith('tw-') || layer.id === 'bg' || layer.type === 'background') continue
      map.setLayoutProperty(layer.id, 'visibility', l.basemap ? 'visible' : 'none')
    }
    for (const m of markers.current.values()) m.style.display = l.assets ? '' : 'none'
    for (const m of opsMarkers.current.values()) m.getElement().style.display = l.incidents ? '' : 'none'
  }

  return <div ref={el} className="map" aria-label="Interactive map of the simulated demonstration zone" />
}
