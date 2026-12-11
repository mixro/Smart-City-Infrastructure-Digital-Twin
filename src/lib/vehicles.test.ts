import { describe, expect, it } from 'vitest'
import { createWorld, advance } from '../engine/model'
import { ROAD_BY_ID, SIGNALS } from '../engine/city'
import { aspectAt } from '../engine/signals'
import { resetVehicles, signalClock, updateVehicles, vehicles } from './vehicles'

describe('vehicles and signals', () => {
  it('a vehicle approaching a red light stops at the stop line, then goes on green', () => {
    const w = createWorld(Date.UTC(2026, 11, 10, 3))
    advance(w, 300)
    const sig = SIGNALS.find((g) => g.approaches.some((a) => ROAD_BY_ID.get(a.edge)!.length > 80))!
    const app = sig.approaches.find((a) => ROAD_BY_ID.get(a.edge)!.length > 80)!
    // find a time when this approach has just turned red
    let t = 0
    while (!(aspectAt(sig, app.phase, t) === 'R' && aspectAt(sig, app.phase, t - 1) === 'Y')) t++
    resetVehicles()
    signalClock.t = t
    vehicles.push({ id: 1, seg: app.edge, forward: app.forward, s: app.stopS - 60, v: 8, k: 1, x: 0, y: 0, heading: 0, kind: 5, wait: 0, stopped: 0 })
    const v = vehicles[0]
    // run while the light stays red (no spawning: keep only our vehicle)
    const run = (secs: number) => { for (let i = 0; i < secs * 20; i++) { updateVehicles(w, 0.05 / 3.2, true); vehicles.splice(1) } }
    run(20)
    expect(aspectAt(sig, app.phase, signalClock.t)).toBe('R')
    expect(v.seg).toBe(app.edge)
    expect(v.s).toBeLessThanOrEqual(app.stopS + 0.01)
    expect(app.stopS - v.s).toBeLessThan(3)
    expect(v.v).toBeLessThan(0.3)
    // wait for green: the vehicle moves off
    while (aspectAt(sig, app.phase, signalClock.t) !== 'G') run(1)
    run(15)
    expect(v.seg !== app.edge || v.s > app.stopS).toBe(true)
  })
})
