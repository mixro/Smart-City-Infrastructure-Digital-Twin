/** Diurnal profiles (dimensionless multipliers, mean ≈ 1) keyed by local hour of day (0–24). */

const gauss = (h: number, mu: number, sigma: number) => {
  // wrap around midnight
  let d = Math.abs(h - mu)
  d = Math.min(d, 24 - d)
  return Math.exp(-(d * d) / (2 * sigma * sigma))
}

/** Road traffic: AM peak ~07:30, PM peak ~17:30, low overnight. */
export function trafficProfile(h: number): number {
  return 0.18 + 0.95 * gauss(h, 7.5, 1.3) + 1.0 * gauss(h, 17.5, 1.6) + 0.55 * gauss(h, 12.5, 3)
}

/** Residential electrical load: evening peak ~20:00, morning shoulder. */
export function residentialLoadProfile(h: number): number {
  return 0.45 + 0.25 * gauss(h, 7, 1.5) + 0.55 * gauss(h, 20, 2.2) + 0.15 * gauss(h, 13, 3)
}

/** Commercial electrical load: business hours plateau. */
export function commercialLoadProfile(h: number): number {
  return 0.35 + 0.6 * gauss(h, 13, 3.5)
}

/** Water demand: morning peak ~06:30, evening ~19:00. */
export function waterDemandProfile(h: number): number {
  return 0.45 + 0.85 * gauss(h, 6.5, 1.4) + 0.6 * gauss(h, 19, 2) + 0.3 * gauss(h, 12.5, 2.5)
}

/** Ambient temperature (°C) for a coastal tropical city in the dry season (illustrative). */
export function ambientTemperature(h: number): number {
  return 27 + 4.2 * Math.cos(((h - 14.5) / 24) * 2 * Math.PI)
}

/** Streetlights are scheduled on from 18:30 to 06:15. */
export function streetlightsScheduled(h: number): boolean {
  return h >= 18.5 || h < 6.25
}
