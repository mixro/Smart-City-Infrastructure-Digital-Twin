/** Learning progress, kept in this browser only (localStorage). No account, nothing is sent anywhere. */
import { create } from 'zustand'

const KEY = 'sc-learn'

export interface LessonProgress { done: boolean; /** Questions answered right at the first try. */ score: number; total: number }
interface Saved { lessons: Record<string, LessonProgress>; last: string | null }

function load(): Saved {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? '') as Partial<Saved>
    if (s && typeof s === 'object') return { lessons: s.lessons ?? {}, last: s.last ?? null }
  } catch { /* first visit or storage blocked */ }
  return { lessons: {}, last: null }
}

interface LearnState extends Saved {
  opened: (lessonId: string) => void
  complete: (lessonId: string, score: number, total: number) => void
  resetProgress: () => void
}

export const useLearn = create<LearnState>((set, get) => {
  const save = (s: Partial<Saved>) => {
    set(s)
    try { window.localStorage.setItem(KEY, JSON.stringify({ lessons: get().lessons, last: get().last })) } catch { /* storage blocked */ }
  }
  return {
    ...load(),
    opened: (last) => save({ last }),
    // a repeated quiz never lowers an earlier score
    complete: (id, score, total) => save({ lessons: { ...get().lessons, [id]: { done: true, score: Math.max(score, get().lessons[id]?.score ?? 0), total } } }),
    resetProgress: () => save({ lessons: {}, last: null }),
  }
})
