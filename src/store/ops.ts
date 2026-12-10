/**
 * Incidents and maintenance work orders (Phase 4).
 * Demonstration records only, held in memory for this session and cleared on reset. They are separate from the simulation state.
 * Workflow rules follow the design baseline:
 *   Incident: Open → Acknowledged → Assigned → In progress → Resolved → Closed (Reopened from Resolved/Closed)
 *   Work order: Open → Assigned → In progress → Completed → Closed
 * Closing a work order never changes asset condition; that needs a separate, authorised condition update.
 */
import { create } from 'zustand'
import type { Severity } from '../engine/alerts'
import type { XY } from '../engine/geo'

export type IncidentStatus = 'Open' | 'Acknowledged' | 'Assigned' | 'In progress' | 'Resolved' | 'Closed' | 'Reopened'
export type WOStatus = 'Open' | 'Assigned' | 'In progress' | 'Completed' | 'Closed'
export type Priority = 'P1' | 'P2' | 'P3' | 'P4'
export type Condition = 'Good' | 'Fair' | 'Poor' | 'Critical'

export interface LogEntry { t: number; text: string }

export interface Incident {
  id: string
  title: string
  description: string
  category: 'flooding' | 'power' | 'water' | 'traffic' | 'environment' | 'other'
  severity: Severity
  status: IncidentStatus
  assetIds: string[]
  pos: XY
  createdAt: number
  team: string | null
  source: 'alarm' | 'manual'
  alertId?: string
  workOrders: string[]
  log: LogEntry[]
}

export interface WorkOrder {
  id: string
  assetId: string
  incidentId: string | null
  description: string
  priority: Priority
  status: WOStatus
  team: string | null
  createdAt: number
  dueAt: number
  findings: string
  completionNotes: string
  log: LogEntry[]
}

export const TEAMS = ['Electrical crew A', 'Electrical crew B', 'Water network crew', 'Drainage maintenance', 'Roads & traffic unit', 'Environmental unit']

export const INCIDENT_FLOW: Record<IncidentStatus, IncidentStatus[]> = {
  Open: ['Acknowledged'],
  Acknowledged: ['Assigned'],
  Assigned: ['In progress'],
  'In progress': ['Resolved'],
  Resolved: ['Closed', 'Reopened'],
  Closed: ['Reopened'],
  Reopened: ['Assigned'],
}
export const WO_FLOW: Record<WOStatus, WOStatus[]> = {
  Open: ['Assigned'],
  Assigned: ['In progress'],
  'In progress': ['Completed'],
  Completed: ['Closed', 'In progress'],
  Closed: [],
}

export function canTransition<T extends string>(flow: Record<T, T[]>, from: T, to: T): boolean {
  return flow[from]?.includes(to) ?? false
}

export const PRIORITY_DUE_H: Record<Priority, number> = { P1: 4, P2: 24, P3: 72, P4: 168 }

interface OpsState {
  incidents: Record<string, Incident>
  workOrders: Record<string, WorkOrder>
  conditions: Record<string, { value: Condition; t: number; by: string; note: string }>
  seq: { inc: number; wo: number }
  autoFromAlarms: boolean
  createIncident: (i: Omit<Incident, 'id' | 'status' | 'workOrders' | 'log' | 'team'>, t: number) => string
  setIncidentStatus: (id: string, to: IncidentStatus, t: number, note?: string) => boolean
  assignIncident: (id: string, team: string, t: number) => void
  addIncidentNote: (id: string, text: string, t: number) => void
  createWorkOrder: (w: Pick<WorkOrder, 'assetId' | 'incidentId' | 'description' | 'priority'>, t: number) => string
  setWOStatus: (id: string, to: WOStatus, t: number) => boolean
  assignWO: (id: string, team: string, t: number) => void
  updateWO: (id: string, patch: Partial<Pick<WorkOrder, 'findings' | 'completionNotes'>>) => void
  recordCondition: (assetId: string, value: Condition, note: string, t: number) => void
  setAutoFromAlarms: (v: boolean) => void
  clearAll: () => void
}

const log = (t: number, text: string): LogEntry => ({ t, text })

