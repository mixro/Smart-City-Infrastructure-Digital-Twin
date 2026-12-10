/** Threshold alert rules with hysteresis. Pure evaluation; the engine owns alert state. */

export type Severity = 'info' | 'low' | 'medium' | 'high' | 'critical'
export const SEVERITY_ORDER: Severity[] = ['info', 'low', 'medium', 'high', 'critical']

export interface AlertRule {
  id: string
  title: string
  param: string
  unit: string
  severity: Severity
  /** 'above': raise when value ≥ raise, clear when value < clear. 'below': mirrored. */
  direction: 'above' | 'below'
  raise: number
  clear: number
}

export interface Alert {
  id: string // ruleId:assetId
  ruleId: string
  assetId: string
  title: string
  severity: Severity
  raisedAt: number
  clearedAt: number | null
  acknowledged: boolean
  peak: number
  unit: string
}

/** Returns next active state given the previous state, using hysteresis (deadband between raise and clear). */
export function evaluateRule(rule: AlertRule, value: number, wasActive: boolean): boolean {
  if (!isFinite(value)) return wasActive
  if (rule.direction === 'above') return wasActive ? value >= rule.clear : value >= rule.raise
  return wasActive ? value <= rule.clear : value <= rule.raise
}

export const RULES: AlertRule[] = [
  { id: 'tx-load-high', title: 'Transformer loading high', param: 'loading', unit: '%', severity: 'medium', direction: 'above', raise: 95, clear: 88 },
  { id: 'tx-oil-hot', title: 'Transformer top-oil temperature high', param: 'oilTemp', unit: '°C', severity: 'high', direction: 'above', raise: 90, clear: 85 },
  { id: 'tx-deenergized', title: 'Transformer de-energized', param: 'energized', unit: '', severity: 'critical', direction: 'below', raise: 0, clear: 0.5 },
  { id: 'reach-near-cap', title: 'Channel approaching capacity', param: 'fill', unit: '%', severity: 'medium', direction: 'above', raise: 80, clear: 72 },
  { id: 'reach-overflow', title: 'Channel overtopping', param: 'fill', unit: '%', severity: 'high', direction: 'above', raise: 100, clear: 95 },
  { id: 'flood-depth', title: 'Surface flooding', param: 'depth', unit: 'm', severity: 'high', direction: 'above', raise: 0.15, clear: 0.08 },
  { id: 'flood-severe', title: 'Severe surface flooding', param: 'depth', unit: 'm', severity: 'critical', direction: 'above', raise: 0.3, clear: 0.22 },
  { id: 'zone-pressure-low', title: 'Low supply pressure', param: 'pressure', unit: 'kPa', severity: 'high', direction: 'below', raise: 150, clear: 180 },
  { id: 'res-level-low', title: 'Reservoir level low', param: 'levelPct', unit: '%', severity: 'medium', direction: 'below', raise: 20, clear: 25 },
  { id: 'pump-fault', title: 'Pump station not running (fault / no supply)', param: 'available', unit: '', severity: 'high', direction: 'below', raise: 0, clear: 0.5 },
  { id: 'pm25-high', title: 'PM2.5 above guideline', param: 'pm25', unit: 'µg/m³', severity: 'low', direction: 'above', raise: 35, clear: 30 },
  { id: 'road-closed-scenario', title: 'Road closed (scenario)', param: 'closed', unit: '', severity: 'medium', direction: 'above', raise: 1, clear: 0.5 },
  { id: 'road-closed', title: 'Road impassable (flooding)', param: 'closed', unit: '', severity: 'high', direction: 'above', raise: 1, clear: 0.5 },
  { id: 'bin-overflow', title: 'Collection point overflowing', param: 'fill', unit: '%', severity: 'medium', direction: 'above', raise: 100, clear: 90 },
  { id: 'facility-backup', title: 'Facility on backup generator', param: 'backup', unit: '', severity: 'high', direction: 'above', raise: 1, clear: 0.5 },
  { id: 'facility-no-power', title: 'Facility without power', param: 'noPower', unit: '', severity: 'critical', direction: 'above', raise: 1, clear: 0.5 },
  { id: 'facility-low-water', title: 'Facility water supply degraded', param: 'lowWater', unit: '', severity: 'medium', direction: 'above', raise: 1, clear: 0.5 },
  { id: 'data-stale', title: 'Sensor data stale', param: 'stale', unit: '', severity: 'info', direction: 'above', raise: 1, clear: 0.5 },
]
export const RULE_BY_ID = new Map(RULES.map((r) => [r.id, r]))
