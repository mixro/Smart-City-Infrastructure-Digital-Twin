import { useSim } from '../store/sim'
import Overview from './Overview'
import DeptPage from './DeptPage'
import SimLab from './SimLab'
import Alarms from './Alarms'
import Sources from './Sources'
import Reports from './Reports'
import AssetPanel from './AssetPanel'
import GuidePanel from './learn/GuidePanel'
import IncidentsPage, { IncidentPanel, WorkOrderPanel } from './Incidents'
import type { Dept } from '../engine/city'

export default function ContextPanel() {
  const page = useSim((s) => s.page)
  const selection = useSim((s) => s.selection)
  let body
  if (selection?.kind === 'incident') body = <IncidentPanel key={selection.id} id={selection.id} />
  else if (selection?.kind === 'wo') body = <WorkOrderPanel key={selection.id} id={selection.id} />
  else if (selection) body = <AssetPanel key={selection.id} sel={selection} />
  else if (page === 'overview') body = <Overview />
  else if (page === 'simlab') body = <SimLab />
  else if (page === 'alarms') body = <Alarms />
  else if (page === 'incidents') body = <IncidentsPage />
  else if (page === 'sources') body = <Sources />
  else if (page === 'reports') body = <Reports />
  else body = <DeptPage dept={page as Dept} />
  return <aside className="context" key={selection ? 'sel' : page}><GuidePanel />{body}</aside>
}
