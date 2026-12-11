/**
 * Original traffic-signal map icons, drawn on a canvas: a rounded signal head with red, amber and
 * green lamps. The lit lamp glows; the others stay dim. 'off' shows all lamps dark with an amber ring
 * (controller without power). Drawn at 2× for sharp rendering on high-density screens.
 */
import type { Aspect } from '../engine/signals'

const LAMPS = [
  { key: 'R', on: '#ff3b30', dim: '#4a1512' },
  { key: 'Y', on: '#ffb81c', dim: '#4a3510' },
  { key: 'G', on: '#2ee66b', dim: '#0f3d20' },
] as const

export const SIGNAL_ICON_RATIO = 2

/** Icon image for an aspect. w × h are logical pixels. */
export function signalIcon(aspect: Aspect, w = 16, h = 36): ImageData {
  const r = SIGNAL_ICON_RATIO
  const pad = 4 // room for the glow and shadow
  const c = document.createElement('canvas')
  c.width = (w + pad * 2) * r; c.height = (h + pad * 2) * r
  const g = c.getContext('2d')!
  g.scale(r, r)
  g.translate(pad, pad)
  // drop shadow + body
  g.save()
  g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = 3; g.shadowOffsetY = 1
  roundRect(g, 0, 0, w, h, 5)
  const body = g.createLinearGradient(0, 0, w, 0)
  body.addColorStop(0, '#2b3442'); body.addColorStop(0.5, '#1a212c'); body.addColorStop(1, '#11161e')
  g.fillStyle = body
  g.fill()
  g.restore()
  // outline
  roundRect(g, 0.5, 0.5, w - 1, h - 1, 4.5)
  g.strokeStyle = aspect === 'off' ? '#f59e0b' : 'rgba(255,255,255,0.85)'
  g.lineWidth = 1.2
  g.stroke()
  // lamps
  const rad = w * 0.3
  LAMPS.forEach((l, i) => {
    const cx = w / 2, cy = h * (0.2 + i * 0.3)
    const lit = aspect === l.key
    if (lit) {
      const glow = g.createRadialGradient(cx, cy, rad * 0.3, cx, cy, rad * 1.9)
      glow.addColorStop(0, l.on + 'cc'); glow.addColorStop(1, l.on + '00')
      g.fillStyle = glow
      g.beginPath(); g.arc(cx, cy, rad * 1.9, 0, Math.PI * 2); g.fill()
    }
    // visor shade
    g.fillStyle = '#05070a'
    g.beginPath(); g.arc(cx, cy, rad + 1, 0, Math.PI * 2); g.fill()
    const lamp = g.createRadialGradient(cx - rad * 0.3, cy - rad * 0.3, rad * 0.1, cx, cy, rad)
    lamp.addColorStop(0, lit ? '#ffffff' : l.dim)
    lamp.addColorStop(0.35, lit ? l.on : l.dim)
    lamp.addColorStop(1, lit ? l.on : '#0b0d10')
    g.fillStyle = lamp
    g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill()
  })
  return g.getImageData(0, 0, c.width, c.height)
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

export const ASPECTS: Aspect[] = ['R', 'Y', 'G', 'off']
