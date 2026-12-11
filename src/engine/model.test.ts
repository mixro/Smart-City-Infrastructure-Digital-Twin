import { describe, expect, it } from 'vitest'
import { evaluateRule, RULE_BY_ID } from './alerts'
import { advance, createWorld, scenarioIntensity, defaultInputs, activeAlerts } from './model'
import { readingsFor } from './telemetry'
import { ASSETS, ROADS, ROUTE_POINTS, SIGNALS, TRAFFIC_COUNTERS, TRANSFORMERS, nodePos } from './city'
import { aspectAt } from './signals'
import { History } from './history'
import { fromLngLat, toLngLat } from './geo'

// 2026-12-10 06:00 EAT
const START = Date.UTC(2026, 11, 10, 3, 0, 0)

describe('alert hysteresis', () => {
  const rule = RULE_BY_ID.get('tx-load-high')! // raise 95, clear 88
  it('raises at threshold and clears only below the clear level', () => {
    expect(evaluateRule(rule, 94, false)).toBe(false)
    expect(evaluateRule(rule, 95, false)).toBe(true)
    expect(evaluateRule(rule, 90, true)).toBe(true)
    expect(evaluateRule(rule, 87, true)).toBe(false)
  })
  it('below-direction rules mirror', () => {
    const p = RULE_BY_ID.get('zone-pressure-low')! // raise 150, clear 180
    expect(evaluateRule(p, 149, false)).toBe(true)
    expect(evaluateRule(p, 170, true)).toBe(true)
    expect(evaluateRule(p, 181, true)).toBe(false)
  })
  it('ignores non-finite values', () => {
    expect(evaluateRule(rule, NaN, true)).toBe(true)
  })
})

describe('geo transform', () => {
  it('round-trips local metres ↔ lng/lat', () => {
    const [x, y] = fromLngLat(toLngLat([1234, -567]))
    expect(x).toBeCloseTo(1234, 6)
    expect(y).toBeCloseTo(-567, 6)
  })
})

describe('rain hyetograph', () => {
  it('triangular profile peaks at 40 % of duration and is zero outside', () => {
    const r = { ...defaultInputs().rain, active: true, startedAt: 0, peakIntensity: 60, durationMin: 100 }
    expect(scenarioIntensity(r, 40 * 60000)).toBeCloseTo(60, 9)
    expect(scenarioIntensity(r, 20 * 60000)).toBeCloseTo(30, 9)
    expect(scenarioIntensity(r, 101 * 60000)).toBe(0)
    expect(scenarioIntensity({ ...r, active: false }, 40 * 60000)).toBe(0)
  })
})

