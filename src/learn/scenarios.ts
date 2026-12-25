/** Guided scenarios for the simulation center. Every answer is worked out from the results, never typed in. */
import type { Dept } from '../engine/city'
import { BASE_CONFIG, type ExperimentConfig, type RunResult, type SeriesKey } from '../engine/experiment'

export interface Closure { id: string; name: string; note: string; roads: string[] }
/** Road closures offered in experiments. */
export const CLOSURES: Closure[] = [
  { id: 'lumumba', name: 'Lumumba Street, one block', note: 'one street in a dense grid', roads: ['R0104'] },
  { id: 'jangwani', name: 'Jangwani Road crossing', note: 'the road over the stream on the western edge', roads: ['R0186'] },
]

export interface Scenario {
  id: string
  title: string
  level: 'Starter' | 'Intermediate' | 'Advanced'
  systems: Dept[]
  question: string
  story: string[]
  runs: { label: string; detail: string; config: ExperimentConfig }[]
  predict: { q: string; options: string[]; answer: (r: RunResult[], base: RunResult) => number; why: string }
  charts: SeriesKey[]
  discuss: string[]
  lesson: string
}

const cfg = (c: Partial<Omit<ExperimentConfig, 'rain'>> & { rain?: Partial<ExperimentConfig['rain']> }): ExperimentConfig => ({
  ...BASE_CONFIG, ...c, rain: { ...BASE_CONFIG.rain, on: !!c.rain, ...c.rain },
})

