/** Hands-on tasks on the live city. Each step completes by itself when the student has done it. */
import type { World } from '../engine/model'
import { FEEDERS } from '../engine/city'
import type { Page, Selection, View } from '../store/sim'

export interface GuideContext { world: World; page: Page; view: View; selection: Selection; speed: number }
/** at: page the step happens on, offered as a shortcut button when it is not obvious from the menu. */
export interface Step { do: string; at?: Page; learn: string; done: (c: GuideContext) => boolean }
export interface Activity { id: string; lesson: string; title: string; intro: string; steps: Step[] }

const opened = (id: string) => (c: GuideContext) => c.selection?.id === id
const fillMax = (w: World) => Math.max(...Object.values(w.reaches).map((r) => r.fill))

export const ACTIVITIES: Activity[] = [
  {
    id: 'tour', lesson: 'digital-twin', title: 'Take a tour of the twin', intro: 'Find your way around the map, the 3D twin and an asset.',
    steps: [
      { do: 'Switch to the 3D twin with the button at the top right.', learn: 'You are looking at real building outlines from open map data. Drag to turn the city.', done: (c) => c.view === '3d' },
      { do: 'Go back to the map.', learn: 'The map and the 3D twin show the same model. Only the view changes.', done: (c) => c.view === 'map' },
      { do: 'Open the Water page from the menu.', learn: 'Each system has its own page with trends and a list of its assets.', done: (c) => c.page === 'water' },
      { do: 'Choose reservoir R-01 in the asset list.', learn: 'This panel shows the reservoir now: its level, its trend, and the assets connected to it.', done: opened('R-01') },
    ],
  },
  {
    id: 'sensor-check', lesson: 'reading-data', title: 'Check a sensor', intro: 'Decide whether you can trust a reading.',
    steps: [
      { do: 'Open the Drainage page from the menu.', learn: 'Rain gauges and channels are listed under the charts.', done: (c) => c.page === 'drainage' },
      { do: 'Choose rain gauge RG-02 in the asset list.', learn: 'Look at the time and quality of the reading. This gauge loses its connection from time to time.', done: opened('RG-02') },
      { do: 'Open the Sources page from the menu.', learn: 'This page says what is real and what is modelled for every layer. Check it before you quote a number.', done: (c) => c.page === 'sources' },
    ],
  },
  {
    id: 'follow-the-storm', lesson: 'connected-systems', title: 'Follow a storm through the city', intro: 'Start a storm and watch the failure move from one system to the next.',
    steps: [
      { do: 'Open Simulation, then "Control the live city". Start the rainfall with a peak of at least 70 mm/h.', at: 'simlab', learn: 'Rain is falling on the catchments. The channels will respond after a few minutes.', done: (c) => c.world.inputs.rain.active && c.world.inputs.rain.peakIntensity >= 70 },
      { do: 'Set the speed to 300× at the top, and wait for a channel to overtop.', learn: 'More water is arriving than the channel can carry. The rest is going onto the street.', done: (c) => fillMax(c.world) >= 100 },
      { do: 'Keep watching until transformer TX-04 loses power.', learn: 'Its base is under water, so it was isolated. A drainage problem has become an electrical one.', done: (c) => !c.world.tx['TX-04'].energized },
      { do: 'Open the Buildings page and choose Muhimbili National Hospital (BLD-HOSP).', learn: 'Check its power supply and water. One storm has now reached five systems.', done: opened('BLD-HOSP') },
    ],
  },
  {
    id: 'flood-a-street', lesson: 'when-drains-overflow', title: 'Flood a street with blocked drains', intro: 'See how little rain it takes when drains are full of waste.',
    steps: [
      { do: 'Open Simulation, then "Control the live city". Set the drain blockage to 50 % or more and start the rainfall.', at: 'simlab', learn: 'The channels have lost about a third of their capacity.', done: (c) => c.world.inputs.rain.active && c.world.inputs.rain.blockagePct >= 50 },
      { do: 'Set the speed to 300× and wait for 0.15 m of water on a street.', learn: 'Look for the blue areas on the map. They are the low-lying stretches where spilled water collects.', done: (c) => Object.values(c.world.flood).some((f) => f.depth >= 0.15) },
      { do: 'Open the Drainage page and compare the flow chart with the depth chart.', learn: 'Flooding peaks after the flow does, and it lasts longer.', done: (c) => c.page === 'drainage' && !c.selection },
    ],
  },
  {
    id: 'trip-a-feeder', lesson: 'substation-to-street', title: 'Trip a feeder and restore it', intro: 'Find out what depends on feeder F2.',
    steps: [
      { do: 'Open the Electrical page and choose substation SS-01.', learn: 'Three feeders leave this substation. Note the current in F2.', done: opened('SS-01') },
      { do: 'Open Simulation, then "Control the live city". Switch on the outage for feeder F2.', at: 'simlab', learn: 'Its transformers lost supply at once. Look for grey markers on the map.', done: (c) => c.world.inputs.feederTrip.F2 },
      { do: 'Open the Water page and choose booster station PS-02.', learn: 'It stopped because TX-04, on feeder F2, supplies it.', done: opened('PS-02') },
      { do: 'Go back to the live city controls and restore feeder F2.', at: 'simlab', learn: 'Supply is back, and the booster pump starts again.', done: (c) => FEEDERS.every((f) => !c.world.inputs.feederTrip[f.id]) },
    ],
  },
  {
    id: 'drain-the-tank', lesson: 'tanks-and-pressure', title: 'Race against an emptying tank', intro: 'Stop the main pumps and see how long the reservoir lasts.',
    steps: [
      { do: 'Open Simulation, then "Control the live city". Switch on the PS-01 fault.', at: 'simlab', learn: 'Nothing fills the reservoir now, but customers have not noticed.', done: (c) => c.world.inputs.pumpFault['PS-01'] },
      { do: 'Set the speed to 300× and wait until the reservoir falls below 45 %.', learn: 'Open R-01 on the Water page to see the trend. The slope tells you how much time is left.', done: (c) => c.world.reservoir.levelPct < 45 },
      { do: 'Repair PS-01 by switching the fault off.', at: 'simlab', learn: 'The level rises again. Your repair came before anyone lost water.', done: (c) => !c.world.inputs.pumpFault['PS-01'] },
    ],
  },
  {
    id: 'fill-the-roads', lesson: 'congestion', title: 'Fill the roads', intro: 'Raise the traffic and find the first roads to slow down.',
    steps: [
      { do: 'Open Simulation, then "Control the live city". Raise the traffic demand to at least 1.5×.', at: 'simlab', learn: 'Street colours on the map show how full each road is.', done: (c) => c.world.inputs.trafficDemand >= 1.5 },
      { do: 'Open the Transport page and choose a road in the list of most congested segments.', learn: 'Read its volume to capacity ratio and its speed.', done: (c) => c.selection?.kind === 'road' },
      { do: 'Go back to the live city controls and return the demand to 1.0× or less.', at: 'simlab', learn: 'Speeds recover quickly, because delay falls fast when a road is no longer full.', done: (c) => c.world.inputs.trafficDemand <= 1 },
    ],
  },
  {
    id: 'answer-an-alarm', lesson: 'alarms', title: 'Answer an alarm', intro: 'Cause a fault, find the alarm and acknowledge it.',
    steps: [
      { do: 'Open Simulation, then "Control the live city". Switch on the PS-02 fault.', at: 'simlab', learn: 'Zone B is losing pressure. An alarm is raised within moments.', done: (c) => c.world.inputs.pumpFault['PS-02'] },
      { do: 'Open the Alarms page.', learn: 'Alarms are sorted with the most serious first. Which one came first?', done: (c) => c.page === 'alarms' },
      { do: 'Acknowledge the pump alarm.', learn: 'Acknowledging tells others that somebody is dealing with it. It does not repair anything.', done: (c) => Object.values(c.world.alerts).some((a) => a.ruleId === 'pump-fault' && a.acknowledged && a.clearedAt === null) },
      { do: 'Repair PS-02 in the live city controls.', at: 'simlab', learn: 'The cause is gone, so the alarms clear by themselves.', done: (c) => !c.world.inputs.pumpFault['PS-02'] },
    ],
  },
]
export const ACTIVITY_BY_ID = new Map(ACTIVITIES.map((a) => [a.id, a]))
