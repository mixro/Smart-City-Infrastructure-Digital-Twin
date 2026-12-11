/** Raises an incident automatically for new critical alarms and pump outages (when enabled). */
import { activeAlerts, type World } from '../engine/model'
import { useOps, type Incident } from '../store/ops'
import { positionOf } from './locate'

const CATEGORY: Record<string, Incident['category']> = {
  'tx-deenergized': 'power', 'flood-severe': 'flooding', 'pump-fault': 'water', 'zone-pressure-low': 'water',
}

export function autoIncidents(w: World) {
  const ops = useOps.getState()
  if (!ops.autoFromAlarms) return
  const known = new Set(Object.values(ops.incidents).map((i) => i.alertId))
  for (const a of activeAlerts(w)) {
    if (!(a.severity === 'critical' || a.ruleId === 'pump-fault')) continue
    const key = `${a.id}@${a.raisedAt}`
    if (known.has(key)) continue
    const pos = positionOf(a.assetId) ?? [0, 0]
    ops.createIncident({
      title: `${a.title}: ${a.assetId}`, description: `Raised from simulated alarm rule "${a.ruleId}".`,
      category: CATEGORY[a.ruleId] ?? 'other', severity: a.severity, assetIds: [a.assetId], pos, createdAt: a.raisedAt, source: 'alarm', alertId: key,
    }, w.t)
  }
}
