import { describe, expect, it } from 'vitest'
import { advance, createWorld } from '../engine/model'
import { History } from '../engine/history'
import { clearSnapshots, recordSnapshot, snapshotAt, snapshotRange, truncateSnapshots } from './snapshots'

describe('playback snapshots', () => {
  it('returns the latest snapshot at or before a time, independent of the live world', () => {
    clearSnapshots()
    const w = createWorld(Date.UTC(2026, 11, 10, 3))
    const times: number[] = []
    for (let i = 0; i < 5; i++) { advance(w, 120); recordSnapshot(w); times.push(w.t) }
    expect(snapshotRange()).toEqual([times[0], times[4]])
    expect(snapshotAt(times[2] + 1000)!.t).toBe(times[2])
    expect(snapshotAt(0)!.t).toBe(times[0])
    const snap = snapshotAt(times[1])!
    w.reservoir.volume = -1
    expect(snap.reservoir.volume).not.toBe(-1)
    truncateSnapshots(times[2])
    expect(snapshotRange()![1]).toBe(times[2])
  })
  it('history truncates samples after a time', () => {
    const h = new History(['k'], 10)
    for (let i = 1; i <= 6; i++) h.push(i, () => i)
    h.truncateAfter(4)
    expect(h.get('k').map((p) => p[0])).toEqual([1, 2, 3, 4])
    h.push(5, () => 50)
    expect(h.get('k').at(-1)).toEqual([5, 50])
  })
})
