# Smart City Infrastructure Digital Twin

A frontend-only digital twin demonstration for a **Dar es Salaam reference zone**, built with React, TypeScript and Vite and deployed as a static site on Netlify.

> **Every value on this site is simulated.** The asset inventory, network layouts, ratings and capacities are invented sample data. Nothing is live, and nothing comes from TANESCO, DAWASA, TANROADS or any operator. Map geometry is real where open data exists (OpenStreetMap via Overture Maps): streets, building outlines, railways, parks, wetland, trees, streams, the substation and its two 132 kV lines, mapped traffic signals and named facilities. The Msimbazi River is traced from Sentinel-2 imagery. Cables, pipes, service zones, catchments and flood-prone stretches are modelled and routed along the real streets. The Sources page lists what is real and what is modelled for each layer.

## What it does

- **Operations-centre shell**: department navigation, simulation clock (EAT), play/pause/speed/reset, alarm counts, data-freshness strip and an event timeline.
- **Real street network**: 930 road segments of central Dar es Salaam (Kariakoo, Upanga, city centre) from OpenStreetMap, with road classes, names and one-way rules, styled by hierarchy like a web map.
- **Traffic signals**: 17 signalised junctions with fixed-time two-phase plans (green, amber 3 s, all-red 2 s). Vehicles keep left, follow the car ahead, queue at red and amber, and respect one-way streets. Signal delay (Webster) feeds the traffic model, and a signal goes dark (all-way stop) when its transformer loses power.
- **2D map (MapLibre GL)** over an OpenStreetMap basemap, north up, with true-to-scale streets and building outlines when zoomed in: streets coloured by modelled congestion, live signal heads, one-way arrows, animated vehicles, 11 kV feeders, water mains and stormwater channels with animated flow, flood-prone cells, service zones, catchments, and clickable asset markers. Layers can be toggled.
- **3D twin (Three.js / React Three Fiber)**: 11,600 buildings extruded from their real outlines (heights from mapped floor counts), railways and the SGR viaduct, parks, wetland and mapped trees, street and place names, a compass, sun position for the date and time, with night-time window lighting, street ribbons, signal poles with live lamps, channels with rising water, flood water planes, reservoir level, spinning pumps, energised/de-energised transformers, streetlights that go dark during outages, moving vehicles and rain.
- **Asset panel**: status, condition, data mode, source, schematic location, live telemetry with unit, timestamp, data mode (SIM/CALC), quality and formula, trend chart, engineering attributes, related assets, alarms.
- **Department dashboards**: electrical, water, drainage, transport, environment, waste, and buildings & facilities trends and asset tables.
- **Incidents and work orders** with workflow and audit timeline, **time playback** of recorded states, and **PDF reports**.
- **Simulation center**: seven guided scenarios (predict, run, compare, discuss, write a PDF lab report) and an experiment builder that compares up to four runs with an ordinary day. Runs use a fixed start, seed and random sequence, so the same settings always give the same result and differences come only from what was changed (`src/engine/experiment.ts`).
- **Live city controls** (opened from the simulation center): heavy rainfall cross-department scenario with a live cascade tracker and report export (Markdown, CSV, print), feeder outage, pump failure, road closure with route comparison, and traffic demand controls.
- **Learning center**: the opening page. Thirteen short lessons in six modules (foundations, drainage, electricity, water, transport, operations) with worked examples, calculators that use the same functions as the engine, live readings from the twin, and a quiz. Progress is kept in the browser. Guided tasks lead students through the live city and tick off each step as they do it. A glossary and a teacher page with six session plans and shareable links are included. Every lesson and scenario has its own link (`#/learn/<lesson>`, `#/simulate/<scenario>`).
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
  learn/         course content, lesson calculators (+ tests)
  components/    UI: learning center, simulation center, map, 3D twin, panels, dashboards, sim lab, timeline
```

## Map data

The files in `src/data/` are static extracts (`roads`, `buildings`, `utilities`, `context`) and modelled equipment positions on clear roadside ground (`placements`), rebuilt with the scripts in `scripts/mapdata/`:

```bash
pip install pyarrow shapely
python3 scripts/mapdata/fetch_overture.py segment transportation /tmp/seg.geojson
python3 scripts/mapdata/fetch_overture.py building buildings /tmp/bld.geojson
python3 scripts/mapdata/build_network.py /tmp/seg.geojson /tmp/bld.geojson src/data
for t in "water base" "infrastructure base" "land base" "land_use base"; do set -- $t; python3 scripts/mapdata/fetch_overture.py $1 $2 /tmp/$1.geojson; done
python3 scripts/mapdata/build_utilities.py /tmp src/data
python3 scripts/mapdata/build_context.py /tmp src/data
python3 scripts/mapdata/place_assets.py /tmp/bld.geojson src/data
```

Data © OpenStreetMap contributors (ODbL), distributed by the Overture Maps Foundation.

## Branches

`main` is the deployed branch. Work happens on `development` and is merged into `main` when the build and tests pass.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 1 | Shell, 2D map + layers, 3D twin, asset panel, simulated telemetry, department dashboards, alarms and timeline, heavy rainfall scenario with report, feeder outage and pump failure | Done |
| 2 | Road closure and rerouting scenario: close roads on the map or 3D view, compare routes between named points against a no-closure baseline, affected intersections, barriers in 3D | Done |
| 3 | Time playback: click the timeline to view any recorded state (2-minute snapshots, about 6.5 h), step and play through it, return to live, or resume the live simulation from that moment | Done |
| 4 | Incidents and work orders: auto-created from critical alarms or reported from any asset, full status workflow with audit timeline, team assignment, work orders with priority/due time/findings/completion notes, separate authorised condition review, markers on the map and beacons in 3D | Done |
| 5 | PDF report export (jsPDF, generated in the browser): city infrastructure overview, heavy rainfall scenario and data-quality reports, each with period, scope, sources, data modes, methods, charts and SIMULATED marking on every page | Done |
| 6 | Waste module (bins filling over the day, demand-driven collection rounds on the road graph that slow or divert with congestion, closures and flooding, transfer station tonnage) and buildings & public facilities (hospital, school, market, office, terminal with power and water dependencies, backup generators, alarms), with map, 3D and dashboard views | Done |
| 7 | Learning center: course outline, lessons with calculators and quizzes, saved progress, links to every page, side menu grouped into The city, Learn, Operations | Done |
| 8 | Simulation center: off-screen experiment runner, seven guided scenarios with predictions, side-by-side charts and results, experiment builder, any scenario can be applied to the live city | Done |
| 9 | Teaching tools: guided tasks on the live city, student lab report (PDF), glossary, teacher page with session plans, links between lessons, scenarios and department pages | Done |

## Limitations

- Decision-support demonstration only. It issues no control commands.
- Hydraulic, drainage and traffic models are simplified and illustrative, not forecasts.
- Animated vehicles and flows visualise model outputs, not tracked vehicles or measured flow.
- Basemap tiles come from OpenFreeMap (fallback CARTO); data © OpenStreetMap contributors. If neither loads, the map runs in schematic-only mode.
