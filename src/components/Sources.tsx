import { Section, ModeBadge } from './common'
import { MODEL_VERSION } from '../engine/model'
import { ORIGIN } from '../engine/geo'

const SOURCES = [
  { name: 'Demonstration asset inventory', org: 'This project (sample data)', type: 'Static sample', coverage: 'Demo zone ≈ 2.5 × 2.2 km', status: 'Not verified', notes: 'Invented layout, ratings and capacities. Not TANESCO, DAWASA or TANROADS data.' },
  { name: 'Street network & building footprints', org: 'OpenStreetMap contributors via Overture Maps (release 2026-11-18.0), ODbL', type: 'Static extract (bundled)', coverage: 'Demo zone ≈ 2.5 × 2.2 km', status: 'Open map data, not verified', notes: 'Road centrelines, classes, names and one-way rules; building footprints and floor counts. Lanes, capacities, speeds and signal timings are assumed. Signal locations are inferred from main-road junctions, not from the city signal register.' },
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
      <Section title="Coordinate reference">
        <p className="note">Assets are stored in a local metric frame (x east, y north) with origin at {ORIGIN.lat.toFixed(4)}°, {ORIGIN.lon.toFixed(4)}° (WGS84) and converted with an equirectangular approximation (&lt; 0.1 % error over the zone). The 3D scene uses the same frame. Roads and buildings are real map geometry; utility networks and asset positions are <b>schematic</b>.</p>
      </Section>
      <Section title="Limitations">
        <ul className="bullets">
          <li>This is a decision-support demonstration, not a certified safety system. It issues no control commands.</li>
          <li>Hydraulic, drainage and traffic models are simplified; results are illustrative, not forecasts.</li>
          <li>Animated vehicles and flows visualise model outputs, not tracked vehicles or measured flow.</li>
          <li>Utility geometry is schematic and must not be read as real cable, pipe or drain alignments. Road geometry comes from OpenStreetMap and may be incomplete or out of date.</li>
        </ul>
      </Section>
    </div>
  )
}
