# Smart City Infrastructure Digital Twin

A frontend-only digital twin demonstration for a **Dar es Salaam reference zone**, built with React, TypeScript and Vite and deployed as a static site on Netlify.

> **Every value on this site is simulated.** The asset inventory, network layouts, ratings and capacities are invented sample data. Nothing is live, and nothing comes from TANESCO, DAWASA, TANROADS or any operator. Geometry is schematic and does not follow real streets, cables, pipes or drains.

## What it does

- **Operations-centre shell**: department navigation, simulation clock (EAT), play/pause/speed/reset, alarm counts, data-freshness strip and an event timeline.
- **2D map (MapLibre GL)** over an OpenStreetMap basemap: roads coloured by modelled congestion, animated vehicles, 11 kV feeders, water mains and stormwater channels with animated flow, flood-prone cells, service zones, catchments, and clickable asset markers. Layers can be toggled.
- **3D twin (Three.js / React Three Fiber)**: procedural building massing with night-time window lighting, roads, channels with rising water, flood water planes, reservoir level, spinning pumps, energised/de-energised transformers, streetlights that go dark during outages, moving vehicles and rain.
- **Asset panel**: status, condition, data mode, source, schematic location, live telemetry with unit, timestamp, data mode (SIM/CALC), quality and formula, trend chart, engineering attributes, related assets, alarms.
- **Department dashboards**: electrical, water, drainage, transport, environment, waste, and buildings & facilities trends and asset tables.
- **Incidents and work orders** with workflow and audit timeline, **time playback** of recorded states, and **PDF reports**.
- **Simulation Lab**: heavy rainfall cross-department scenario with a live cascade tracker and report export (Markdown, CSV, print), feeder outage, pump failure, road closure with route comparison, and traffic demand controls.
- **Alarms**: threshold rules with hysteresis, acknowledgement, event log.

## Correlated simulation

One shared clock drives every department (`src/engine/model.ts`), so causes propagate:

```
rainfall → catchment runoff (rational method) → channel flow → overtopping → flood depth
   → road capacity loss → traffic diversion and longer trips
   → TX-04 isolated (flood at plinth) → booster PS-02 stops → zone B low pressure
                                      → hospital on backup generator, facility water degraded
   → waste vehicles slowed or rerouted by closed roads
```

The engine is deterministic for the same seed, start time, inputs and model version. Engineering calculations live in tested modules (`src/engine/engineering.ts`), not in UI components.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests (engineering calcs, alerts, scenario cascade)
npm run build      # production build into dist/
```

Requires Node 20 or newer (Node 22 recommended).

## Deploy to Netlify

`netlify.toml` already holds the build settings (`npm run build`, publish `dist`, SPA redirect).

**Option A, from GitHub (auto-deploys on every push):**
1. Log in to [Netlify](https://app.netlify.com) and choose **Add new site → Import an existing project**.
2. Pick **GitHub** and select this repository.
3. Netlify reads `netlify.toml`; leave the defaults and click **Deploy**.

**Option B, drag and drop:** run `npm run build` locally, then drag the `dist/` folder onto [app.netlify.com/drop](https://app.netlify.com/drop).

## Project structure

```
src/
  engine/        simulation engine, engineering calcs, alert rules, telemetry provenance (+ tests)
  store/         zustand store and the shared simulation loop
  lib/           GeoJSON builders, vehicle animation, scenario tracker, formatting, colours
  components/    UI: map, 3D twin, panels, dashboards, sim lab, timeline
```

## Phases

| Phase | Scope | Status |
|---|---|---|
| 1 | Shell, 2D map + layers, 3D twin, asset panel, simulated telemetry, department dashboards, alarms and timeline, heavy rainfall scenario with report, feeder outage and pump failure | Done |
| 2 | Road closure and rerouting scenario: close roads on the map or 3D view, compare routes between named points against a no-closure baseline, affected intersections, barriers in 3D | Done |
| 3 | Time playback: click the timeline to view any recorded state (2-minute snapshots, about 6.5 h), step and play through it, return to live, or resume the live simulation from that moment | Done |
| 4 | Incidents and work orders: auto-created from critical alarms or reported from any asset, full status workflow with audit timeline, team assignment, work orders with priority/due time/findings/completion notes, separate authorised condition review, markers on the map and beacons in 3D | Done |
| 5 | PDF report export (jsPDF, generated in the browser): city infrastructure overview, heavy rainfall scenario and data-quality reports, each with period, scope, sources, data modes, methods, charts and SIMULATED marking on every page | Done |
| 6 | Waste module (bins filling over the day, demand-driven collection rounds on the road graph that slow or divert with congestion, closures and flooding, transfer station tonnage) and buildings & public facilities (hospital, school, market, office, terminal with power and water dependencies, backup generators, alarms), with map, 3D and dashboard views | Done |

## Limitations

- Decision-support demonstration only. It issues no control commands.
- Hydraulic, drainage and traffic models are simplified and illustrative, not forecasts.
- Animated vehicles and flows visualise model outputs, not tracked vehicles or measured flow.
- Basemap tiles come from OpenFreeMap (fallback CARTO); data © OpenStreetMap contributors. If neither loads, the map runs in schematic-only mode.
