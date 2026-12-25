import { describe, expect, it } from 'vitest'
import { advance, createWorld } from './model'

const START = Date.UTC(2026, 0, 12, 4)

describe('comparing two runs', () => {
  it('uses the same random sequence with and without rain, so differences come from the rain alone', () => {
    const dry = createWorld(START), wet = createWorld(START)
    wet.inputs.rain = { active: true, startedAt: START, peakIntensity: 20, durationMin: 30, profile: 'block', blockagePct: 0 }
    advance(dry, 1800); advance(wet, 1800)
    expect(wet.seed).toBe(dry.seed)
    expect(wet.substation.freq).toBe(dry.substation.freq)
    expect(wet.reaches['D1-M'].q).toBeGreaterThan(dry.reaches['D1-M'].q)
  })
  it('keeps the sequence through outages, pump faults and road closures', () => {
    const a = createWorld(START), b = createWorld(START)
    b.inputs.feederTrip = { F1: true, F2: true, F3: true }
    b.inputs.pumpFault = { 'PS-01': true, 'PS-02': true }
    b.inputs.roadClosures = { R0186: true }
    advance(a, 1800); advance(b, 1800)
    expect(b.seed).toBe(a.seed)
  })
})

describe('empty reservoir', () => {
  it('stops supply and pressure in every zone', () => {
    const w = createWorld(START)
    w.inputs.pumpFault['PS-01'] = true
    w.reservoir.volume = 20
    advance(w, 900)
    for (const z of Object.values(w.zones)) { expect(z.served).toBe(0); expect(z.pressure).toBe(0) }
    w.inputs.pumpFault['PS-01'] = false
    advance(w, 1800)
    expect(w.reservoir.volume).toBeGreaterThan(5)
    expect(w.zones['WZ-A'].pressure).toBeGreaterThan(150)
  })
})
