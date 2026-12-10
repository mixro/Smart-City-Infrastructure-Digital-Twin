import { LayoutDashboard, Zap, Droplets, Waves, Car, Leaf, FlaskConical, BellRing, Database } from 'lucide-react'
import { useSim, useWorld, type Page } from '../store/sim'
import { activeAlerts } from '../engine/model'

const ITEMS: { id: Page; label: string; icon: typeof Zap }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'electrical', label: 'Electrical', icon: Zap },
  { id: 'water', label: 'Water', icon: Droplets },
  { id: 'drainage', label: 'Drainage', icon: Waves },
  { id: 'transport', label: 'Transport', icon: Car },
  { id: 'environment', label: 'Environment', icon: Leaf },
  { id: 'simlab', label: 'Sim Lab', icon: FlaskConical },
  { id: 'alarms', label: 'Alarms', icon: BellRing },
  { id: 'sources', label: 'Sources', icon: Database },
]

export default function SideNav() {
  const page = useSim((s) => s.page)
  const setPage = useSim((s) => s.setPage)
  const w = useWorld()
  const nAlarms = activeAlerts(w).filter((a) => a.severity !== 'info' && !a.acknowledged).length
  return (
    <nav className="sidenav" aria-label="Main navigation">
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button key={id} className={`nav-i ${page === id ? 'on' : ''}`} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}>
          <Icon size={18} strokeWidth={1.7} />
          <span>{label}</span>
          {id === 'alarms' && nAlarms > 0 && <b className="nav-badge">{nAlarms}</b>}
        </button>
      ))}
    </nav>
  )
}