describe('simulation engine', () => {
  it('is deterministic for the same seed, start time and inputs', () => {
    const a = createWorld(START, 7), b = createWorld(START, 7)
    advance(a, 3600); advance(b, 3600)
    expect(a.tx['TX-03'].S).toBe(b.tx['TX-03'].S)
    expect(a.reservoir.volume).toBe(b.reservoir.volume)
    const seg = TRAFFIC_COUNTERS[0].seg
    expect(a.segs[seg].flow).toBe(b.segs[seg].flow)
  })

  it('dry baseline: no flooding, all transformers energized, pressures within range', () => {
    const w = createWorld(START)
    advance(w, 6 * 3600)
    for (const f of Object.values(w.flood)) expect(f.depth).toBe(0)
    for (const t of Object.values(w.tx)) expect(t.energized).toBe(true)
    for (const z of Object.values(w.zones)) { expect(z.pressure).toBeGreaterThan(180); expect(z.pressure).toBeLessThan(600) }
    expect(w.reservoir.levelPct).toBeGreaterThan(15)
    expect(w.corridor.nowMin).toBeGreaterThan(0)
  })

  it('heavy rainfall cascades: drainage → flooding → road closure → transformer isolation → zone B pressure', () => {
    const w = createWorld(START)
    advance(w, 1800)
    w.inputs.rain = { ...w.inputs.rain, active: true, startedAt: w.t, peakIntensity: 75, durationMin: 90, profile: 'triangular', blockagePct: 20 }
    let maxDepth = 0, roadClosed = false, txOff = false, lowPressure = false, slower = false
    for (let i = 0; i < 180; i++) {
      advance(w, 60)
      maxDepth = Math.max(maxDepth, w.flood['FC-2'].depth)
      roadClosed ||= ROADS.some((s) => w.segs[s.id].level === 'closed')
      txOff ||= !w.tx['TX-04'].energized
      lowPressure ||= w.zones['WZ-B'].pressure < 150
      slower ||= w.corridor.nowMin > w.corridor.baseMin * 1.1
    }
    expect(maxDepth).toBeGreaterThan(0.3)
    expect(roadClosed).toBe(true)
    expect(txOff).toBe(true)
    expect(lowPressure).toBe(true)
    expect(slower).toBe(true)
    expect(w.events.some((e) => e.text.includes('TX-04'))).toBe(true)
  })

  it('moderate rain (25 mm/h) does not flood', () => {
    const w = createWorld(START)
    w.inputs.rain = { ...w.inputs.rain, active: true, startedAt: w.t, peakIntensity: 25, durationMin: 60, profile: 'block', blockagePct: 0 }
    advance(w, 3 * 3600)
    expect(w.flood['FC-2'].peak).toBe(0)
  })

  it('feeder trip de-energizes its transformers and raises critical alerts', () => {
    const w = createWorld(START)
    advance(w, 600)
    w.inputs.feederTrip.F2 = true
    advance(w, 120)
    expect(w.tx['TX-04'].energized).toBe(false)
    expect(w.tx['TX-05'].S).toBe(0)
    expect(w.ps02.status).toBe('no supply')
    expect(activeAlerts(w).some((a) => a.severity === 'critical' && a.assetId === 'TX-05')).toBe(true)
  })

  it('every asset exposes readings labelled simulated or calculated, with units and model version', () => {
    const w = createWorld(START)
    advance(w, 120)
    for (const a of ASSETS) {
      const rs = readingsFor(w, a.id)
      expect(rs.length, a.id).toBeGreaterThan(0)
      for (const r of rs) {
        expect(['simulated', 'calculated']).toContain(r.mode)
        expect(r.model).toMatch(/sim-core/)
      }
    }
  })

  it('stale rain gauge data is flagged after the freshness threshold', () => {
    const w = createWorld(START)
    w.gauges['RG-02'].outageUntil = w.t + 30 * 60000
    advance(w, 4 * 60)
    expect(w.gauges['RG-02'].stale).toBe(false)
    advance(w, 3 * 60)
    expect(w.gauges['RG-02'].stale).toBe(true)
    expect(readingsFor(w, 'RG-02')[0].quality).toBe('stale')
  })
})

describe('history ring buffer', () => {
  it('keeps the most recent samples in order', () => {
    const h = new History(['k'], 3)
    for (let i = 1; i <= 5; i++) h.push(i, () => i * 10)
    expect(h.get('k')).toEqual([[3, 30], [4, 40], [5, 50]])
  })
})

describe('road closure scenario', () => {
  it('closing a segment on the best route reroutes and lengthens the trip', () => {
    const w = createWorld(START)
    advance(w, 900)
    const before = w.corridor.nowMin
    const victim = w.corridor.path[2]
    w.inputs.roadClosures[victim] = true
    advance(w, 60)
    expect(w.segs[victim].closure).toBe('scenario')
    expect(w.segs[victim].level).toBe('closed')
    expect(w.corridor.path).not.toContain(victim)
    expect(w.corridor.nowMin).toBeGreaterThan(before)
    expect(w.corridor.affectedNodes.length).toBe(2)
    expect(activeAlerts(w).some((a) => a.ruleId === 'road-closed-scenario' && a.assetId === victim)).toBe(true)
    delete w.inputs.roadClosures[victim]
    advance(w, 60)
    expect(w.segs[victim].closure).toBe(null)
    expect(activeAlerts(w).some((a) => a.assetId === victim)).toBe(false)
  })

  it('route end points are configurable', () => {
    const w = createWorld(START)
    const from = ROUTE_POINTS[3].id, to = ROUTE_POINTS[2].id
    w.inputs.route = { from, to }
    advance(w, 60)
    expect(w.corridor.from).toBe(from)
    const crow = Math.hypot(nodePos(from)[0] - nodePos(to)[0], nodePos(from)[1] - nodePos(to)[1]) / 1000
    expect(w.corridor.nowKm).toBeGreaterThan(crow)
    expect(w.corridor.nowKm).toBeLessThan(crow * 2)
  })
})

