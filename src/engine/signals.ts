/** Fixed-time signal phase calculation. Pure functions of time, so the map, 3D view and vehicles agree. */
import { ALL_RED_S, AMBER_S, type SignalDef } from './city'

export type Aspect = 'G' | 'Y' | 'R' | 'off'

/** Aspect shown to a phase at time tSec (seconds). Dark controllers show 'off'. */
export function aspectAt(sig: SignalDef, phase: 0 | 1, tSec: number, dark = false): Aspect {
  if (dark) return 'off'
  const [g0, g1] = sig.green
  const u = (((tSec + sig.offset) % sig.cycle) + sig.cycle) % sig.cycle
  const p1Start = g0 + AMBER_S + ALL_RED_S
  if (phase === 0) return u < g0 ? 'G' : u < g0 + AMBER_S ? 'Y' : 'R'
  return u >= p1Start && u < p1Start + g1 ? 'G' : u >= p1Start + g1 && u < p1Start + g1 + AMBER_S ? 'Y' : 'R'
}

/** Seconds until the aspect of a phase next changes. */
export function secondsToChange(sig: SignalDef, phase: 0 | 1, tSec: number): number {
  const now = aspectAt(sig, phase, tSec)
  for (let d = 1; d <= sig.cycle; d++) if (aspectAt(sig, phase, tSec + d) !== now) return d
  return sig.cycle
}
