import { describe, expect, it } from 'vitest'
import { pdfSafe } from './pdf'

describe('pdf text sanitising', () => {
  it('replaces glyphs the built-in PDF fonts cannot draw', () => {
    expect(pdfSafe('Open → Closed ≥ 0.3 m · m³/s √3 ƒ')).toBe('Open -> Closed >= 0.3 m - m³/s sqrt3 f')
    expect(pdfSafe('t₀(1 + 0.15(v/c)⁴)')).toBe('t0(1 + 0.15(v/c)4)')
  })
})
