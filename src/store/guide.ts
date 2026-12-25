import { create } from 'zustand'
import { ACTIVITY_BY_ID, type Activity } from '../learn/activities'
import { useSim } from './sim'

interface GuideState {
  activity: Activity | null
  /** Steps completed so far. */
  step: number
  start: (id: string) => void
  stop: () => void
}

export const useGuide = create<GuideState>((set) => ({
  activity: null,
  step: 0,
  start: (id) => {
    set({ activity: ACTIVITY_BY_ID.get(id) ?? null, step: 0 })
    const s = useSim.getState()
    s.exitPlayback()
    s.setView('map')
    s.setRunning(true)
    s.setPage('overview')
  },
  stop: () => set({ activity: null, step: 0 }),
}))

// every simulation tick and page change: has the current step been done?
useSim.subscribe((s) => {
  const { activity, step } = useGuide.getState()
  if (activity && step < activity.steps.length && activity.steps[step].done({ world: s.world, page: s.page, view: s.view, selection: s.selection, speed: s.speed }))
    useGuide.setState({ step: step + 1 })
})
