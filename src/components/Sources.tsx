import { Section, ModeBadge } from './common'
import { MODEL_VERSION } from '../engine/model'
import { ORIGIN } from '../engine/geo'

/** What each layer's geometry comes from. */
const GEOMETRY: { layer: string; real: string; modelled: string }[] = [
  { layer: 'Streets', real: 'Centrelines, road classes, names, one-way rules (930 segments)', modelled: 'Lanes, capacity, speeds, traffic flows' },
  { layer: 'Buildings', real: '11,600 footprints; floor counts where mapped', modelled: 'Heights where no floor count is mapped' },
  { layer: 'Traffic signals', real: 'Signals mapped in OpenStreetMap (marked "OpenStreetMap" on the asset)', modelled: 'Other signal locations (main-road junctions), all timings' },
  { layer: 'Drainage', real: 'Stream centrelines D1 and D2, Msimbazi River, Jangwani pond, minor drains', modelled: 'Channel capacity and depth, catchments, flood-prone stretches, all flows and levels' },
  { layer: 'Power', real: 'Substation SS-01 site and the high-voltage tower line into it', modelled: 'Ratings, 11 kV feeder routes (along streets), transformers, streetlight columns, loads' },
  { layer: 'Water', real: 'Reservoir R-01 placed on a mapped water tower', modelled: 'Bulk supply, pumping stations, main routes (along streets), service zones, demand, pressure' },
  { layer: 'Facilities', real: 'Muhimbili National Hospital, Mchikichini Primary School, Kariakoo Market, Old Central Railway Station (name and footprint)', modelled: 'Every load, water use, supply arrangement and backup; the government office block' },
  { layer: 'Sensors, waste', real: '—', modelled: 'Rain gauges, counters, environmental stations, bins, vehicles and depot (snapped to streets)' },
]

const SOURCES = [
  { name: 'Demonstration asset inventory', org: 'This project (sample data)', type: 'Static sample', coverage: 'Demo zone ≈ 2.5 × 2.2 km', status: 'Not verified', notes: 'Invented ratings, capacities and loads; modelled cable and pipe layouts. Not TANESCO, DAWASA or TANROADS data.' },
  { name: 'Map geometry: streets, buildings, waterways, grid, facilities', org: 'OpenStreetMap contributors via Overture Maps (release 2026-11-18.0), ODbL', type: 'Static extract (bundled)', coverage: 'Demo zone ≈ 2.5 × 2.2 km', status: 'Open map data, not verified', notes: 'Transportation, buildings, base (water, infrastructure) and places themes. See "Real and modelled geometry" below for what each layer uses.' },
  { name: 'SIM-ENGINE', org: 'Runs in your browser', type: 'Simulation', coverage: 'All telemetry', status: 'Simulated', notes: `${MODEL_VERSION}; deterministic for seed, start time and inputs.` },
  { name: 'Basemap tiles', org: 'OpenFreeMap / CARTO, data © OpenStreetMap contributors (ODbL)', type: 'Vector tiles', coverage: 'Global', status: 'Open map, context only', notes: 'Used for geographic context only. Not an engineering survey.' },
]

export default function Sources() {
  return (
    <div className="page">
      <div className="page-h"><h2>Data sources &amp; provenance</h2><p>What every value on this site is, and is not</p></div>
      <Section title="Data modes">
        <ul className="modes">
          <li><ModeBadge mode="simulated" long /> Generated in your browser for demonstration. Never a measurement.</li>
          <li><ModeBadge mode="calculated" long /> Derived from simulated inputs with a documented formula (hover a value to see it).</li>
          <li><ModeBadge mode="verified" long /> From an authoritative record. <em>None in this build.</em></li>
          <li><ModeBadge mode="live" long /> From an authorised operational system. <em>None in this build.</em></li>
        </ul>
      </Section>
      <Section title="Source register">
        <table className="tbl">
          <thead><tr><th>Source</th><th>Status</th></tr></thead>
          <tbody>{SOURCES.map((s) => <tr key={s.name} className="nohover"><td><b>{s.name}</b><small>{s.org} · {s.type} · {s.coverage}</small><small>{s.notes}</small></td><td>{s.status}</td></tr>)}</tbody>
        </table>
      </Section>
      <Section title="Real and modelled geometry">
        <table className="tbl">
          <thead><tr><th>Layer</th><th>Real (OpenStreetMap)</th><th>Modelled</th></tr></thead>
          <tbody>{GEOMETRY.map((g) => <tr key={g.layer} className="nohover"><td><b>{g.layer}</b></td><td>{g.real}</td><td>{g.modelled}</td></tr>)}</tbody>
        </table>
        <p className="note">Utilities with no open data (cables, pipes, service zones) are routed along the real streets, which is where they are usually laid, but their alignments are not surveyed. No value is TANESCO, DAWASA, TANROADS or facility data.</p>
      </Section>
      <Section title="Coordinate reference">
        <p className="note">Assets are stored in a local metric frame (x east, y north) with origin at {ORIGIN.lat.toFixed(4)}°, {ORIGIN.lon.toFixed(4)}° (WGS84) and converted with an equirectangular approximation (&lt; 0.1 % error over the zone). The 3D scene uses the same frame. Mapped features keep their OpenStreetMap positions; modelled assets are placed on or beside real streets.</p>
      </Section>
      <Section title="Limitations">
        <ul className="bullets">
          <li>This is a decision-support demonstration, not a certified safety system. It issues no control commands.</li>
          <li>Hydraulic, drainage and traffic models are simplified; results are illustrative, not forecasts.</li>
          <li>Animated vehicles and flows visualise model outputs, not tracked vehicles or measured flow.</li>
          <li>Cable and pipe routes, service zones, catchments and flood-prone stretches are modelled and must not be read as surveyed alignments or official flood maps. OpenStreetMap data may be incomplete or out of date.</li>
        </ul>
      </Section>
    </div>
  )
}
