import { describe, expect, it } from 'vitest'
import { LABS, defaults, type LabId } from './labs'
import { LESSONS } from './lessons'
import { createWorld } from '../engine/model'
import { readingsFor } from '../engine/telemetry'

describe('course content', () => {
  it('has unique lesson ids that work in a link', () => {
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length)
    for (const l of LESSONS) expect(l.id).toMatch(/^[a-z0-9-]+$/)
  })
  it('has a valid, unambiguous answer to every question', () => {
    for (const l of LESSONS) for (const q of l.quiz) {
      expect(q.options[q.answer], `${l.id}: ${q.q}`).toBeTruthy()
      expect(new Set(q.options).size).toBe(q.options.length)
    }
  })
  it('only shows live readings that exist in the twin', () => {
    const w = createWorld(Date.UTC(2026, 0, 12, 4))
    w.counters = { 'TC-01': { flow: 1, speed: 1 }, 'TC-02': { flow: 1, speed: 1 } }
    for (const l of LESSONS) for (const b of l.blocks) if (b.k === 'live') for (const k of b.keys) {
      const [id, p] = k.split(':')
      expect(readingsFor(w, id).some((r) => r.param === p), `${l.id}: ${k}`).toBe(true)
    }
  })
})

describe('lesson calculators', () => {
  it('give finite results across every input range, apart from a tank that never empties', () => {
    for (const id of Object.keys(LABS) as LabId[]) {
      const lab = LABS[id]
      for (const i of lab.inputs) for (const x of [i.min, i.max]) {
        const v = { ...defaults(id), [i.key]: x }
        for (const o of lab.outputs(v)) expect(isFinite(o.value) || o.label === 'Time until empty', `${id} ${i.key}=${x} ${o.label}`).toBe(true)
        for (const [px, py] of lab.curve?.points(v) ?? []) expect(isFinite(px) && isFinite(py), `${id} ${i.key}=${x}`).toBe(true)
      }
    }
  })
  it('match the answers the "Try it" tasks and worked examples lead to', () => {
    const out = (id: LabId, v: object) => LABS[id].outputs({ ...defaults(id), ...v }).map((o) => o.value)
    expect(out('runoff', { C: 0.7, i: 40, A: 60 })[0]).toBeCloseTo(4.67, 2)
    expect(out('runoff', { C: 0.9 })[0] / out('runoff', { C: 0.2 })[0]).toBeCloseTo(4.5)
    expect(out('channel', { q: 13, block: 30 })[3]).toBe(0)
    expect(out('channel', { q: 13, block: 35 })[3]).toBeGreaterThan(0)
    expect(out('pump', { Q: 150, H: 50, eta: 72 })[0]).toBeCloseTo(102, 0)
    expect(out('tank', { level: 1800 / 42, in: 0, out: 100 })[2]).toBeCloseTo(5)
    expect(out('deadband', { band: 0 })[0]).toBeGreaterThan(3)
    expect(out('deadband', { band: 12 })[0]).toBe(1)
  })
})
