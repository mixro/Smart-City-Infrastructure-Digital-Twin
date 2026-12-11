import { beforeEach, describe, expect, it } from 'vitest'
import { useOps, canTransition, INCIDENT_FLOW } from './ops'

const T = 1_800_000_000_000

describe('incident and work-order workflow', () => {
  beforeEach(() => useOps.getState().clearAll())

  it('follows Open → Acknowledged → Assigned → In progress → Resolved → Closed and allows reopen', () => {
    const s = useOps.getState()
    const id = s.createIncident({ title: 'Flooding', description: '', category: 'flooding', severity: 'high', assetIds: ['FC-2'], pos: [0, 0], createdAt: T, source: 'manual' }, T)
    expect(id).toBe('INC-0001')
    expect(s.setIncidentStatus(id, 'Resolved', T)).toBe(false) // cannot skip steps
    expect(s.setIncidentStatus(id, 'Acknowledged', T)).toBe(true)
    expect(useOps.getState().setIncidentStatus(id, 'Assigned', T)).toBe(false) // needs a team
    useOps.getState().assignIncident(id, 'Drainage maintenance', T)
    expect(useOps.getState().incidents[id].status).toBe('Assigned')
    for (const st of ['In progress', 'Resolved', 'Closed', 'Reopened'] as const) expect(useOps.getState().setIncidentStatus(id, st, T)).toBe(true)
    expect(useOps.getState().incidents[id].log.length).toBeGreaterThan(5)
    expect(canTransition(INCIDENT_FLOW, 'Closed', 'Open')).toBe(false)
  })

  it('work orders link to incidents, need completion notes, and never change asset condition', () => {
    const s = useOps.getState()
    const inc = s.createIncident({ title: 'TX-04 out', description: '', category: 'power', severity: 'critical', assetIds: ['TX-04'], pos: [0, 0], createdAt: T, source: 'manual' }, T)
    const wo = useOps.getState().createWorkOrder({ assetId: 'TX-04', incidentId: inc, description: 'Inspect plinth', priority: 'P1' }, T)
    expect(useOps.getState().incidents[inc].workOrders).toContain(wo)
    expect(useOps.getState().workOrders[wo].dueAt).toBe(T + 4 * 3600_000)
    useOps.getState().assignWO(wo, 'Electrical crew A', T)
    expect(useOps.getState().setWOStatus(wo, 'In progress', T)).toBe(true)
    expect(useOps.getState().setWOStatus(wo, 'Completed', T)).toBe(false)
    useOps.getState().updateWO(wo, { completionNotes: 'Dried and tested' })
    expect(useOps.getState().setWOStatus(wo, 'Completed', T)).toBe(true)
    expect(useOps.getState().setWOStatus(wo, 'Closed', T)).toBe(true)
    expect(useOps.getState().conditions['TX-04']).toBeUndefined()
  })
})
