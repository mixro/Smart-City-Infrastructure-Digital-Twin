import { beforeEach, describe, expect, it } from 'vitest'
import { ASSET_BY_ID } from '../engine/city'
import { advance } from '../engine/model'
import { useGuide } from '../store/guide'
import { useSim } from '../store/sim'
import { ACTIVITIES } from './activities'
import { GLOSSARY } from './glossary'
import { LESSON_BY_ID } from './lessons'

const sim = () => useSim.getState()
const step = () => useGuide.getState().step
const run = (min: number) => { advance(sim().world, min * 60); sim().bump() }

describe('guided tasks', () => {
  beforeEach(() => { useGuide.getState().stop(); sim().reset() })

  it('belong to real lessons and start with the first step open', () => {
    for (const a of ACTIVITIES) {
      expect(LESSON_BY_ID.has(a.lesson)).toBe(true)
      useGuide.getState().start(a.id)
      expect(step(), a.id).toBe(0)
    }
    for (const t of GLOSSARY) if (t.lesson) expect(LESSON_BY_ID.has(t.lesson), t.term).toBe(true)
  })

  it('tick off each step of the feeder task as it is done', () => {
    expect(ASSET_BY_ID.has('SS-01')).toBe(true)
    useGuide.getState().start('trip-a-feeder')
    sim().setPage('electrical'); sim().select({ kind: 'asset', id: 'SS-01' })
    expect(step()).toBe(1)
    sim().setFeederTrip('F2', true); run(1)
    expect(step()).toBe(2)
    sim().setPage('water'); sim().select({ kind: 'asset', id: 'PS-02' })
    expect(sim().world.ps02.running).toBe(false)
    expect(step()).toBe(3)
    sim().setFeederTrip('F2', false)
    expect(step()).toBe(4)
  })

  it('can be finished with the default storm settings', () => {
    useGuide.getState().start('follow-the-storm')
    sim().startRain({ peakIntensity: 70, durationMin: 90, profile: 'triangular', blockagePct: 20 })
    for (let i = 0; i < 24 && step() < 3; i++) run(5)
    expect(step()).toBe(3)
    sim().select({ kind: 'asset', id: 'BLD-HOSP' })
    expect(step()).toBe(4)
  })
})