export const useOps = create<OpsState>()((set, get) => ({
  incidents: {},
  workOrders: {},
  conditions: {},
  seq: { inc: 0, wo: 0 },
  autoFromAlarms: true,
  createIncident: (i, t) => {
    const n = get().seq.inc + 1
    const id = `INC-${String(n).padStart(4, '0')}`
    const inc: Incident = { ...i, id, status: 'Open', team: null, workOrders: [], log: [log(t, i.source === 'alarm' ? `Created automatically from alarm ${i.alertId}` : 'Reported manually')] }
    set({ incidents: { ...get().incidents, [id]: inc }, seq: { ...get().seq, inc: n } })
    return id
  },
  setIncidentStatus: (id, to, t, note) => {
    const inc = get().incidents[id]
    if (!inc || !canTransition(INCIDENT_FLOW, inc.status, to)) return false
    if (to === 'Assigned' && !inc.team) return false
    set({ incidents: { ...get().incidents, [id]: { ...inc, status: to, log: [...inc.log, log(t, `Status → ${to}${note ? `: ${note}` : ''}`)] } } })
    return true
  },
  assignIncident: (id, team, t) => {
    const inc = get().incidents[id]
    if (!inc) return
    const next = { ...inc, team, log: [...inc.log, log(t, `Assigned to ${team}`)] }
    if (canTransition(INCIDENT_FLOW, inc.status, 'Assigned')) { next.status = 'Assigned'; next.log.push(log(t, 'Status → Assigned')) }
    set({ incidents: { ...get().incidents, [id]: next } })
  },
  addIncidentNote: (id, text, t) => {
    const inc = get().incidents[id]
    if (!inc || !text.trim()) return
    set({ incidents: { ...get().incidents, [id]: { ...inc, log: [...inc.log, log(t, `Note: ${text.trim()}`)] } } })
  },
  createWorkOrder: (w, t) => {
    const n = get().seq.wo + 1
    const id = `WO-${String(n).padStart(4, '0')}`
    const wo: WorkOrder = { ...w, id, status: 'Open', team: null, createdAt: t, dueAt: t + PRIORITY_DUE_H[w.priority] * 3600_000, findings: '', completionNotes: '', log: [log(t, `Created${w.incidentId ? ` from ${w.incidentId}` : ''}`)] }
    const incidents = { ...get().incidents }
    if (w.incidentId && incidents[w.incidentId]) {
      const inc = incidents[w.incidentId]
      incidents[w.incidentId] = { ...inc, workOrders: [...inc.workOrders, id], log: [...inc.log, log(t, `Work order ${id} created`)] }
    }
    set({ workOrders: { ...get().workOrders, [id]: wo }, incidents, seq: { ...get().seq, wo: n } })
    return id
  },
  setWOStatus: (id, to, t) => {
    const wo = get().workOrders[id]
    if (!wo || !canTransition(WO_FLOW, wo.status, to)) return false
    if (to === 'Assigned' && !wo.team) return false
    if (to === 'Completed' && !wo.completionNotes.trim()) return false
    set({ workOrders: { ...get().workOrders, [id]: { ...wo, status: to, log: [...wo.log, log(t, `Status → ${to}`)] } } })
    return true
  },
  assignWO: (id, team, t) => {
    const wo = get().workOrders[id]
    if (!wo) return
    const next = { ...wo, team, log: [...wo.log, log(t, `Assigned to ${team}`)] }
    if (wo.status === 'Open') { next.status = 'Assigned'; next.log.push(log(t, 'Status → Assigned')) }
    set({ workOrders: { ...get().workOrders, [id]: next } })
  },
  updateWO: (id, patch) => {
    const wo = get().workOrders[id]
    if (wo) set({ workOrders: { ...get().workOrders, [id]: { ...wo, ...patch } } })
  },
  recordCondition: (assetId, value, note, t) => set({ conditions: { ...get().conditions, [assetId]: { value, t, by: 'Authorised reviewer (demo)', note } } }),
  setAutoFromAlarms: (autoFromAlarms) => set({ autoFromAlarms }),
  clearAll: () => set({ incidents: {}, workOrders: {}, conditions: {}, seq: { inc: 0, wo: 0 } }),
}))

export function openIncidents(s: Pick<OpsState, 'incidents'>) {
  return Object.values(s.incidents).filter((i) => i.status !== 'Closed')
}
