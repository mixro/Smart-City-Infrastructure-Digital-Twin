/** Fixed-size ring buffers of sampled telemetry, one per key. Kept outside React state for performance. */
export class History {
  readonly capacity: number
  readonly times: Float64Array
  readonly series = new Map<string, Float32Array>()
  head = 0
  count = 0

  constructor(keys: string[], capacity = 720) {
    this.capacity = capacity
    this.times = new Float64Array(capacity)
    for (const k of keys) this.series.set(k, new Float32Array(capacity).fill(NaN))
  }

  push(t: number, get: (key: string) => number | null) {
    this.times[this.head] = t
    for (const [k, arr] of this.series) { const v = get(k); arr[this.head] = v == null ? NaN : v }
    this.head = (this.head + 1) % this.capacity
    this.count = Math.min(this.capacity, this.count + 1)
  }

  /** Ordered [time, value] pairs, oldest first. */
  get(key: string, last = this.count): [number, number][] {
    const arr = this.series.get(key)
    if (!arr) return []
    const n = Math.min(last, this.count)
    const out: [number, number][] = []
    for (let i = n; i > 0; i--) {
      const idx = (this.head - i + this.capacity) % this.capacity
      out.push([this.times[idx], arr[idx]])
    }
    return out
  }

  /** Remove samples newer than t (used when rewinding the live simulation). */
  truncateAfter(t: number) {
    while (this.count > 0) {
      const idx = (this.head - 1 + this.capacity) % this.capacity
      if (this.times[idx] <= t) break
      this.head = idx
      this.count--
    }
  }

  clear() { this.head = 0; this.count = 0 }
}
