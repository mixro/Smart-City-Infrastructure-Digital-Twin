import { describe, expect, it } from 'vitest'
import * as E from './engineering'

describe('electrical', () => {
  it('three-phase apparent power S = √3·V·I', () => {
    expect(E.apparentPower3ph(415, 100)).toBeCloseTo(71880.3, 0)
  })
  it('active power applies power factor', () => {
    expect(E.activePower3ph(11000, 50, 0.9)).toBeCloseTo(Math.sqrt(3) * 11000 * 50 * 0.9, 6)
  })
  it('line current inverts apparent power', () => {
    const s = E.apparentPower3ph(415, 876)
    expect(E.lineCurrent3ph(s, 415)).toBeCloseTo(876, 6)
    expect(E.lineCurrent3ph(1000, 0)).toBe(0)
  })
  it('reactive power from S and P', () => {
    expect(E.reactivePower(500, 400)).toBeCloseTo(300, 9)
  })
  it('transformer loading %', () => {
    expect(E.transformerLoadingPct(315, 630)).toBe(50)
    expect(Number.isNaN(E.transformerLoadingPct(10, 0))).toBe(true)
  })
  it('energy integrates power over time', () => {
    expect(E.energyKWh(120, 1800)).toBe(60)
  })
  it('top-oil rise equals rated rise at rated load and grows with load', () => {
    expect(E.topOilRise(1)).toBeCloseTo(55, 9)
    expect(E.topOilRise(1.2)).toBeGreaterThan(55)
    expect(E.topOilRise(0)).toBeLessThan(55)
  })
  it('first-order lag reaches ~63 % after one time constant', () => {
    expect(E.firstOrder(0, 100, 10, 10)).toBeCloseTo(63.21, 1)
    expect(E.firstOrder(5, 9, 1, 0)).toBe(9)
  })
})

describe('water', () => {
  it('pump power P = ρgQH/η', () => {
    // 0.15 m³/s at 46 m and 72 % → 94.0 kW
    expect(E.pumpPowerKW(0.15, 46, 0.72)).toBeCloseTo(94.01, 1)
    expect(E.pumpPowerKW(0.1, 10, 0)).toBe(0)
  })
  it('specific energy kWh/m³', () => {
    expect(E.energyPerM3(36, 0.01)).toBeCloseTo(1, 9)
    expect(E.energyPerM3(36, 0)).toBe(0)
  })
  it('head to pressure: 10 m ≈ 98.1 kPa', () => {
    expect(E.headToKPa(10)).toBeCloseTo(98.1, 6)
  })
})

describe('drainage', () => {
  it('rational method Q = CiA/360', () => {
    expect(E.rationalRunoff(0.8, 50, 90)).toBeCloseTo(10, 9)
  })
  it('channel depth follows Q^0.6 and caps at full depth', () => {
    expect(E.channelDepth(10, 10, 2)).toBe(2)
    expect(E.channelDepth(20, 10, 2)).toBe(2)
    expect(E.channelDepth(5, 10, 2)).toBeCloseTo(2 * Math.pow(0.5, 0.6), 9)
    expect(E.channelDepth(0, 10, 2)).toBe(0)
  })
})

describe('traffic', () => {
  it('BPR at v/c = 1 adds 15 %', () => {
    expect(E.bprTravelTime(10, 1000, 1000)).toBeCloseTo(11.5, 9)
    expect(E.bprTravelTime(10, 0, 1000)).toBe(10)
    expect(E.bprTravelTime(10, 10, 0)).toBe(Infinity)
  })
  it('congestion categories', () => {
    expect(E.congestionLevel(0.3)).toBe('free')
    expect(E.congestionLevel(0.7)).toBe('moderate')
    expect(E.congestionLevel(0.9)).toBe('heavy')
    expect(E.congestionLevel(1.2)).toBe('severe')
    expect(E.congestionLevel(0.1, true)).toBe('closed')
  })
  it('flood capacity factor', () => {
    expect(E.floodCapacityFactor(0.05)).toBe(1)
    expect(E.floodCapacityFactor(0.2)).toBeCloseTo(0.6, 9)
    expect(E.floodCapacityFactor(0.3)).toBe(0)
  })
  it('rain capacity factor floors at 80 %', () => {
    expect(E.rainCapacityFactor(0)).toBe(1)
    expect(E.rainCapacityFactor(40)).toBeCloseTo(0.9, 9)
    expect(E.rainCapacityFactor(500)).toBe(0.8)
  })
})

describe('shortest path', () => {
  const edges = [
    { id: 'ab', a: 'A', b: 'B' }, { id: 'bc', a: 'B', b: 'C' }, { id: 'ac', a: 'A', b: 'C' },
  ]
  it('picks the cheaper route and reroutes around closures', () => {
    const w: Record<string, number> = { ab: 1, bc: 1, ac: 5 }
    expect(E.shortestPath(edges, 'A', 'C', (e) => w[e])).toEqual({ cost: 2, edges: ['ab', 'bc'] })
    w.bc = Infinity
    expect(E.shortestPath(edges, 'A', 'C', (e) => w[e])).toEqual({ cost: 5, edges: ['ac'] })
    w.ac = Infinity
    expect(E.shortestPath(edges, 'A', 'C', (e) => w[e]).cost).toBe(Infinity)
  })
})

describe('signal delay', () => {
  it('Webster uniform delay matches the closed form and grows with saturation', () => {
    // C = 90 s, g = 45 s, x = 0.5: 0.5·90·0.25 / (1 − 0.25) = 15 s
    expect(E.websterDelay(90, 45, 0.5)).toBeCloseTo(15, 6)
    expect(E.websterDelay(90, 45, 0.9)).toBeGreaterThan(E.websterDelay(90, 45, 0.5))
    expect(E.websterDelay(90, 70, 0.5)).toBeLessThan(E.websterDelay(90, 30, 0.5))
  })
  it('shortest path respects one-way streets and falls back when none is possible', () => {
    const edges = [{ id: 'ab', a: 'A', b: 'B', oneway: true }, { id: 'bc', a: 'B', b: 'C' }, { id: 'ca', a: 'C', b: 'A' }]
    expect(E.shortestPath(edges, 'B', 'A', () => 1).edges).toEqual(['bc', 'ca'])
    expect(E.shortestPath(edges, 'A', 'B', () => 1).edges).toEqual(['ab'])
    const only = [{ id: 'ab', a: 'A', b: 'B', oneway: true }]
    expect(E.shortestPath(only, 'B', 'A', () => 1).edges).toEqual(['ab'])
  })
})
