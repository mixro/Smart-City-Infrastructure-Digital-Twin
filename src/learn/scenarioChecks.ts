/** Shared by the scenario tests: runs each guided scenario and checks that its story matches the model. */
import { describe, expect, it } from 'vitest'
import { ROAD_BY_ID } from '../engine/city'
import { METRIC_KEYS, baselineOf, runNow, type RunResult } from '../engine/experiment'
import { LESSON_BY_ID } from './lessons'
import { SCENARIOS } from './scenarios'

type Check = (r: RunResult[], base: RunResult) => void
/** Facts stated in the explanations. */
const STORY: Record<string, [answer: number, check: Check]> = {
  'morning-storm': [1, ([a]) => { expect(a.metrics.txOut).toBe(1); expect(a.metrics.minPressureB).toBeLessThan(150) }],
  'blocked-drains': [2, ([a, b, c]) => { expect(a.metrics.peakFill).toBeGreaterThan(80); expect(b.metrics.peakFill).toBeLessThan(110); expect(b.metrics.floodMin).toBe(0); expect(c.metrics.floodMin).toBeGreaterThan(0) }],
  'evening-blackout': [1, ([a]) => { expect(a.metrics.minReservoir).toBeGreaterThan(20); expect(a.metrics.waterShortM3).toBe(0) }],
  'pump-failure': [2, ([a, b]) => { expect(a.metrics.lowPressureMin).toBe(0); expect(b.metrics.lowPressureMin).toBeGreaterThan(30) }],
  'rush-hour-growth': [1, ([a, b], base) => {
    expect(base.metrics.meanSpeed).toBeCloseTo(37, 0)
    expect(a.metrics.meanSpeed - b.metrics.meanSpeed).toBeGreaterThan(base.metrics.meanSpeed - a.metrics.meanSpeed)
  }],
  'critical-road': [1, ([a], base) => { expect(a.metrics.maxTrip - base.metrics.maxTrip).toBeLessThan(0.5) }],
  'double-trouble': [1, ([a, , c]) => { expect(c.metrics.txOut).toBeGreaterThan(a.metrics.txOut); expect(c.metrics.alarms).toBeGreaterThan(a.metrics.alarms) }],
}

export function describeScenarios(part: number, parts: number) {
  describe(`guided scenarios, part ${part + 1}`, () => {
    for (const s of SCENARIOS.filter((_, i) => i % parts === part)) {
      it(`${s.id}: prediction and explanation match the model`, () => {
        expect(LESSON_BY_ID.has(s.lesson)).toBe(true)
        for (const r of s.runs) for (const id of r.config.closedRoads) expect(ROAD_BY_ID.has(id)).toBe(true)
        const base = runNow(baselineOf(s.runs[0].config))
        const runs = s.runs.map((r) => runNow(r.config))
        const [answer, check] = STORY[s.id]
        expect(s.predict.answer(runs, base)).toBe(answer)
        check(runs, base)
        for (const r of runs) expect(METRIC_KEYS.some((k) => r.metrics[k] !== base.metrics[k])).toBe(true)
      })
    }
  })
}
