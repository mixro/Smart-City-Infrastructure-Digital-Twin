import { useState } from 'react'
import { Layers, ChevronDown } from 'lucide-react'
import { useSim, type LayerId } from '../store/sim'
import { CONGESTION_COLOR } from '../lib/theme'
import { useTheme } from '../store/theme'

const ROWS: { id: LayerId; label: string; swatch: string }[] = [
  { id: 'roads', label: 'Streets · modelled congestion', swatch: 'linear-gradient(90deg,#22c55e,#eab308,#ef4444)' },
  { id: 'signals', label: 'Traffic signals (live phase)', swatch: 'linear-gradient(90deg,#ef4444,#f59e0b,#22c55e)' },
  { id: 'vehicles', label: 'Vehicle flow (illustrative)', swatch: '#e2e8f0' },
  { id: 'corridor', label: 'Cross-town route', swatch: '#f8fafc' },
  { id: 'power', label: 'Power: HV line, substation, 11 kV feeders', swatch: '#f5b942' },
  { id: 'lights', label: 'Streetlights', swatch: '#ffd27a' },
  { id: 'water', label: 'Water mains', swatch: '#38bdf8' },
  { id: 'drainage', label: 'Streams, river and drains', swatch: '#2dd4bf' },
  { id: 'flood', label: 'Flood-prone cells', swatch: '#3b82f6' },
  { id: 'zones', label: 'Water service zones', swatch: '#0ea5e9' },
  { id: 'catchments', label: 'Drainage catchments', swatch: '#14b8a6' },
  { id: 'assets', label: 'Asset markers', swatch: '#cbd5e1' },
  { id: 'incidents', label: 'Incidents & work orders', swatch: '#f97316' },
  { id: 'waste', label: 'Waste vehicle routes', swatch: '#a3e635' },
  { id: 'context', label: 'Buildings, rail, parks, wetland', swatch: 'linear-gradient(90deg,#64748b,#4d7c0f)' },
  { id: 'basemap', label: 'Basemap (OpenStreetMap)', swatch: '#334155' },
]

/** Swatches that match the map's light-theme ink instead of the dark one. */
const LIGHT_SWATCH: Partial<Record<LayerId, string>> = { vehicles: '#334155', corridor: '#0f172a', assets: '#64748b', basemap: '#cbd5e1' }

export default function LayerPanel() {
  const light = useTheme((s) => s.theme) === 'light'
  const layers = useSim((s) => s.layers)
  const toggle = useSim((s) => s.toggleLayer)
  // Start collapsed on phones so the map stays visible
  const [open, setOpen] = useState(() => typeof window === 'undefined' || !window.matchMedia('(max-width: 820px)').matches)
  return (
    <div className={`layer-panel ${open ? 'open' : ''}`}>
      <button className="lp-h" onClick={() => setOpen(!open)} aria-expanded={open}><Layers size={14} /> Layers <ChevronDown size={14} className="chev" /></button>
      {open && (
        <div className="lp-body">
          {ROWS.map((r) => (
            <label key={r.id} className="lp-row">
              <input type="checkbox" checked={layers[r.id]} onChange={() => toggle(r.id)} />
              <i style={{ background: (light && LIGHT_SWATCH[r.id]) || r.swatch }} />
              {r.label}
            </label>
          ))}
          <div className="lp-legend">
            {(['free', 'moderate', 'heavy', 'severe', 'closed'] as const).map((k) => <span key={k}><i style={{ background: CONGESTION_COLOR[k] }} />{k}</span>)}
          </div>
          <p className="lp-note">Streets, buildings, railways, parks, streams, the substation, 132 kV lines and named facilities are <b>real OpenStreetMap geometry</b>; the river is traced from satellite imagery. Readings, signal timings, equipment positions, cable and pipe routes, zones and flood cells are <b>simulated or modelled</b>.</p>
        </div>
      )}
    </div>
  )
}
