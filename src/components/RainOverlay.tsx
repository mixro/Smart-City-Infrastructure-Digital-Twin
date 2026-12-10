import { useEffect, useRef } from 'react'
import { useSim, viewWorld } from '../store/sim'

/** Canvas rain streaks over the map, density tied to the modelled rainfall intensity. */
export default function RainOverlay() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    let raf = 0
    const drops: { x: number; y: number; l: number; v: number }[] = []
    const resize = () => { c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(c)
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = useSim.getState()
      const i = viewWorld().rain.intensity
      const target = Math.min(900, Math.round(i * 9))
      while (drops.length < target) drops.push({ x: Math.random() * c.width, y: Math.random() * c.height, l: 8 + Math.random() * 14, v: 900 + Math.random() * 600 })
      if (drops.length > target) drops.length = target
      ctx.clearRect(0, 0, c.width, c.height)
      if (drops.length) {
        ctx.strokeStyle = 'rgba(170,200,255,0.35)'
        ctx.lineWidth = devicePixelRatio
        ctx.beginPath()
        for (const d of drops) {
          if (st.running) { d.y += d.v * dt * devicePixelRatio; d.x -= d.v * 0.18 * dt * devicePixelRatio }
          if (d.y > c.height) { d.y = -20; d.x = Math.random() * c.width * 1.2 }
          ctx.moveTo(d.x, d.y)
          ctx.lineTo(d.x - d.l * 0.18 * devicePixelRatio, d.y + d.l * devicePixelRatio)
        }
        ctx.stroke()
        ctx.fillStyle = `rgba(30,50,80,${Math.min(0.25, i / 400)})`
        ctx.fillRect(0, 0, c.width, c.height)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => { cancelAnimationFrame(raf); ro.disconnect() }
  }, [])
  return <canvas ref={ref} className="rain-overlay" aria-hidden />
}
