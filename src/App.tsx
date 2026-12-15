import { Suspense, lazy, useEffect } from 'react'
import TopBar from './components/TopBar'
import SideNav from './components/SideNav'
import BottomNav from './components/BottomNav'
import ContextPanel from './components/ContextPanel'
import StatusStrip from './components/StatusStrip'
import Timeline from './components/Timeline'
import LayerPanel from './components/LayerPanel'
import RainOverlay from './components/RainOverlay'
import ReportModal from './components/ReportModal'
import { startLoop, useSim } from './store/sim'

const MapView = lazy(() => import('./components/MapView'))
const Twin3D = lazy(() => import('./components/Twin3D'))

export default function App() {
  const view = useSim((s) => s.view)
  const reportOpen = useSim((s) => s.reportOpen)
  const pickRoads = useSim((s) => s.pickRoads)
  const setPickRoads = useSim((s) => s.setPickRoads)
  const playbackT = useSim((s) => s.playbackT)
  const navWide = useSim((s) => s.navWide)
  const exitPlayback = useSim((s) => s.exitPlayback)
  useEffect(() => {
    startLoop()
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const s = useSim.getState()
      if (e.key === ' ') { e.preventDefault(); s.setRunning(!s.running) }
      if (e.key === 'Escape') { if (s.navOpen) { s.setNavOpen(false); return } s.select(null); s.setReportOpen(false) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className={`app ${navWide ? 'nav-wide' : ''}`}>
      <TopBar />
      <SideNav />
      <main className="workspace">
        <Suspense fallback={<div className="loading">Loading {view === 'map' ? 'map' : '3D twin'}…</div>}>
          {view === 'map' ? <MapView /> : <Twin3D />}
        </Suspense>
        {view === 'map' && <RainOverlay />}
        {view === 'map' && <LayerPanel />}
        {pickRoads && <div className="pick-banner">Click a road to close or reopen it <button onClick={() => setPickRoads(false)}>Done</button></div>}
        {playbackT != null && <div className="pick-banner pb-banner">Viewing a recorded state. The live simulation keeps running. <button onClick={exitPlayback}>Back to live</button></div>}
        <div className="watermark">SIMULATED · DEMONSTRATION DATA</div>
      </main>
      <ContextPanel />
      <Timeline />
      <StatusStrip />
      <BottomNav />
      {reportOpen && <ReportModal />}
    </div>
  )
}
