import { LayoutDashboard, FlaskConical, BellRing, ClipboardList, Car, Menu } from 'lucide-react'
import { useSim, type Page } from '../store/sim'
import { useNavBadges } from './SideNav'

/** The pages used most on a phone. Every other page lives in the side menu, opened with More. */
const TABS: { id: Page; label: string; icon: typeof Menu }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'transport', label: 'Transport', icon: Car },
  { id: 'simlab', label: 'Sim Lab', icon: FlaskConical },
  { id: 'alarms', label: 'Alarms', icon: BellRing },
  { id: 'incidents', label: 'Incidents', icon: ClipboardList },
]

export default function BottomNav() {
  const page = useSim((s) => s.page)
  const setPage = useSim((s) => s.setPage)
  const navOpen = useSim((s) => s.navOpen)
  const setNavOpen = useSim((s) => s.setNavOpen)
  const { alarms, incidents } = useNavBadges()
  const inTabs = TABS.some((t) => t.id === page)
  return (
    <nav className="bottomnav" aria-label="Quick navigation">
      {TABS.map(({ id, label, icon: Icon }) => {
        const on = page === id && !navOpen
        return (
          <button key={id} className={`bn-i ${on ? 'on' : ''}`} onClick={() => setPage(id)} aria-current={on ? 'page' : undefined}>
            <span className="bn-ico">
              <Icon size={20} strokeWidth={1.8} />
              {id === 'alarms' && alarms > 0 && <b className="nav-badge">{alarms > 99 ? '99+' : alarms}</b>}
              {id === 'incidents' && incidents > 0 && <b className="nav-badge amber">{incidents > 99 ? '99+' : incidents}</b>}
            </span>
            <span>{label}</span>
          </button>
        )
      })}
      <button className={`bn-i bn-more ${navOpen || !inTabs ? 'on' : ''}`} onClick={() => setNavOpen(!navOpen)} aria-expanded={navOpen} aria-controls="side-menu">
        <span className="bn-ico"><Menu size={20} strokeWidth={1.8} /></span>
        <span>More</span>
      </button>
    </nav>
  )
}
