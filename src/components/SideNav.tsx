import { LayoutDashboard, Zap, Droplets, Waves, Car, Leaf, FlaskConical, BellRing, Database, ClipboardList, FileText, Trash2, Building2 } from 'lucide-react'
import { useOps, openIncidents } from '../store/ops'
import { useSim, useWorld, type Page } from '../store/sim'
import { activeAlerts } from '../engine/model'

const ITEMS: { id: Page; label: string; icon: typeof Zap }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'electrical', label: 'Electrical', icon: Zap },
  { id: 'water', label: 'Water', icon: Droplets },
  { id: 'drainage', label: 'Drainage', icon: Waves },
  { id: 'transport', label: 'Transport', icon: Car },
  { id: 'environment', label: 'Environment', icon: Leaf },
  { id: 'waste', label: 'Waste', icon: Trash2 },
  { id: 'buildings', label: 'Buildings', icon: Building2 },
  { id: 'simlab', label: 'Sim Lab', icon: FlaskConical },
  { id: 'alarms', label: 'Alarms', icon: BellRing },
  { id: 'incidents', label: 'Incidents', icon: ClipboardList },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'sources', label: 'Sources', icon: Database },
]

export default function SideNav() {
  const page = useSim((s) => s.page)
  const setPage = useSim((s) => s.setPage)
  const w = useWorld()
  const nAlarms = activeAlerts(w).filter((a) => a.severity !== 'info' && !a.acknowledged).length
  const nInc = useOps((s) => openIncidents(s).filter((i) => i.status === 'Open' || i.status === 'Reopened').length)
  return (
    <nav className="sidenav" aria-label="Main navigation">
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button key={id} className={`nav-i ${page === id ? 'on' : ''}`} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}>
          <Icon size={18} strokeWidth={1.7} />
          <span>{label}</span>
          {id === 'alarms' && nAlarms > 0 && <b className="nav-badge">{nAlarms}</b>}
          {id === 'incidents' && nInc > 0 && <b className="nav-badge amber">{nInc}</b>}
        </button>
      ))}
    </nav>
  )
}
