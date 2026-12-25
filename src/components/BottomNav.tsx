import { useEffect, useRef } from 'react'
import { Menu } from 'lucide-react'
import { useSim } from '../store/sim'
import { NAV_ITEMS, navPage, useNavBadges } from './SideNav'

/** Every page as a tab in a row that scrolls sideways; More stays pinned on the right and toggles the side menu. */
export default function BottomNav() {
  const page = useSim((s) => navPage(s.page))
  const setPage = useSim((s) => s.setPage)
  const navOpen = useSim((s) => s.navOpen)
  const setNavOpen = useSim((s) => s.setNavOpen)
  const { alarms, incidents } = useNavBadges()
  const scroller = useRef<HTMLDivElement>(null)

  // Keep the current page's tab in view, e.g. after choosing a page from the side menu
  useEffect(() => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-page="${page}"]`)
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }, [page])

  return (
    <nav className="bottomnav" aria-label="Quick navigation">
      <div className="bn-scroll" ref={scroller}>
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const on = page === id && !navOpen
          return (
            <button key={id} data-page={id} className={`bn-i ${on ? 'on' : ''}`} onClick={() => setPage(id)} aria-current={on ? 'page' : undefined}>
              <span className="bn-ico">
                <Icon size={20} strokeWidth={1.8} />
                {id === 'alarms' && alarms > 0 && <b className="nav-badge">{alarms > 99 ? '99+' : alarms}</b>}
                {id === 'incidents' && incidents > 0 && <b className="nav-badge amber">{incidents > 99 ? '99+' : incidents}</b>}
              </span>
              <span>{label}</span>
            </button>
          )
        })}
      </div>
      <button className={`bn-i bn-more ${navOpen ? 'on' : ''}`} onClick={() => setNavOpen(!navOpen)} aria-expanded={navOpen} aria-controls="side-menu">
        <span className="bn-ico"><Menu size={20} strokeWidth={1.8} /></span>
        <span>More</span>
      </button>
    </nav>
  )
}
