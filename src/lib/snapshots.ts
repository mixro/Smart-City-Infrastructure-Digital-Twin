/** Recorded world snapshots for time playback. Snapshots are deep copies; the live world is never modified by playback. */
import type { World } from '../engine/model'

export const SNAPSHOT_EVERY_S = 120
const MAX = 200 // ≈ 6.7 h at 2-minute spacing

let snaps: { t: number; w: World }[] = []

export function recordSnapshot(w: World) {
  snaps.push({ t: w.t, w: structuredClone(w) })
  if (snaps.length > MAX) snaps.splice(0, snaps.length - MAX)
}

/** Latest snapshot at or before t (or the earliest one). */
export function snapshotAt(t: number): World | null {
  if (!snaps.length) return null
  let lo = 0, hi = snaps.length - 1
  if (t <= snaps[0].t) return snaps[0].w
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (snaps[mid].t <= t) lo = mid; else hi = mid - 1 }
  return snaps[lo].w
}

export function snapshotRange(): [number, number] | null {
  return snaps.length ? [snaps[0].t, snaps[snaps.length - 1].t] : null
}

/** Drop snapshots after t (used when resuming the live simulation from a past state). */
export function truncateSnapshots(t: number) { snaps = snaps.filter((s) => s.t <= t) }
export function clearSnapshots() { snaps = [] }