export const SCENARIOS: Scenario[] = [
  {
    id: 'morning-storm', title: 'Storm in the morning rush', level: 'Starter', systems: ['drainage', 'transport', 'electrical', 'water', 'buildings'],
    question: 'How far does the damage from one storm spread?',
    story: ['It is 07:00 and the roads are filling up. A storm arrives and rain falls for 90 minutes, reaching 70 mm/h at its heaviest. Part of the drains is already blocked by waste.', 'Rain is a drainage problem. Watch which other systems it reaches.'],
    runs: [{ label: 'Storm', detail: '70 mm/h for 90 min, drains 20 % blocked', config: cfg({ rain: { peak: 70, durationMin: 90 } }) }],
    predict: {
      q: 'What will happen to the hospital\'s electricity?',
      options: ['Nothing, rain does not affect it', 'It switches to its backup generator', 'It loses power completely'],
      answer: (r) => (r[0].metrics.hospitalBackupMin > 0 ? 1 : 0),
      why: 'Flood water reached transformer TX-04, which was isolated for safety. The hospital gets its power from TX-04, so its generator took over. The same transformer feeds booster pump PS-02, so water pressure in zone B fell too.',
    },
    charts: ['rain', 'fill', 'flood', 'pressureB'],
    discuss: ['In what order did the systems fail? Use the event list to check.', 'How long after the heaviest rain was the flooding deepest? Why was there a delay?', 'You can afford one improvement: clean the drains, raise TX-04, or give PS-02 a generator. Which would you choose, and why?'],
    lesson: 'connected-systems',
  },
  {
    id: 'blocked-drains', title: 'Do clean drains matter?', level: 'Starter', systems: ['drainage'],
    question: 'The same rain falls on clean and on blocked drains. What changes?',
    story: ['The city council asks whether a drain cleaning campaign is worth the money.', 'You will send the same storm, 45 mm/h at its heaviest, through drains in three different conditions. Only the blockage changes, so any difference comes from the blockage.'],
    runs: [
      { label: 'Clean drains', detail: '0 % blocked', config: cfg({ hours: 3, blockagePct: 0, rain: { peak: 45 } }) },
      { label: 'Some waste', detail: '30 % blocked', config: cfg({ hours: 3, blockagePct: 30, rain: { peak: 45 } }) },
      { label: 'Badly blocked', detail: '60 % blocked', config: cfg({ hours: 3, blockagePct: 60, rain: { peak: 45 } }) },
    ],
    predict: {
      q: 'In which runs will a channel spill over?',
      options: ['None of them', 'Only the badly blocked drains', 'Some waste and badly blocked', 'All three'],
      answer: (r) => r.filter((x) => x.metrics.peakFill >= 100).length,
      why: 'Clean drains came close to full but held. At 30 % blockage the channel was just over its limit. At 60 % it spilled enough water to flood low streets. The rain was the same every time.',
    },
    charts: ['fill', 'flood'],
    discuss: ['What percentage of the channel was used in each run? Is the change steady, or does it speed up?', 'How would you explain this result to the city council in two sentences?', 'What is the heaviest storm that clean drains can carry? Test it with your own experiment.'],
    lesson: 'when-drains-overflow',
  },
  {
    id: 'evening-blackout', title: 'Evening blackout', level: 'Intermediate', systems: ['electrical', 'water', 'transport', 'buildings'],
    question: 'Three feeders, three outages. Which one hurts the city most?',
    story: ['It is 18:00. Lights come on and families start to cook. Then one of the three 11 kV feeders trips, and the repair takes two hours.', 'You will fail each feeder in turn. All three serve three transformers, but they do not serve the same things.'],
    runs: ['F1', 'F2', 'F3'].map((f) => ({ label: `Feeder ${f}`, detail: 'out for 2 hours from 18:00', config: cfg({ startHour: 18, hours: 3, feeders: [f], repairMin: 120 }) })),
    predict: {
      q: 'Which feeder outage also causes low water pressure?',
      options: ['F1', 'F2', 'F3', 'None of them'],
      answer: (r) => { const i = r.findIndex((x) => x.metrics.lowPressureMin > 0); return i < 0 ? 3 : i },
      why: 'F2 supplies TX-04, which runs booster pump PS-02 for zone B. F1 also stops a pump, PS-01, but the reservoir had enough water in store to hide the fault for two hours.',
    },
    charts: ['power', 'pressureB', 'reservoir', 'trip'],
    discuss: ['F1 stopped the main pumping station, but nobody lost water. Why not? What would change if the outage lasted ten hours?', 'Which feeder should be repaired first if all three fail? Give your reasons.', 'Which facilities had no backup? What would you recommend for them?'],
    lesson: 'substation-to-street',
  },
  {
    id: 'pump-failure', title: 'The pump stops at dawn', level: 'Intermediate', systems: ['water', 'buildings'],
    question: 'How long can a city live on stored water?',
    story: ['At 05:00 pumping station PS-01 breaks down. It is the only station that fills reservoir R-01. The reservoir is about 64 % full, and the busy morning is about to begin.', 'You will compare a repair after four hours with no repair at all.'],
    runs: [
      { label: 'Repaired after 4 h', detail: 'back at 09:00', config: cfg({ startHour: 5, hours: 8, pumps: ['PS-01'], repairMin: 240 }) },
      { label: 'Not repaired', detail: 'pump stays off', config: cfg({ startHour: 5, hours: 8, pumps: ['PS-01'] }) },
    ],
    predict: {
      q: 'Without a repair, when do the taps run dry?',
      options: ['Within one hour', 'After 2 to 4 hours', 'After 6 to 7 hours', 'Not within 8 hours'],
      answer: (r) => { const i = r[1].series.reservoir.findIndex((v) => v < 0.5); const h = i < 0 ? Infinity : r[1].t[i] / 60; return h <= 1 ? 0 : h <= 4 ? 1 : h <= 8 ? 2 : 3 },
      why: 'The stored water lasted more than six hours. For most of that time customers noticed nothing, because pressure stays almost normal until the tank is empty. Then every zone failed at once.',
    },
    charts: ['reservoir', 'pressureA'],
    discuss: ['Which reading gave the earliest warning: pressure or reservoir level?', 'The reservoir fell faster at some hours than at others. Why?', 'How full should the reservoir be at 05:00 to survive an eight-hour repair?'],
    lesson: 'tanks-and-pressure',
  },
  {
    id: 'rush-hour-growth', title: 'A city with more cars', level: 'Intermediate', systems: ['transport'],
    question: 'If traffic doubles, does speed halve?',
    story: ['Dar es Salaam is growing quickly, and so is its traffic. The roads stay the same.', 'You will run the evening rush with today\'s traffic, then with 50 % more, then with twice as much.'],
    runs: [
      { label: '1.5 × traffic', detail: 'evening rush from 16:00', config: cfg({ startHour: 16, hours: 2, trafficDemand: 1.5 }) },
      { label: '2 × traffic', detail: 'evening rush from 16:00', config: cfg({ startHour: 16, hours: 2, trafficDemand: 2 }) },
    ],
    predict: {
      q: 'With twice the traffic, average speed on main roads will fall by about:',
      options: ['Nothing', '10 to 25 %', '40 to 60 %', 'More than 75 %'],
      answer: (r, base) => { const drop = 1 - r[1].metrics.meanSpeed / base.metrics.meanSpeed; return drop < 0.05 ? 0 : drop < 0.3 ? 1 : drop < 0.65 ? 2 : 3 },
      why: 'Delay follows the fourth power of volume to capacity. These roads are about half full in the ordinary rush, so there was room for more. Look at the two runs: the second half of the growth cost more speed than the first.',
    },
    charts: ['speed', 'trip'],
    discuss: ['Compare the speed lost from 1 × to 1.5 × with the speed lost from 1.5 × to 2 ×. What do you notice?', 'This model has no queues that block junctions. Would a real city do better or worse?', 'Would you widen roads, improve buses, or change working hours? What evidence would you need?'],
    lesson: 'congestion',
  },
  {
    id: 'critical-road', title: 'Which road can we close?', level: 'Starter', systems: ['transport'],
    question: 'Two road repairs are planned. Which one cuts the city in two?',
    story: ['Two roads need repair and each must close for a day. One is a block of Lumumba Street, in the dense street grid of the centre. The other is Jangwani Road, where it crosses the stream on the western edge.', 'You will close them one at a time and follow a driver from Jangwani Road in the west to Jamhuri Street in the east.'],
    runs: CLOSURES.map((c) => ({ label: c.id === 'lumumba' ? 'Lumumba Street' : 'Jangwani Road', detail: c.note, config: cfg({ startHour: 16, hours: 1, closedRoads: c.roads }) })),
    predict: {
      q: 'Which closure leaves the driver with no route at all?',
      options: ['Lumumba Street', 'Jangwani Road', 'Both', 'Neither'],
      answer: (r) => { const [a, b] = r.map((x) => !isFinite(x.metrics.maxTrip)); return a && b ? 2 : a ? 0 : b ? 1 : 3 },
      why: 'In the grid the driver turned one block earlier and lost only seconds. Jangwani Road is the only way in from this western gate, so there was nothing to turn to. A road matters because of its place in the network, not its size.',
    },
    charts: ['trip', 'speed'],
    discuss: ['What could the city do before closing Jangwani Road?', 'The model stops at the edge of the map. How might a real driver get around this closure?', 'Which roads or bridges in your own town have no alternative?'],
    lesson: 'congestion',
  },
  {
    id: 'double-trouble', title: 'Two failures at once', level: 'Advanced', systems: ['drainage', 'electrical', 'water', 'transport', 'buildings'],
    question: 'Is a combined failure simply the sum of its parts?',
    story: ['At 17:00 a storm begins. In the same minute feeder F1 trips, and it takes three hours to repair.', 'You will run the storm alone, the outage alone, and both together. Compare the third run with the first two.'],
    runs: [
      { label: 'Storm only', detail: '70 mm/h for 90 min', config: cfg({ startHour: 17, hours: 4, rain: { peak: 70 } }) },
      { label: 'F1 outage only', detail: 'out for 3 hours', config: cfg({ startHour: 17, hours: 4, feeders: ['F1'], repairMin: 180 }) },
      { label: 'Both together', detail: 'storm and outage', config: cfg({ startHour: 17, hours: 4, rain: { peak: 70 }, feeders: ['F1'], repairMin: 180 }) },
    ],
    predict: {
      q: 'Compared with the storm alone, the flooding in the combined run will be:',
      options: ['Shallower', 'The same', 'Deeper'],
      answer: (r) => { const d = r[2].metrics.peakFlood - r[0].metrics.peakFlood; return Math.abs(d) < 0.005 ? 1 : d < 0 ? 0 : 2 },
      why: 'Effects travel only along real links. Rain can stop electricity, but in this city electricity does not drive the drains, so the flood was the same. The harm added up elsewhere: more transformers out, more alarms, and two water faults together.',
    },
    charts: ['flood', 'power', 'reservoir', 'pressureB'],
    discuss: ['Which results in the third run are the sum of the first two? Which are not?', 'Some cities pump storm water out with electric pumps. How would that change this result?', 'One repair team is on duty. Where do you send it first, and why?'],
    lesson: 'resilience',
  },
]
export const SCENARIO_BY_ID = new Map(SCENARIOS.map((s) => [s.id, s]))
