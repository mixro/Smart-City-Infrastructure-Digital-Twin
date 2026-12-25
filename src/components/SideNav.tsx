import { Fragment } from 'react'
import { GraduationCap, LayoutDashboard, Zap, Droplets, Waves, Car, Leaf, FlaskConical, BellRing, Database, ClipboardList, FileText, Trash2, Building2, X } from 'lucide-react'
import { useOps, openIncidents } from '../store/ops'
import { useSim, useWorld, type Page } from '../store/sim'
import { activeAlerts } from '../engine/model'

/** group: heading shown above the first page of each group. */
export const NAV_ITEMS: { id: Page; label: string; icon: typeof Zap; group?: string }[] = [
  { id: 'learn', label: 'Learning', icon: GraduationCap, group: 'Learn' },
  { id: 'simulate', label: 'Simulation', icon: FlaskConical },
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'The city' },
  { id: 'electrical', label: 'Electrical', icon: Zap },
  { id: 'water', label: 'Water', icon: Droplets },
  { id: 'drainage', label: 'Drainage', icon: Waves },
  { id: 'transport', label: 'Transport', icon: Car },
  { id: 'environment', label: 'Environment', icon: Leaf },
  { id: 'waste', label: 'Waste', icon: Trash2 },
  { id: 'buildings', label: 'Buildings', icon: Building2 },
  { id: 'alarms', label: 'Alarms', icon: BellRing, group: 'Operations' },
  { id: 'incidents', label: 'Incidents', icon: ClipboardList },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'sources', label: 'Sources', icon: Database },
]

/** The live controls beside the map belong to the simulation center in both menus. */
export const navPage = (p: Page): Page => (p === 'simlab' ? 'simulate' : p)

/** Unacknowledged alarm and open incident counts, shown as badges in both navs. */
export function useNavBadges() {
  const w = useWorld()
  const alarms = activeAlerts(w).filter((a) => a.severity !== 'info' && !a.acknowledged).length
  const incidents = useOps((s) => openIncidents(s).filter((i) => i.status === 'Open' || i.status === 'Reopened').length)
  return { alarms, incidents }
}

export default function SideNav() {
  const page = useSim((s) => navPage(s.page))
  const setPage = useSim((s) => s.setPage)
  const navOpen = useSim((s) => s.navOpen)
  const setNavOpen = useSim((s) => s.setNavOpen)
  const { alarms: nAlarms, incidents: nInc } = useNavBadges()
  return (
    <>
      <nav id="side-menu" className={`sidenav ${navOpen ? 'open' : ''}`} aria-label="Main navigation">
        <div className="drawer-h">
          <span>All pages</span>
          <button className="icon-btn" onClick={() => setNavOpen(false)} aria-label="Close menu"><X size={16} /></button>
        </div>
        {NAV_ITEMS.map(({ id, label, icon: Icon, group }) => (
          <Fragment key={id}>
          {group && <div className="nav-g">{group}</div>}
          <button className={`nav-i ${page === id ? 'on' : ''}`} onClick={() => setPage(id)} aria-current={page === id ? 'page' : undefined}>
            <Icon size={18} strokeWidth={1.7} />
            <span>{label}</span>
            {id === 'alarms' && nAlarms > 0 && <b className="nav-badge">{nAlarms}</b>}
            {id === 'incidents' && nInc > 0 && <b className="nav-badge amber">{nInc}</b>}
          </button>
          </Fragment>
        ))}
      </nav>
      {navOpen && <div className="drawer-bg" onClick={() => setNavOpen(false)} aria-hidden />}
    </>
  )
}
