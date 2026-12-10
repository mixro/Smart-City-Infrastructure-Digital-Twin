/** Deterministic PRNG (mulberry32). State is a plain number so it can live in the world snapshot. */
export function nextRandom(state: { seed: number }): number {
  let t = (state.seed = (state.seed + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** Standard normal sample via Box-Muller using the deterministic PRNG. */
export function nextGaussian(state: { seed: number }): number {
  const u = Math.max(1e-12, nextRandom(state))
  const v = nextRandom(state)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v)
}

/** Stateless hash-based random in [0,1) for static procedural content (e.g. building heights). */
export function hashRandom(i: number, salt = 0): number {
  let h = (i * 374761393 + salt * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