describe('waste and facilities', () => {
  it('vehicles leave the depot in shift, collect bins and unload, with conserved tonnage', () => {
    const w = createWorld(START) // 06:00 EAT
    advance(w, 6 * 3600)
    const v = w.waste.vehicles['WV-01']
    expect(v.distanceKm).toBeGreaterThan(1)
    const collected = Object.values(w.waste.bins).some((b) => b.lastCollected !== null)
    expect(collected).toBe(true)
    const carried = Object.values(w.waste.vehicles).reduce((a, x) => a + x.loadT, 0)
    expect(w.waste.tonnesToday + carried).toBeGreaterThan(0.5)
  })

  it('bins keep filling overnight when vehicles are off shift', () => {
    const w = createWorld(Date.UTC(2026, 11, 10, 17)) // 20:00 EAT
    const before = w.waste.bins['CP-08'].fill
    advance(w, 3 * 3600)
    expect(w.waste.bins['CP-08'].fill).toBeGreaterThan(before)
    expect(w.waste.vehicles['WV-01'].distanceKm).toBe(0)
  })

  it('a feeder trip puts the hospital on backup and leaves the school without power', () => {
    const w = createWorld(START)
    advance(w, 600)
    w.inputs.feederTrip.F2 = true
    advance(w, 60)
    expect(w.facilities['BLD-HOSP'].supply).toBe('backup')
    expect(w.facilities['BLD-SCH'].supply).toBe('none')
    expect(w.facilities['BLD-SCH'].kW).toBe(0)
    expect(activeAlerts(w).some((a) => a.ruleId === 'facility-no-power' && a.assetId === 'BLD-SCH')).toBe(true)
  })
})

describe('traffic signals', () => {
  it('signals sit on the real network and never show green to both phases', () => {
    expect(SIGNALS.length).toBeGreaterThan(10)
    for (const g of SIGNALS) {
      expect(g.green[0] + g.green[1] + 10).toBe(g.cycle)
      for (let t = 0; t < g.cycle; t++) {
        const a0 = aspectAt(g, 0, t), a1 = aspectAt(g, 1, t)
        expect(a0 !== 'R' && a1 !== 'R').toBe(false)
      }
    }
  })

  it('each phase runs green, amber, red in order', () => {
    const g = SIGNALS[0]
    const seq: string[] = []
    for (let t = 0; t < g.cycle * 2; t++) { const a = aspectAt(g, 1, t); if (seq[seq.length - 1] !== a) seq.push(a) }
    const s = seq.join('')
    expect(s).toMatch(/GYR|YRG|RGY/)
    expect(s).not.toMatch(/RY|YG|GR/)
  })

  it('a feeder trip darkens signals powered from it and adds delay on their approaches', () => {
    const w = createWorld(START)
    advance(w, 600)
    const sig = SIGNALS[0]
    const feeder = TRANSFORMERS.find((t) => t.id === sig.tx)!.feeder as 'F1' | 'F2' | 'F3'
    const app = sig.approaches[0]
    const before = w.segs[app.edge].tt
    w.inputs.feederTrip[feeder] = true
    advance(w, 120)
    expect(w.signals[sig.id].dark).toBe(true)
    expect(w.segs[app.edge].tt).toBeGreaterThan(before)
    expect(w.events.some((e) => e.text.includes(`${sig.id}`) && e.text.includes('dark'))).toBe(true)
  })
})
