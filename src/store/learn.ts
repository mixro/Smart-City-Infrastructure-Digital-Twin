/** Learning progress, kept in this browser only (localStorage). No account, nothing is sent anywhere. */
import { create } from 'zustand'

const KEY = 'sc-learn'

export interface LessonProgress { done: boolean; /** Questions answered right at the first try. */ score: number; total: number }
interface Saved {
  lessons: Record<string, LessonProgress>
  last: string | null
  /** Scenarios run to the end, and whether the prediction was right. */
  scenarios: Record<string, { correct: boolean }>
}

function load(): Saved {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? '') as Partial<Saved>
    if (s && typeof s === 'object') return { lessons: s.lessons ?? {}, last: s.last ?? null, scenarios: s.scenarios ?? {} }
  } catch { /* first visit or storage blocked */ }
  return { lessons: {}, last: null, scenarios: {} }
}

interface LearnState extends Saved {
  opened: (lessonId: string) => void
  complete: (lessonId: string, score: number, total: number) => void
  ranScenario: (id: string, correct: boolean) => void
  resetProgress: () => void
}

export const useLearn = create<LearnState>((set, get) => {
  const save = (s: Partial<Saved>) => {
    set(s)
    try { window.localStorage.setItem(KEY, JSON.stringify({ lessons: get().lessons, last: get().last, scenarios: get().scenarios })) } catch { /* storage blocked */ }
  }
  return {
    ...load(),
    opened: (last) => save({ last }),
    // a repeated quiz never lowers an earlier score
    complete: (id, score, total) => save({ lessons: { ...get().lessons, [id]: { done: true, score: Math.max(score, get().lessons[id]?.score ?? 0), total } } }),
    ranScenario: (id, correct) => save({ scenarios: { ...get().scenarios, [id]: { correct } } }),
    resetProgress: () => save({ lessons: {}, last: null, scenarios: {} }),
  }
})
