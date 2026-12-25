/** Runs classroom experiments in small slices, so the page stays responsive while the model works. */
import { create } from 'zustand'
import { BASE_CONFIG, baselineOf, runExperiment, type ExperimentConfig, type RunResult } from '../engine/experiment'
import { SCENARIO_BY_ID } from '../learn/scenarios'
import { useLearn } from './learn'

export interface LabRun { id: number; label: string; result: RunResult }
export interface RunSet { base: RunResult; runs: LabRun[] }
export const MAX_RUNS = 4

interface LabState {
  job: { for: string; progress: number } | null
  predictions: Record<string, number>
  results: Record<string, RunSet>
  /** Student's own experiment. */
  config: ExperimentConfig
  custom: RunSet | null
  setPrediction: (id: string, option: number) => void
  setConfig: (c: Partial<ExperimentConfig>) => void
  runScenario: (id: string) => Promise<void>
  runCustom: (label: string) => Promise<void>
  removeRun: (id: number) => void
  clearCustom: () => void
  clearScenario: (id: string) => void
  cancel: () => void
}

const baselines = new Map<string, RunResult>()
const clockKey = (c: ExperimentConfig) => `${c.startHour}/${c.hours}`
let token = 0
let runSeq = 0

/** Runs the ordinary day (once per clock setting) and then each config. Returns null if cancelled. */
async function runAll(configs: ExperimentConfig[], onProgress: (p: number) => void): Promise<{ base: RunResult; results: RunResult[] } | null> {
  const mine = ++token
  const key = clockKey(configs[0])
  const queue = baselines.has(key) ? configs : [baselineOf(configs[0]), ...configs]
  const out: RunResult[] = []
  for (let i = 0; i < queue.length; i++) {
    const gen = runExperiment(queue[i])
    let result: RunResult | null = null
    while (!result) {
      // hidden tabs only get about one timer a second, so they work in longer slices
      const until = performance.now() + (document.hidden ? 300 : 24)
      let p = 0
      while (performance.now() < until) {
        const r = gen.next()
        if (r.done) { result = r.value; p = 1; break }
        p = r.value
      }
      onProgress((i + p) / queue.length)
      await new Promise((r) => setTimeout(r, 0))
      if (mine !== token) return null
    }
    out.push(result)
  }
  if (queue !== configs) baselines.set(key, out.shift()!)
  return { base: baselines.get(key)!, results: out }
}

export const useLab = create<LabState>((set, get) => {
  const run = async (what: string, configs: ExperimentConfig[]) => {
    set({ job: { for: what, progress: 0 } })
    const r = await runAll(configs, (progress) => set({ job: { for: what, progress } }))
    if (r) set({ job: null })
    return r
  }
  return {
    job: null, predictions: {}, results: {}, config: { ...BASE_CONFIG, rain: { ...BASE_CONFIG.rain, on: true } }, custom: null,
    setPrediction: (id, option) => set({ predictions: { ...get().predictions, [id]: option } }),
    setConfig: (c) => set({ config: { ...get().config, ...c } }),
    runScenario: async (id) => {
      const s = SCENARIO_BY_ID.get(id)!
      const r = await run(id, s.runs.map((x) => x.config))
      if (!r) return
      set({ results: { ...get().results, [id]: { base: r.base, runs: r.results.map((result, i) => ({ id: ++runSeq, label: s.runs[i].label, result })) } } })
      useLearn.getState().ranScenario(id, get().predictions[id] === s.predict.answer(r.results, r.base))
    },
    runCustom: async (label) => {
      const r = await run('custom', [structuredClone(get().config)])
      if (r) set({ custom: { base: r.base, runs: [...(get().custom?.runs ?? []), { id: ++runSeq, label, result: r.results[0] }].slice(-MAX_RUNS) } })
    },
    removeRun: (id) => {
      const c = get().custom
      if (!c) return
      const runs = c.runs.filter((r) => r.id !== id)
      set({ custom: runs.length ? { ...c, runs } : null })
    },
    clearCustom: () => set({ custom: null }),
    clearScenario: (id) => {
      const { [id]: _r, ...results } = get().results
      const { [id]: _p, ...predictions } = get().predictions
      set({ results, predictions })
    },
    cancel: () => { token++; set({ job: null }) },
  }
})
