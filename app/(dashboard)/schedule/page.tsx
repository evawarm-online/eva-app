'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'
import ScheduleSlotCard from '@/components/schedule/ScheduleSlotCard'
import AddMultipleDatesModal from '@/components/schedule/AddMultipleDatesModal'
import CsvUploadCard from '@/components/CsvUploadCard'
import ScheduleConflictWarning from '@/components/schedule/ScheduleConflictWarning'
import type { SlotConfig } from '@/lib/scheduleEngine'

// ── Types ───────────────────────────────────────────────────────────────────
interface Client { id: string; name: string }
interface Group  { id: string; name: string; clientId: string }
interface Inbox {
  id: string
  email: string
  clientId: string
  groupId?: string
  connectionStatus: string
  defaultMessageSetId?: string | null
  defaultMessageSet?: { id: string; name: string; subject: string } | null
}
interface MessageSet { id: string; name: string; subject: string; message: string; replyTo?: string }
interface RecipientList {
  id: string
  name: string
  description?: string
  authorizationConfirmed?: boolean
  authorizedClientName?: string | null
  authorizedBy?: string | null
  _count: { recipients: number }
}

interface LivePlan {
  id: string
  name: string
  clientId: string
  groupId: string | null
  timezone: string
  status: string
  archived: boolean
  createdAt: string
  client: { id: string; name: string }
  group: { id: string; name: string } | null
  slots: { id: string; slotNumber: number; scheduledDate: string; startTime: string; emailCount: number; intervalMinutes: number; status: string }[]
  emailStats: { total: number; sent: number; failed: number; pending: number }
}
interface LocalSlot extends SlotConfig {
  _localId: string
  _errors?: string[]
}

interface CampaignRow {
  id: string
  planId?: string
  planName: string
  clientId: string
  groupId: string
  inboxIds: string[]
  listIds: string[]
  messageSetId?: string
  timezone: string
  slots: LocalSlot[]
  rowStatus: 'draft' | 'scheduling' | 'scheduled' | 'error'
  error?: string
  scheduledCount?: number
  slotsCreated?: number
}

type ModalKind =
  | { kind: 'senders'; rowId: string }
  | { kind: 'lists';   rowId: string }
  | { kind: 'slots';   rowId: string }

// ── Counters ─────────────────────────────────────────────────────────────────
let _sc = 0; const newSlotId = () => `s-${++_sc}`
let _rc = 0; const newRowId  = () => `r-${++_rc}`

function makeSlot(o: Partial<SlotConfig> = {}): LocalSlot {
  return { _localId: newSlotId(), scheduledDate: '', startTime: '09:30', emailCount: 5, intervalMinutes: 5, ...o }
}

function makeRow(): CampaignRow {
  return { id: newRowId(), planName: '', clientId: '', groupId: '', inboxIds: [], listIds: [], messageSetId: '__inbox__', timezone: 'Asia/Kolkata', slots: [], rowStatus: 'draft' }
}

function isReady(r: CampaignRow) {
  return !!(r.clientId && r.groupId && r.inboxIds.length && r.listIds.length && r.slots.length && r.slots.every(s => s.scheduledDate && s.startTime))
}

const TIMEZONES = [
  { value: 'Asia/Kolkata',      label: 'IST  — Asia/Kolkata'      },
  { value: 'America/New_York',  label: 'EST  — America/New_York'  },
  { value: 'America/Los_Angeles', label: 'PST — America/Los_Angeles' },
  { value: 'Europe/London',     label: 'GMT  — Europe/London'     },
  { value: 'UTC',               label: 'UTC'                       },
]

// ── Status dot ───────────────────────────────────────────────────────────────
function StatusDot({ row }: { row: CampaignRow }) {
  const dot = (bg: string, title: string) => (
    <span title={title} style={{ width: 9, height: 9, borderRadius: '50%', background: bg, display: 'inline-block', flexShrink: 0 }} />
  )
  if (row.rowStatus === 'scheduled') return <span title="Scheduled">✅</span>
  if (row.rowStatus === 'error')     return <span title={row.error} style={{ cursor: 'help' }}>❌</span>
  if (row.rowStatus === 'scheduling')
    return <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', border: '2px solid #6366f1', borderTopColor: 'transparent', animation: 'spin 0.8s linear infinite' }} />
  return isReady(row) ? dot('#10b981', 'Ready to schedule') : dot('#d1d5db', 'Draft — fill all fields')
}

// ── Shared TD style ───────────────────────────────────────────────────────────
const TD: React.CSSProperties = { padding: '7px 10px', borderBottom: '1px solid var(--border)', borderRight: '1px solid var(--border)', verticalAlign: 'middle' }
const TH: React.CSSProperties = { ...TD, borderBottom: '2px solid var(--border)', fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', background: 'var(--surface)', letterSpacing: '0.05em', textTransform: 'uppercase' as const }
const INLINE_SELECT: React.CSSProperties = { border: 'none', background: 'transparent', fontSize: 13, width: '100%', cursor: 'pointer', outline: 'none', color: 'var(--text)' }

function PillBtn({ count, label, color, onClick, disabled }: { count: number; label: string; color: 'indigo' | 'green' | 'amber'; onClick: () => void; disabled?: boolean }) {
  const colors = {
    indigo: { border: 'rgba(99,102,241,0.3)', bg: 'rgba(99,102,241,0.08)', text: '#6366f1' },
    green:  { border: 'rgba(16,185,129,0.3)', bg: 'rgba(16,185,129,0.08)', text: '#10b981' },
    amber:  { border: 'rgba(245,158,11,0.4)', bg: 'rgba(245,158,11,0.08)', text: '#d97706' },
  }
  const c = count > 0 ? colors[color] : null
  return (
    <button disabled={disabled} onClick={onClick} style={{
      border: `1px solid ${c ? c.border : 'var(--border)'}`,
      background: c ? c.bg : 'transparent',
      color: c ? c.text : 'var(--text-muted)',
      borderRadius: 20, padding: '3px 11px', fontSize: 12, cursor: disabled ? 'not-allowed' : 'pointer',
      fontWeight: c ? 700 : 400, whiteSpace: 'nowrap', opacity: disabled ? 0.4 : 1,
    }}>
      {count > 0 ? `✓ ${label}` : label}
    </button>
  )
}

// ── Live Campaigns Tab ────────────────────────────────────────────────────────
function LiveCampaignsTab({ plans, loading, toast, onRefresh }: {
  plans: LivePlan[]
  loading: boolean
  toast: (msg: string, type: 'success' | 'error' | 'info') => void
  onRefresh: () => void
}) {
  const [rescheduleId, setRescheduleId] = useState<string | null>(null)
  const [filterStatus, setFilterStatus] = useState('')

  const statusColors: Record<string, { bg: string; color: string; border: string }> = {
    Scheduled: { bg: 'rgba(99,102,241,0.08)', color: '#6366f1', border: 'rgba(99,102,241,0.25)' },
    Sent:      { bg: 'rgba(16,185,129,0.08)', color: '#10b981', border: 'rgba(16,185,129,0.25)' },
    Failed:    { bg: 'rgba(239,68,68,0.08)',  color: '#ef4444', border: 'rgba(239,68,68,0.25)' },
    Cancelled: { bg: 'rgba(100,100,120,0.08)', color: '#6b7280', border: 'rgba(100,100,120,0.2)' },
    Paused:    { bg: 'rgba(245,158,11,0.08)', color: '#d97706', border: 'rgba(245,158,11,0.3)' },
  }

  const statusIcon: Record<string, string> = {
    Scheduled: '📡', Sent: '✅', Failed: '❌', Cancelled: '🚫', Paused: '⏸',
  }

  const updatePlan = async (id: string, body: Record<string, unknown>) => {
    const res = await fetch(`/api/schedule/plans/${id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    if (!res.ok) { const e = await res.json(); toast(e.error || 'Update failed', 'error'); return false }
    onRefresh()
    return true
  }

  const deletePlan = async (plan: LivePlan) => {
    if (!confirm(`Delete send "${plan.name}"? All queued emails will be removed.`)) return
    const res = await fetch(`/api/schedule/plans/${plan.id}`, { method: 'DELETE' })
    if (!res.ok) { const e = await res.json(); toast(e.error || 'Delete failed', 'error'); return }
    toast(`"${plan.name}" deleted`, 'success')
    onRefresh()
  }

  const filtered = filterStatus ? plans.filter(p => p.status === filterStatus) : plans
  const statuses = [...new Set(plans.map(p => p.status))]

  if (loading) return <div className="empty-state"><div className="spinner" /></div>

  if (plans.length === 0) return (
    <div className="empty-state">
      <div style={{ fontSize: 48, marginBottom: 12 }}>📡</div>
      <div className="empty-title">No live sends yet</div>
      <div className="empty-subtitle">Switch to the Builder tab to create and schedule a send</div>
    </div>
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Filter bar */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <select className="form-select" style={{ maxWidth: 180, fontSize: 12 }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">All statuses ({plans.length})</option>
          {statuses.map(s => <option key={s} value={s}>{s} ({plans.filter(p => p.status === s).length})</option>)}
        </select>
        <span className="text-muted" style={{ fontSize: 12 }}>{filtered.length} send{filtered.length !== 1 ? 's' : ''}</span>
      </div>

      {filtered.map(plan => {
        const sc = statusColors[plan.status] || statusColors['Scheduled']
        const si = statusIcon[plan.status] || '📋'
        const { total, sent, failed, pending } = plan.emailStats
        const pct = total > 0 ? Math.round((sent / total) * 100) : 0
        const isPaused = plan.status === 'Paused'
        const isActive = plan.status === 'Scheduled'
        const isDone = plan.status === 'Sent' || plan.status === 'Cancelled' || plan.status === 'Failed'

        return (
          <div key={plan.id} style={{
            border: `1.5px solid ${sc.border}`, borderRadius: 14,
            background: 'var(--bg-card)', overflow: 'hidden',
            boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          }}>
            {/* Header */}
            <div style={{ padding: '16px 20px', display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div style={{
                width: 42, height: 42, borderRadius: 10, flexShrink: 0,
                background: sc.bg, border: `1px solid ${sc.border}`,
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20,
              }}>{si}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 2 }}>{plan.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {plan.client.name}{plan.group ? ` · ${plan.group.name}` : ''} · {plan.timezone}
                  <span style={{ marginLeft: 8, color: '#9ca3af' }}>· Created {new Date(plan.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>
                </div>
              </div>
              {/* Status badge */}
              <span style={{ fontSize: 11, fontWeight: 700, padding: '4px 12px', borderRadius: 20, background: sc.bg, color: sc.color, border: `1px solid ${sc.border}`, whiteSpace: 'nowrap', flexShrink: 0 }}>
                {plan.status}
              </span>
            </div>

            {/* Progress bar */}
            {total > 0 && (
              <div style={{ padding: '0 20px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 5 }}>
                  <span>{sent} sent · {failed > 0 ? `${failed} failed · ` : ''}{pending} pending</span>
                  <span style={{ fontWeight: 700, color: pct === 100 ? '#10b981' : 'var(--text)' }}>{pct}%</span>
                </div>
                <div style={{ height: 6, background: 'var(--border)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', height: '100%' }}>
                    <div style={{ width: `${pct}%`, background: failed > 0 ? 'linear-gradient(90deg, #10b981, #10b981)' : '#10b981', borderRadius: 4, transition: 'width 0.5s' }} />
                    {failed > 0 && <div style={{ width: `${Math.round((failed / total) * 100)}%`, background: '#ef4444' }} />}
                  </div>
                </div>
              </div>
            )}

            {/* Slots summary */}
            {plan.slots.length > 0 && (
              <div style={{ padding: '0 20px 12px', display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {plan.slots.map(s => (
                  <span key={s.id} style={{
                    fontSize: 10, padding: '3px 8px', borderRadius: 6,
                    background: 'rgba(99,102,241,0.07)', border: '1px solid rgba(99,102,241,0.15)',
                    color: '#6366f1', fontFamily: 'monospace',
                  }}>
                    {s.scheduledDate} {s.startTime} · {s.emailCount}✉ · {s.intervalMinutes}min
                  </span>
                ))}
              </div>
            )}

            {/* Actions footer */}
            <div style={{
              padding: '10px 20px', borderTop: '1px solid var(--border)',
              display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap',
              background: 'rgba(0,0,0,0.02)',
            }}>
              {/* Pause / Resume */}
              {isActive && (
                <button className="btn btn-secondary btn-sm" onClick={async () => {
                  if (await updatePlan(plan.id, { status: 'Paused' })) toast(`"${plan.name}" paused`, 'success')
                }}>⏸ Pause</button>
              )}
              {isPaused && (
                <button className="btn btn-secondary btn-sm" onClick={async () => {
                  if (await updatePlan(plan.id, { status: 'Scheduled' })) toast(`"${plan.name}" resumed`, 'success')
                }}>▶ Resume</button>
              )}
              {/* Re-schedule */}
              {!isDone && (
                <button className="btn btn-secondary btn-sm" onClick={() => setRescheduleId(plan.id)}>📅 Re-schedule</button>
              )}
              {/* Cancel */}
              {(isActive || isPaused) && (
                <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444' }} onClick={async () => {
                  if (!confirm(`Cancel "${plan.name}"? All pending emails will be cancelled.`)) return
                  if (await updatePlan(plan.id, { status: 'Cancelled' })) toast(`"${plan.name}" cancelled`, 'success')
                }}>❌ Cancel</button>
              )}
              {/* Archive */}
              {isDone && (
                <button className="btn btn-ghost btn-sm" style={{ color: 'var(--text-muted)' }} onClick={async () => {
                  if (await updatePlan(plan.id, { archived: true })) toast('Archived', 'success')
                }}>📦 Archive</button>
              )}
              {/* Delete */}
              <button className="btn btn-danger btn-sm" style={{ marginLeft: 'auto' }} onClick={() => deletePlan(plan)}>🗑 Delete</button>
            </div>
          </div>
        )
      })}

      {/* Re-schedule modal */}
      {rescheduleId && (() => {
        const plan = plans.find(p => p.id === rescheduleId)
        if (!plan) return null
        return <RescheduleModal plan={plan} onClose={() => setRescheduleId(null)} onSave={async (slots) => {
          const ok = await updatePlan(plan.id, { slots })
          if (ok) { toast('Re-scheduled successfully', 'success'); setRescheduleId(null) }
        }} />
      })()}
    </div>
  )
}

// ── Re-schedule Modal ─────────────────────────────────────────────────────────
function RescheduleModal({ plan, onClose, onSave }: {
  plan: LivePlan
  onClose: () => void
  onSave: (slots: { id: string; scheduledDate: string; startTime: string; intervalMinutes: number }[]) => void
}) {
  const [slots, setSlots] = useState(plan.slots.map(s => ({
    id: s.id, scheduledDate: s.scheduledDate, startTime: s.startTime, intervalMinutes: s.intervalMinutes,
  })))
  const [saving, setSaving] = useState(false)

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1200, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(3px)' }}
      onClick={onClose}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 28, width: '100%', maxWidth: 520, maxHeight: '88vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.3)' }}
        onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 }}>
          <div>
            <h3 style={{ fontWeight: 700, fontSize: 17, color: '#1a1a2e', marginBottom: 2 }}>📅 Re-schedule</h3>
            <p style={{ fontSize: 12, color: '#6b7280' }}>{plan.name}</p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#9ca3af' }}>✕</button>
        </div>
        <div className="info-box" style={{ marginBottom: 16 }}>
          Only pending emails will be re-timed. Already sent emails are not affected.
        </div>
        {slots.map((s, i) => (
          <div key={s.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginBottom: 10 }}>
            <div style={{ fontWeight: 600, fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>Slot {i + 1}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: 11 }}>Date</label>
                <input className="form-input" type="date" value={s.scheduledDate}
                  onChange={e => setSlots(prev => prev.map((x, j) => j === i ? { ...x, scheduledDate: e.target.value } : x))} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: 11 }}>Start Time</label>
                <input className="form-input" type="time" value={s.startTime}
                  onChange={e => setSlots(prev => prev.map((x, j) => j === i ? { ...x, startTime: e.target.value } : x))} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontSize: 11 }}>Interval (min)</label>
                <input className="form-input" type="number" min={0} value={s.intervalMinutes}
                  onChange={e => setSlots(prev => prev.map((x, j) => j === i ? { ...x, intervalMinutes: Number(e.target.value) } : x))} />
              </div>
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" style={{ flex: 2 }} disabled={saving} onClick={async () => {
            setSaving(true)
            await onSave(slots)
            setSaving(false)
          }}>
            {saving ? <><span className="spinner" /> Saving...</> : '✅ Confirm Re-schedule'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function SchedulePage() {
  const { toast } = useToast()

  // Data
  const [clients,        setClients]        = useState<Client[]>([])
  const [groups,         setGroups]         = useState<Group[]>([])
  const [inboxes,        setInboxes]        = useState<Inbox[]>([])
  const [messageSets,    setMessageSets]    = useState<MessageSet[]>([])
  const [recipientLists, setRecipientLists] = useState<RecipientList[]>([])
  const [livePlans,      setLivePlans]      = useState<LivePlan[]>([])
  const [liveLoading,    setLiveLoading]    = useState(false)

  // Rows
  const [campaigns, setCampaigns] = useState<CampaignRow[]>(() => {
    // Loaded from localStorage on first render (client-only)
    if (typeof window === 'undefined') return [makeRow()]
    try {
      const saved = localStorage.getItem('schedule_campaigns')
      if (!saved) return [makeRow()]
      const parsed: CampaignRow[] = JSON.parse(saved)
      if (!Array.isArray(parsed) || parsed.length === 0) return [makeRow()]
      // Reset any 'scheduling' status to 'draft' in case of interrupted saves
      const restored = parsed.map(r => r.rowStatus === 'scheduling' ? { ...r, rowStatus: 'draft' as const } : r)
      // Sync ID counters to avoid collisions with restored IDs
      restored.forEach(r => {
        const rn = parseInt(r.id.replace('r-', ''), 10)
        if (!isNaN(rn) && rn >= _rc) _rc = rn + 1
        r.slots.forEach(s => {
          const sn = parseInt(s._localId.replace('s-', ''), 10)
          if (!isNaN(sn) && sn >= _sc) _sc = sn + 1
        })
      })
      return restored
    } catch { return [makeRow()] }
  })

  // Global timezone (applied when opening a fresh slots modal)
  const [globalTz, setGlobalTz] = useState('Asia/Kolkata')

  // Modals
  const [modal, setModal]               = useState<ModalKind | null>(null)
  const [multiDateRowId, setMultiDate]  = useState<string | null>(null)
  const [listGroupFilter, setListGroupFilter] = useState<Record<string, string>>({}) // rowId → group label filter
  // rowId → result of the last sender CSV upload in the "Confirm Sender Inboxes" popup
  const [senderCsvResult, setSenderCsvResult] = useState<Record<string, { total: number; matched: number; notInGroup: string[] }>>({})

  const [submitting, setSubmitting] = useState(false)
  const [detailRowId, setDetailRowId] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'builder' | 'live'>('builder')

  // Fetch
  const fetchData = useCallback(async () => {
    const [cl, gr, ix, ms, rl] = await Promise.all([
      fetch('/api/clients').then(r => r.json()),
      fetch('/api/groups').then(r => r.json()),
      fetch('/api/inboxes').then(r => r.json()),
      fetch('/api/message-sets').then(r => r.json()),
      fetch('/api/recipient-lists').then(r => r.json()),
    ])
    setClients(Array.isArray(cl) ? cl : [])
    setGroups(Array.isArray(gr) ? gr : [])
    setInboxes(Array.isArray(ix) ? ix : [])
    setMessageSets(Array.isArray(ms) ? ms : [])
    setRecipientLists(Array.isArray(rl) ? rl : [])
  }, [])
  useEffect(() => { fetchData() }, [fetchData])

  const fetchLivePlans = useCallback(async () => {
    setLiveLoading(true)
    const [activeData, archivedData] = await Promise.all([
      fetch('/api/schedule/plans').then(r => r.json()).catch(() => []),
      fetch('/api/scheduled-emails/by-plan?archived=true').then(r => r.json()).catch(() => []),
    ])
    setLivePlans(Array.isArray(activeData) ? activeData : [])

    // Auto-remove completed/archived campaigns from Schedule Builder localStorage rows
    const archivedIds = new Set(
      (Array.isArray(archivedData) ? archivedData : []).map((p: { id: string }) => p.id)
    )
    if (archivedIds.size > 0) {
      setCampaigns(prev => {
        const next = prev.filter(r => !(r.rowStatus === 'scheduled' && r.planId && archivedIds.has(r.planId)))
        if (next.length === prev.length) return prev
        return next.length > 0 ? next : [makeRow()]
      })
    }
    setLiveLoading(false)
  }, [])
  useEffect(() => {
    fetchLivePlans()
    const iv = setInterval(fetchLivePlans, 15000)
    return () => clearInterval(iv)
  }, [fetchLivePlans])

  // Persist campaigns to localStorage on every change
  useEffect(() => {
    try {
      // Only save draft/error rows; scheduled rows are in the DB
      localStorage.setItem('schedule_campaigns', JSON.stringify(campaigns))
    } catch { /* storage full or SSR */ }
  }, [campaigns])

  // Row helpers
  const updateRow = (id: string, patch: Partial<CampaignRow>) =>
    setCampaigns(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r))

  const addRow = () => setCampaigns(prev => [...prev, { ...makeRow(), timezone: globalTz }])

  const deleteRow = (id: string) =>
    setCampaigns(prev => prev.length === 1 ? prev : prev.filter(r => r.id !== id))

  const duplicateRow = (id: string) => {
    setCampaigns(prev => {
      const idx = prev.findIndex(r => r.id === id)
      if (idx === -1) return prev
      const src = prev[idx]
      const copy: CampaignRow = {
        ...src, id: newRowId(), planId: undefined,
        slots: src.slots.map(s => ({ ...s, _localId: newSlotId() })),
        rowStatus: 'draft', scheduledCount: undefined, slotsCreated: undefined, error: undefined,
        planName: src.planName ? `${src.planName} (copy)` : '',
      }
      return [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)]
    })
  }

  const openSlotsModal = (rowId: string) => {
    const row = campaigns.find(r => r.id === rowId)
    if (row && row.slots.length === 0) updateRow(rowId, { slots: [makeSlot()] })
    setModal({ kind: 'slots', rowId })
  }

  // When group is selected: auto-tick all inboxes in that group, then open the
  // sender confirmation popup so the user can deselect any before continuing.
  const handleGroupChange = (rowId: string, groupId: string) => {
    const autoInboxIds = inboxes
      .filter(i => {
        const row = campaigns.find(r => r.id === rowId)
        return i.clientId === (row?.clientId ?? '') && (!groupId || i.groupId === groupId)
      })
      .map(i => i.id)
    updateRow(rowId, { groupId, inboxIds: autoInboxIds })
    if (groupId) setModal({ kind: 'senders', rowId })
  }

  // Schedule all ready rows
  const scheduleAll = async () => {
    const ready = campaigns.filter(r => isReady(r) && r.rowStatus !== 'scheduled')
    if (!ready.length) { toast('No ready sends — fill all fields in at least one row', 'error'); return }

    const skipped = campaigns.filter(r => !isReady(r) && r.rowStatus !== 'scheduled').length
    if (skipped) toast(`${skipped} incomplete row${skipped !== 1 ? 's' : ''} will be skipped`, 'info' as 'success')

    setSubmitting(true)
    setCampaigns(prev => prev.map(r => ready.find(x => x.id === r.id) ? { ...r, rowStatus: 'scheduling' } : r))

    for (const row of ready) {
      const clientName = clients.find(c => c.id === row.clientId)?.name ?? 'Client'
      const groupName  = groups.find(g => g.id === row.groupId)?.name ?? 'Group'
      const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
      const planName = row.planName.trim() || `${clientName} — ${groupName} — ${today}`

      try {
        const res = await fetch('/api/schedule/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planName,
            clientId: row.clientId, groupId: row.groupId,
            inboxIds: row.inboxIds, recipientListIds: row.listIds,
            messageSetId: '__inbox__',
            timezone: row.timezone || globalTz,
            sendMode: 'broadcast',
            slots: row.slots.map(s => ({
              scheduledDate: s.scheduledDate, startTime: s.startTime,
              emailCount: s.emailCount, intervalMinutes: s.intervalMinutes,
            })),
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          setCampaigns(prev => prev.map(r => r.id === row.id ? { ...r, rowStatus: 'error', error: data.error || 'Failed' } : r))
        } else {
          setCampaigns(prev => prev.map(r => r.id === row.id ? { ...r, planId: data.planId, rowStatus: 'scheduled', scheduledCount: data.created, slotsCreated: data.slotsCreated } : r))
        }
      } catch {
        setCampaigns(prev => prev.map(r => r.id === row.id ? { ...r, rowStatus: 'error', error: 'Network error' } : r))
      }
    }
    setSubmitting(false)
    toast('Scheduling complete!', 'success')
  }

  const scheduleSingle = async (rowId: string) => {
    const row = campaigns.find(r => r.id === rowId)
    if (!row || !isReady(row) || row.rowStatus === 'scheduled') return
    setDetailRowId(null)
    setSubmitting(true)
    setCampaigns(prev => prev.map(r => r.id === rowId ? { ...r, rowStatus: 'scheduling' } : r))
    const clientName = clients.find(c => c.id === row.clientId)?.name ?? 'Client'
    const groupName  = groups.find(g => g.id === row.groupId)?.name ?? 'Group'
    const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    const planName = row.planName.trim() || `${clientName} — ${groupName} — ${today}`
    try {
      const res = await fetch('/api/schedule/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planName,
          clientId: row.clientId, groupId: row.groupId,
          inboxIds: row.inboxIds, recipientListIds: row.listIds,
          messageSetId: '__inbox__',
          timezone: row.timezone || globalTz,
          sendMode: 'broadcast',
          slots: row.slots.map(s => ({
            scheduledDate: s.scheduledDate, startTime: s.startTime,
            emailCount: s.emailCount, intervalMinutes: s.intervalMinutes,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Failed'
        setCampaigns(prev => prev.map(r => r.id === rowId ? { ...r, rowStatus: 'error', error: errMsg } : r))
        toast(errMsg, 'error')
      } else {
        setCampaigns(prev => prev.map(r => r.id === rowId ? { ...r, planId: data.planId, rowStatus: 'scheduled', scheduledCount: data.created, slotsCreated: data.slotsCreated } : r))
        toast('Send scheduled!', 'success')
      }
    } catch {
      setCampaigns(prev => prev.map(r => r.id === rowId ? { ...r, rowStatus: 'error', error: 'Network error' } : r))
    }
    setSubmitting(false)
  }

  // ── Derived for modals ────────────────────────────────────────────────────
  const modalRow     = modal ? (campaigns.find(r => r.id === modal.rowId) ?? null) : null
  const modalInboxes = modalRow ? inboxes.filter(i => i.clientId === modalRow.clientId && (!modalRow.groupId || i.groupId === modalRow.groupId)) : []

  // Stats
  const readyCount     = campaigns.filter(r => isReady(r) && r.rowStatus !== 'scheduled').length
  const scheduledCount = campaigns.filter(r => r.rowStatus === 'scheduled').length
  const errorCount     = campaigns.filter(r => r.rowStatus === 'error').length

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Schedule</h1>
          <p className="page-subtitle">{activeTab === 'builder' ? 'Add send rows, fill each column, then schedule all in one click' : 'Manage and monitor your live sends'}</p>
        </div>
        <div className="flex gap-2" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Tab switcher */}
          <div style={{ display: 'flex', background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: 3, gap: 2 }}>
            <button onClick={() => setActiveTab('builder')} style={{
              padding: '5px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
              background: activeTab === 'builder' ? 'var(--accent)' : 'transparent',
              color: activeTab === 'builder' ? '#fff' : 'var(--text-muted)', transition: 'all 0.15s',
            }}>📋 Builder</button>
            <button onClick={() => { setActiveTab('live'); fetchLivePlans() }} style={{
              padding: '5px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
              background: activeTab === 'live' ? 'var(--accent)' : 'transparent',
              color: activeTab === 'live' ? '#fff' : 'var(--text-muted)', transition: 'all 0.15s',
            }}>📡 Live Sends {livePlans.length > 0 && <span style={{ marginLeft: 4, background: 'rgba(255,255,255,0.3)', borderRadius: 10, padding: '0 6px', fontSize: 10 }}>{livePlans.length}</span>}</button>
          </div>
          {activeTab === 'builder' && (
            <>
              <select className="form-select" style={{ fontSize: 12 }} value={globalTz} onChange={e => setGlobalTz(e.target.value)}>
                {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
              </select>
              <button className="btn btn-ghost" style={{ fontSize: 12, color: 'var(--text-muted)' }}
                onClick={() => { if (confirm('Clear all draft rows?')) { localStorage.removeItem('schedule_campaigns'); setCampaigns([makeRow()]) } }}>
                Clear Drafts
              </button>
              <button className="btn btn-secondary" onClick={addRow}>+ Add Row</button>
              <button className="btn btn-primary" disabled={readyCount === 0 || submitting} onClick={scheduleAll}>
                {submitting ? <><span className="spinner" /> Scheduling...</> : `🚀 Schedule All (${readyCount})`}
              </button>
            </>
          )}
          {activeTab === 'live' && (
            <button className="btn btn-secondary" style={{ fontSize: 12 }} onClick={fetchLivePlans}>↻ Refresh</button>
          )}
        </div>
      </div>

      <div className="page-body">
        {/* ══════════════════ LIVE CAMPAIGNS TAB ══════════════════ */}
        {activeTab === 'live' && (
          <LiveCampaignsTab
            plans={livePlans}
            loading={liveLoading}
            toast={toast}
            onRefresh={fetchLivePlans}
          />
        )}

        {/* ══════════════════ BUILDER TAB ══════════════════ */}
        {activeTab === 'builder' && (<>
        {/* Summary banner */}
        {(scheduledCount > 0 || errorCount > 0) && (
          <div style={{
            padding: '10px 16px', borderRadius: 8, marginBottom: 16, fontSize: 13,
            display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap',
            background: errorCount > 0 ? 'rgba(239,68,68,0.06)' : 'rgba(16,185,129,0.06)',
            border: `1px solid ${errorCount > 0 ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)'}`,
          }}>
            {scheduledCount > 0 && <span>✅ <strong>{scheduledCount}</strong> send{scheduledCount !== 1 ? 's' : ''} scheduled</span>}
            {errorCount > 0 && <span style={{ color: '#ef4444' }}>❌ <strong>{errorCount}</strong> failed — hover ❌ to see reason</span>}
            <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto', fontSize: 12 }} onClick={() => { setActiveTab('live'); fetchLivePlans() }}>View Live Sends →</button>
          </div>
        )}

        {/* ── Campaign Table ── */}
        <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1050 }}>
              <thead>
                <tr>
                  <th style={{ ...TH, width: 44, textAlign: 'center' }}>ST</th>
                  <th style={{ ...TH, minWidth: 170 }}>Plan Name</th>
                  <th style={{ ...TH, minWidth: 140 }}>Client</th>
                  <th style={{ ...TH, minWidth: 130 }}>Sender Group</th>
                  <th style={{ ...TH, width: 95, textAlign: 'center' }}>Senders</th>
                  <th style={{ ...TH, width: 105, textAlign: 'center' }}>Rec. Lists</th>
                  <th style={{ ...TH, width: 120, textAlign: 'center' }}>Schedule</th>
                  <th style={{ ...TH, width: 90, textAlign: 'center', borderRight: 'none' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {campaigns.map((row, idx) => {
                  const rowGroups   = groups.filter(g => g.clientId === row.clientId)
                  const availSenders = inboxes.filter(i => i.clientId === row.clientId && (!row.groupId || i.groupId === row.groupId))
                  const validSlots  = row.slots.filter(s => s.scheduledDate)
                  const slotDates   = validSlots.map(s => s.scheduledDate).sort()
                  const dateLabel   = slotDates.length === 0 ? '' : slotDates.length === 1 ? slotDates[0] : `${slotDates[0].slice(5)} → ${slotDates[slotDates.length - 1].slice(5)}`
                  const done        = row.rowStatus === 'scheduled' || row.rowStatus === 'error'
                  const listRec     = recipientLists.filter(l => row.listIds.includes(l.id)).reduce((s, l) => s + l._count.recipients, 0)

                  const bg = row.rowStatus === 'scheduled' ? 'rgba(16,185,129,0.03)'
                           : row.rowStatus === 'error'     ? 'rgba(239,68,68,0.03)'
                           : idx % 2 === 0 ? 'var(--surface)' : 'rgba(0,0,0,0.012)'

                  return (
                    <tr key={row.id} style={{ background: bg }}>
                      {/* Status */}
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                          <span style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700 }}>{idx + 1}</span>
                          <StatusDot row={row} />
                        </div>
                      </td>

                      {/* Plan Name */}
                      <td style={TD}>
                        <input type="text" disabled={done}
                          value={row.planName}
                          onChange={e => updateRow(row.id, { planName: e.target.value })}
                          placeholder={
                            row.clientId && row.groupId
                              ? `${clients.find(c => c.id === row.clientId)?.name} — ${groups.find(g => g.id === row.groupId)?.name}`
                              : 'Auto-generated…'
                          }
                          style={{ border: 'none', background: 'transparent', fontSize: 12, width: '100%', outline: 'none', color: 'var(--text)', fontStyle: row.planName ? 'normal' : 'italic' }}
                        />
                      </td>

                      {/* Client */}
                      <td style={TD}>
                        <select disabled={done} value={row.clientId} style={{ ...INLINE_SELECT, color: row.clientId ? 'var(--text)' : 'var(--text-muted)' }}
                          onChange={e => updateRow(row.id, { clientId: e.target.value, groupId: '', inboxIds: [] })}>
                          <option value="">Select client…</option>
                          {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      </td>

                      {/* Sender Group */}
                      <td style={TD}>
                        <select disabled={!row.clientId || done} value={row.groupId}
                          style={{ ...INLINE_SELECT, color: row.groupId ? 'var(--text)' : 'var(--text-muted)', opacity: !row.clientId ? 0.4 : 1 }}
                          onChange={e => handleGroupChange(row.id, e.target.value)}>
                          <option value="">{row.clientId ? 'Select group…' : '—'}</option>
                          {rowGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                        </select>
                      </td>

                      {/* Senders */}
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <PillBtn
                          count={row.inboxIds.length}
                          label={row.inboxIds.length > 0 ? `${row.inboxIds.length}/${availSenders.length}` : 'Pick'}
                          color="indigo"
                          disabled={!row.groupId || done}
                          onClick={() => setModal({ kind: 'senders', rowId: row.id })}
                        />
                      </td>

                      {/* Recipient Lists */}
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <PillBtn
                          count={row.listIds.length}
                          label={row.listIds.length > 0 ? `${row.listIds.length} list${row.listIds.length !== 1 ? 's' : ''}` : 'Pick'}
                          color="green"
                          disabled={done}
                          onClick={() => setModal({ kind: 'lists', rowId: row.id })}
                        />
                        {row.listIds.length > 0 && (
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>~{listRec}</div>
                        )}
                      </td>

                      {/* Schedule Slots */}
                      <td style={{ ...TD, textAlign: 'center' }}>
                        <PillBtn
                          count={validSlots.length}
                          label={validSlots.length > 0 ? `${validSlots.length}/${row.slots.length} slot${row.slots.length !== 1 ? 's' : ''}` : 'Add slots'}
                          color="amber"
                          disabled={done}
                          onClick={() => openSlotsModal(row.id)}
                        />
                        {dateLabel && (
                          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>{dateLabel}</div>
                        )}
                      </td>

                      {/* Actions */}
                      <td style={{ ...TD, borderRight: 'none', textAlign: 'center' }}>
                        {row.rowStatus === 'scheduled' && (
                          <span style={{ fontSize: 12, fontWeight: 700, color: '#10b981' }}>{row.scheduledCount} emails</span>
                        )}
                        {row.rowStatus === 'error' && (
                          <span style={{ fontSize: 11, color: '#ef4444' }} title={row.error}>⚠ Error</span>
                        )}
                        <div style={{ display: 'flex', gap: 2, justifyContent: 'center', flexWrap: 'wrap', marginTop: done ? 4 : 0 }}>
                          <button onClick={() => setDetailRowId(row.id)} title="Send Info & Preview"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6366f1', fontSize: 15, padding: '3px 6px', borderRadius: 4, lineHeight: 1 }}>
                            ℹ
                          </button>
                          {!done && (
                            <>
                              {isReady(row) && (
                                <button onClick={() => setDetailRowId(row.id)} title="Preview & Schedule"
                                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6366f1', fontSize: 14, padding: '3px 6px', borderRadius: 4, lineHeight: 1 }}>
                                  👁
                                </button>
                              )}
                              <button onClick={() => duplicateRow(row.id)} title="Duplicate row"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 15, padding: '3px 6px', borderRadius: 4, lineHeight: 1 }}>
                                ⧉
                              </button>
                              <button onClick={() => deleteRow(row.id)} title="Delete row"
                                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 15, padding: '3px 6px', borderRadius: 4, lineHeight: 1 }}>
                                ✕
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Table footer bar */}
          <div style={{
            padding: '9px 14px', background: 'var(--surface)', borderTop: '1px solid var(--border)',
            display: 'flex', alignItems: 'center', gap: 14, fontSize: 12,
          }}>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 12 }} onClick={addRow}>+ Add Send Row</button>
            <span className="text-muted">
              {campaigns.length} row{campaigns.length !== 1 ? 's' : ''} · {readyCount} ready · {scheduledCount} scheduled{errorCount > 0 ? ` · ${errorCount} error` : ''}
            </span>
            <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              {scheduledCount > 0 && <a href="/queue" className="btn btn-secondary" style={{ fontSize: 12 }}>View Queue</a>}
              <button className="btn btn-primary" style={{ fontSize: 12 }} disabled={readyCount === 0 || submitting} onClick={scheduleAll}>
                {submitting ? 'Scheduling…' : `🚀 Schedule All (${readyCount})`}
              </button>
            </div>
          </div>
        </div>

        {/* Legend */}
        <div style={{ display: 'flex', gap: 16, marginTop: 10, fontSize: 11, color: 'var(--text-muted)', alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d1d5db', display: 'inline-block' }} />Draft
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />Ready
          </span>
          <span>✅ Scheduled</span>
          <span>❌ Error (hover for detail)</span>
          <span style={{ marginLeft: 'auto' }}>Tip: ⧉ to duplicate a row</span>
        </div>
      </>)}

      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          MODALS
      ══════════════════════════════════════════════════════════════════════ */}
      {modal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, backdropFilter: 'blur(2px)' }}
          onClick={() => setModal(null)}>
          <div style={{
            background: '#ffffff',
            boxShadow: '0 20px 60px rgba(0,0,0,0.25)',
            borderRadius: 16, padding: 28, width: '100%',
            maxWidth: modal.kind === 'slots' ? 720 : 520,
            maxHeight: '88vh', overflowY: 'auto',
            border: '1px solid rgba(0,0,0,0.08)',
          }} onClick={e => e.stopPropagation()}>

            {/* ── Senders modal ──────────────────────────────────────────── */}
            {modal.kind === 'senders' && modalRow && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <div>
                    <h3 style={{ fontWeight: 700, fontSize: 16, color: '#1a1a2e' }}>Confirm Sender Inboxes</h3>
                    <p style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                      {clients.find(c => c.id === modalRow.clientId)?.name} — {groups.find(g => g.id === modalRow.groupId)?.name}
                    </p>
                  </div>
                  <button onClick={() => setModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#6b7280', lineHeight: 1 }}>✕</button>
                </div>
                {/* Auto-selected note */}
                <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.2)', fontSize: 12, color: '#4338ca' }}>
                  ✅ All <strong>{modalInboxes.length}</strong> inboxes in this group were auto-selected. Deselect any you don't want to include.
                </div>
                <CsvUploadCard
                  key={modalRow.id}
                  light
                  title="Upload Sender CSV"
                  description="Select only the inboxes listed in a CSV file. Inboxes not in the file are deselected."
                  onParsed={entries => {
                    const byEmail = new Map(modalInboxes.map(i => [i.email.toLowerCase(), i.id]))
                    const matchedIds: string[] = []
                    const notInGroup: string[] = []
                    for (const { email } of entries) {
                      const id = byEmail.get(email)
                      if (id) matchedIds.push(id); else notInGroup.push(email)
                    }
                    updateRow(modalRow.id, { inboxIds: matchedIds })
                    setSenderCsvResult(prev => ({ ...prev, [modalRow.id]: { total: entries.length, matched: matchedIds.length, notInGroup } }))
                    toast(`${matchedIds.length} of ${entries.length} sender${entries.length !== 1 ? 's' : ''} from CSV selected`, matchedIds.length > 0 ? 'success' : 'error')
                  }}>
                  {senderCsvResult[modalRow.id] && (() => {
                    const r = senderCsvResult[modalRow.id]
                    return (
                      <>
                        <span>{r.total} email{r.total !== 1 ? 's' : ''} in file · <strong>{r.matched}</strong> inbox{r.matched !== 1 ? 'es' : ''} selected below</span>
                        {r.notInGroup.length > 0 && (
                          <span style={{ color: '#d97706' }}>
                            ⚠ {r.notInGroup.length} not in this group, skipped: {r.notInGroup.slice(0, 3).join(', ')}{r.notInGroup.length > 3 ? '…' : ''}
                          </span>
                        )}
                      </>
                    )
                  })()}
                </CsvUploadCard>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                  <button className="btn btn-ghost btn-sm" onClick={() =>
                    updateRow(modalRow.id, { inboxIds: modalRow.inboxIds.length === modalInboxes.length ? [] : modalInboxes.map(i => i.id) })}>
                    {modalRow.inboxIds.length === modalInboxes.length ? 'Deselect All' : 'Select All'}
                  </button>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>{modalRow.inboxIds.length} of {modalInboxes.length} selected</span>
                </div>
                <div className="scroll-list">
                  {modalInboxes.length === 0
                    ? <div className="empty-state" style={{ padding: 20 }}>No inboxes in this group</div>
                    : modalInboxes.map(ix => (
                      <label key={ix.id} className="checkbox-item" style={{
                        background: modalRow.inboxIds.includes(ix.id) ? 'rgba(99,102,241,0.05)' : '#f9fafb',
                        border: modalRow.inboxIds.includes(ix.id) ? '1px solid rgba(99,102,241,0.3)' : '1px solid #e5e7eb',
                        borderRadius: 8, padding: '10px 14px', marginBottom: 4,
                      }}>
                        <input type="checkbox" checked={modalRow.inboxIds.includes(ix.id)}
                          onChange={() => updateRow(modalRow.id, {
                            inboxIds: modalRow.inboxIds.includes(ix.id)
                              ? modalRow.inboxIds.filter(x => x !== ix.id)
                              : [...modalRow.inboxIds, ix.id]
                          })} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="font-mono" style={{ fontSize: 13, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ix.email}</div>
                          <div style={{ fontSize: 11, marginTop: 2 }}>
                            {ix.defaultMessageSet ? (
                              <span style={{ color: '#4338ca', background: 'rgba(99,102,241,0.1)', padding: '1px 7px', borderRadius: 10, fontWeight: 600 }}>
                                ✉ {ix.defaultMessageSet.name}
                              </span>
                            ) : (
                              <span style={{ color: '#d97706', background: 'rgba(245,158,11,0.12)', padding: '1px 7px', borderRadius: 10, fontWeight: 600 }}>
                                ⚠ No assigned content
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`badge badge-sm ${['connected','demo_connected'].includes(ix.connectionStatus) ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: 10 }}>
                          {ix.connectionStatus === 'demo_connected' ? 'Demo' : ix.connectionStatus}
                        </span>
                      </label>
                    ))}
                </div>
                <button className="btn btn-primary" style={{ marginTop: 16, width: '100%', fontSize: 14 }} onClick={() => setModal(null)}>
                  ✓ Confirm — {modalRow.inboxIds.length} sender{modalRow.inboxIds.length !== 1 ? 's' : ''} selected
                </button>
              </>
            )}

            {/* ── Lists modal ───────────────────────────────────────────── */}
            {modal.kind === 'lists' && modalRow && (() => {
              const rowListFilter = listGroupFilter[modalRow.id] || ''
              // Extract unique "group prefixes" from list names (text before " — " or use full names)
              const listNameGroups = Array.from(new Set(
                recipientLists.map(l => {
                  const parts = l.name.split(' — ')
                  return parts.length > 1 ? parts[0].trim() : 'All'
                })
              )).sort()
              const visibleLists = rowListFilter
                ? recipientLists.filter(l => l.name.startsWith(rowListFilter))
                : recipientLists
              const totalRec = recipientLists.filter(l => modalRow.listIds.includes(l.id)).reduce((s, l) => s + l._count.recipients, 0)
              return (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div>
                      <h3 style={{ fontWeight: 700, fontSize: 16, color: '#1a1a2e' }}>Select Recipient Lists</h3>
                      <p style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>Global lists — independent of client</p>
                    </div>
                    <button onClick={() => setModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: '#6b7280', lineHeight: 1 }}>✕</button>
                  </div>

                  {/* Group filter dropdown */}
                  {listNameGroups.length > 1 && (
                    <div style={{ marginBottom: 12, display: 'flex', gap: 8, alignItems: 'center' }}>
                      <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', whiteSpace: 'nowrap' }}>Filter by group:</label>
                      <select
                        className="form-select"
                        style={{ fontSize: 12, flex: 1 }}
                        value={rowListFilter}
                        onChange={e => setListGroupFilter(prev => ({ ...prev, [modalRow.id]: e.target.value }))}
                      >
                        <option value="">All groups ({recipientLists.length} lists)</option>
                        {listNameGroups.filter(g => g !== 'All').map(g => (
                          <option key={g} value={g}>{g} ({recipientLists.filter(l => l.name.startsWith(g)).length} lists)</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div style={{ marginBottom: 10, padding: '8px 12px', borderRadius: 8, background: 'rgba(16,185,129,0.07)', border: '1px solid rgba(16,185,129,0.25)', fontSize: 12, color: '#065f46' }}>
                    🌐 Recipients are de-duplicated server-side when multiple lists are selected.
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() =>
                      updateRow(modalRow.id, { listIds: modalRow.listIds.length === visibleLists.length ? [] : visibleLists.map(l => l.id) })}>
                      {modalRow.listIds.length === visibleLists.length && visibleLists.length > 0 ? 'Deselect All' : 'Select All'}
                      {rowListFilter ? ' (filtered)' : ''}
                    </button>
                    <span style={{ fontSize: 12, color: '#6b7280' }}>{modalRow.listIds.length} selected · ~{totalRec} recipients</span>
                  </div>
                  <div className="scroll-list">
                    {visibleLists.length === 0
                      ? <div className="empty-state" style={{ padding: 20 }}>No lists. <a href="/recipient-lists">Create one first</a>.</div>
                      : visibleLists.map(list => {
                          const checked = modalRow.listIds.includes(list.id)
                          return (
                            <label key={list.id} className="checkbox-item" style={{
                              background: checked ? 'rgba(16,185,129,0.06)' : '#f9fafb',
                              border: checked ? '1px solid rgba(16,185,129,0.3)' : '1px solid #e5e7eb',
                              borderRadius: 8, padding: '10px 14px', marginBottom: 4,
                            }}>
                              <input type="checkbox" checked={checked} onChange={() =>
                                updateRow(modalRow.id, {
                                  listIds: checked ? modalRow.listIds.filter(x => x !== list.id) : [...modalRow.listIds, list.id]
                                })} />
                              <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: 600, fontSize: 13, color: '#111827', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span>📋 {list.name}</span>
                                  {list.authorizationConfirmed ? (
                                    <span style={{ fontSize: 10, fontWeight: 600, color: '#059669', background: 'rgba(16,185,129,0.12)', padding: '1px 6px', borderRadius: 10 }}>
                                      ✓ Authorized
                                    </span>
                                  ) : (
                                    <span style={{ fontSize: 10, fontWeight: 600, color: '#d97706', background: 'rgba(245,158,11,0.15)', padding: '1px 6px', borderRadius: 10 }}>
                                      ⚠ Not authorized
                                    </span>
                                  )}
                                </div>
                                {list.description && <div style={{ fontSize: 11, color: '#6b7280' }}>{list.description}</div>}
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.1)', padding: '2px 8px', borderRadius: 20 }}>
                                {list._count.recipients}
                              </span>
                            </label>
                          )
                        })}
                  </div>
                  <button className="btn btn-primary" style={{ marginTop: 16, width: '100%', fontSize: 14 }} onClick={() => setModal(null)}>
                    ✓ Done — {modalRow.listIds.length} list{modalRow.listIds.length !== 1 ? 's' : ''} · ~{totalRec} recipients
                  </button>
                </>
              )
            })()}

            {/* ── Slots modal ───────────────────────────────────────────── */}
            {modal.kind === 'slots' && modalRow && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                  <h3 style={{ fontWeight: 700, fontSize: 16 }}>Schedule Slots</h3>
                  <button onClick={() => setModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 20, color: 'var(--text-muted)', lineHeight: 1 }}>✕</button>
                </div>
                <p className="text-muted" style={{ fontSize: 12, marginBottom: 14 }}>
                  {clients.find(c => c.id === modalRow.clientId)?.name} — {groups.find(g => g.id === modalRow.groupId)?.name}
                </p>

                {/* Per-row timezone */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>Timezone</label>
                  <select className="form-select" style={{ fontSize: 12, flex: 1 }}
                    value={modalRow.timezone || globalTz}
                    onChange={e => updateRow(modalRow.id, { timezone: e.target.value })}>
                    {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
                  </select>
                </div>

                <ScheduleConflictWarning slots={modalRow.slots} />

                <div className="slot-list">
                  {(() => {
                    const totalRec = recipientLists.filter(l => modalRow.listIds.includes(l.id)).reduce((s, l) => s + l._count.recipients, 0)
                    const inboxCount = modalRow.inboxIds.length || 1
                    const suggestedCount = totalRec > 0 ? Math.ceil(totalRec / inboxCount) : 0
                    return modalRow.slots.map((slot, i) => (
                      <ScheduleSlotCard
                        key={slot._localId}
                        slot={slot}
                        index={i + 1}
                        timezone={modalRow.timezone || globalTz}
                        suggestion={{ inboxCount }}
                        onUpdate={changes =>
                          updateRow(modalRow.id, { slots: modalRow.slots.map(s => s._localId === slot._localId ? { ...s, ...changes, _errors: undefined } : s) })
                        }
                        onDuplicate={() => {
                          const idx = modalRow.slots.findIndex(s => s._localId === slot._localId)
                          const copy: LocalSlot = { ...slot, _localId: newSlotId(), _errors: undefined }
                          updateRow(modalRow.id, { slots: [...modalRow.slots.slice(0, idx + 1), copy, ...modalRow.slots.slice(idx + 1)] })
                        }}
                        onDelete={() => {
                          if (modalRow.slots.length <= 1) { toast('At least one slot required', 'error'); return }
                          updateRow(modalRow.id, { slots: modalRow.slots.filter(s => s._localId !== slot._localId) })
                        }}
                      />
                    ))
                  })()}
                </div>

                <div className="slot-add-row" style={{ marginTop: 12 }}>
                  <button className="btn btn-ghost" onClick={() => updateRow(modalRow.id, { slots: [...modalRow.slots, makeSlot()] })}>
                    + Add Slot
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowMultiDate(modalRow.id)}>
                    📅 Multiple Dates
                  </button>
                </div>

                <button className="btn btn-primary" style={{ marginTop: 16, width: '100%' }} onClick={() => { setModal(null); setDetailRowId(modalRow.id) }}>
                  Done — {modalRow.slots.filter(s => s.scheduledDate).length}/{modalRow.slots.length} slot{modalRow.slots.length !== 1 ? 's' : ''} configured
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Campaign Detail Panel (inline preview) ── */}
      {detailRowId && activeTab === 'builder' && (() => {
        const dr = campaigns.find(r => r.id === detailRowId)
        if (!dr) return null
        const dClient  = clients.find(c => c.id === dr.clientId)
        const dGroup   = groups.find(g => g.id === dr.groupId)
        const dInboxes = inboxes.filter(i => dr.inboxIds.includes(i.id))
        const dLists   = recipientLists.filter(l => dr.listIds.includes(l.id))
        const validSlots = dr.slots.filter(s => s.scheduledDate && s.startTime)
        const inboxCount = dInboxes.length || 1
        const emailsPerSlot = validSlots.length > 0 ? validSlots[0].emailCount : 0
        const perDay = emailsPerSlot * inboxCount
        const grandTotal = validSlots.reduce((s, slot) => s + slot.emailCount * inboxCount, 0)
        const firstSlot = validSlots.length > 0 ? validSlots.reduce((a, b) =>
          new Date(a.scheduledDate + 'T' + a.startTime).getTime() < new Date(b.scheduledDate + 'T' + b.startTime).getTime() ? a : b) : null
        const lastSlot = validSlots.length > 0 ? validSlots.reduce((a, b) =>
          new Date(a.scheduledDate + 'T' + a.startTime).getTime() > new Date(b.scheduledDate + 'T' + b.startTime).getTime() ? a : b) : null
        const startDt = firstSlot ? new Date(firstSlot.scheduledDate + 'T' + firstSlot.startTime) : null
        const endDt   = lastSlot  ? new Date(new Date(lastSlot.scheduledDate + 'T' + lastSlot.startTime).getTime() + lastSlot.emailCount * (lastSlot.intervalMinutes || 1) * 60000) : null
        const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
        const planName = dr.planName.trim() || ((dClient?.name ?? 'Client') + ' — ' + (dGroup?.name ?? 'Group') + ' — ' + today)
        const msgSet = dr.messageSetId && dr.messageSetId !== '__inbox__' ? messageSets.find(m => m.id === dr.messageSetId) : null
        const contentSummary = msgSet ? msgSet.name : 'Per-Inbox Assigned'
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1100, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: 20, overflowY: 'auto', backdropFilter: 'blur(2px)' }}
            onClick={() => setDetailRowId(null)}>
          <div onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: 1100, margin: 'auto 0', border: '2px solid rgba(99,102,241,0.25)', borderRadius: 16, background: '#fff', boxShadow: '0 4px 24px rgba(0,0,0,0.08)' }}>
            {/* Header */}
            <div style={{ padding: '20px 28px', background: 'linear-gradient(135deg,rgba(99,102,241,0.08) 0%,rgba(79,70,229,0.04) 100%)', borderBottom: '1px solid rgba(99,102,241,0.15)', display: 'flex', alignItems: 'center', gap: 16 }}>
              <button onClick={() => setDetailRowId(null)} style={{ background: 'rgba(99,102,241,0.1)', border: '1px solid rgba(99,102,241,0.25)', borderRadius: 8, padding: '6px 14px', fontSize: 13, fontWeight: 600, cursor: 'pointer', color: '#4338ca', flexShrink: 0 }}>
                ← Back
              </button>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 800, fontSize: 17, color: '#1a1a2e' }}>Send Preview — {planName}</div>
                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>Review all details below, then click Confirm &amp; Schedule</div>
              </div>
              {dr.rowStatus !== 'scheduled' && (
                <button className="btn btn-primary" style={{ fontWeight: 700, fontSize: 14, padding: '10px 24px', flexShrink: 0 }}
                  disabled={submitting || !isReady(dr)} onClick={() => scheduleSingle(detailRowId)}>
                  {submitting ? <><span className="spinner" /> Scheduling…</> : 'Confirm & Schedule'}
                </button>
              )}
              {dr.rowStatus === 'scheduled' && (
                <span style={{ fontSize: 13, fontWeight: 700, color: '#10b981', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 8, padding: '8px 16px' }}>
                  Scheduled — {dr.scheduledCount} emails
                </span>
              )}
            </div>
            {/* Body: two-column */}
            <div style={{ padding: '24px 28px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
              {/* LEFT */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>Send Summary</div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {[
                      { label: 'Client',       value: dClient?.name || '—' },
                      { label: 'Sender Group', value: dGroup?.name  || '—' },
                      { label: 'Timezone',     value: dr.timezone || globalTz },
                      { label: 'Content',      value: contentSummary },
                      { label: 'Emails/Day',   value: inboxCount + ' × ' + emailsPerSlot + ' = ' + perDay },
                      { label: 'Days (Slots)', value: String(validSlots.length) },
                    ].map(item => (
                      <div key={item.label} style={{ background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8, padding: '10px 14px' }}>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 3 }}>{item.label}</div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>{item.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div style={{ padding: '16px 20px', borderRadius: 12, background: 'rgba(99,102,241,0.07)', border: '2px solid rgba(99,102,241,0.2)', textAlign: 'center' }}>
                  <div style={{ fontSize: 11, color: '#6b7280', textTransform: 'uppercase', fontWeight: 700, marginBottom: 4 }}>Grand Total</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: '#4338ca' }}>{grandTotal.toLocaleString()}</div>
                  <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>emails total</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>
                    {inboxCount} inbox{inboxCount !== 1 ? 'es' : ''} × {emailsPerSlot} recipients × {validSlots.length} day{validSlots.length !== 1 ? 's' : ''}
                  </div>
                </div>
                {startDt && endDt && (
                  <div style={{ padding: '14px 18px', borderRadius: 10, background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.25)' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: 3 }}>Sending Starts</div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#065f46' }}>{startDt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                        <div style={{ fontSize: 12, color: '#065f46' }}>at {startDt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: 10, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', marginBottom: 3 }}>Estimated End</div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#065f46' }}>{endDt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                        <div style={{ fontSize: 12, color: '#065f46' }}>at {endDt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</div>
                      </div>
                    </div>
                    <div style={{ fontSize: 11, color: '#6b7280', marginTop: 6 }}>Timezone: {dr.timezone || globalTz}</div>
                  </div>
                )}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>Recipient Lists ({dLists.length})</div>
                  {dLists.length === 0
                    ? <div style={{ fontSize: 12, color: '#9ca3af', fontStyle: 'italic' }}>No lists selected</div>
                    : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {dLists.map(lst => (
                          <div key={lst.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 8, background: 'rgba(16,185,129,0.05)', border: '1px solid rgba(16,185,129,0.2)' }}>
                            <div>
                              <div style={{ fontWeight: 600, fontSize: 13, color: '#111827' }}>{lst.name}</div>
                              {lst.description && <div style={{ fontSize: 11, color: '#6b7280', marginTop: 1 }}>{lst.description}</div>}
                            </div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: '#059669', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: 20, padding: '2px 10px', whiteSpace: 'nowrap' }}>
                              {lst._count.recipients.toLocaleString()} recipients
                            </span>
                          </div>
                        ))}
                      </div>
                  }
                </div>
              </div>
              {/* RIGHT */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>Sender Inboxes ({dInboxes.length})</div>
                  {dInboxes.length === 0
                    ? <div style={{ fontSize: 12, color: '#9ca3af', fontStyle: 'italic' }}>No inboxes selected</div>
                    : <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {dInboxes.map(ix => {
                          const isConn = ['connected', 'demo_connected'].includes((ix.connectionStatus || '').toLowerCase())
                          return (
                            <div key={ix.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 14px', borderRadius: 8, background: '#f9fafb', border: '1px solid #e5e7eb' }}>
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontFamily: 'monospace', fontSize: 13, color: '#1a1a2e', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ix.email}</div>
                                <div style={{ fontSize: 11, marginTop: 3 }}>
                                  {ix.defaultMessageSet ? (
                                    <span style={{ color: '#4338ca', background: 'rgba(99,102,241,0.1)', padding: '1px 7px', borderRadius: 10, fontWeight: 600 }}>
                                      ✉ {ix.defaultMessageSet.name}
                                    </span>
                                  ) : (
                                    <span style={{ color: '#dc2626', background: 'rgba(239,68,68,0.1)', padding: '1px 7px', borderRadius: 10, fontWeight: 600 }}>
                                      ⚠ Missing mail content
                                    </span>
                                  )}
                                </div>
                              </div>
                              <span style={{ fontSize: 11, fontWeight: 700, borderRadius: 20, padding: '2px 10px', whiteSpace: 'nowrap',
                                background: isConn ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.08)',
                                color: isConn ? '#059669' : '#dc2626',
                                border: '1px solid ' + (isConn ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.25)') }}>
                                {ix.connectionStatus === 'demo_connected' ? 'Demo' : ix.connectionStatus || 'Unknown'}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                  }
                </div>
                {validSlots.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 10 }}>Schedule Slots</div>
                    <div style={{ border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden' }}>
                      <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                        <thead><tr style={{ background: '#f3f4f6' }}>
                          {['Date', 'Start', 'Per Inbox', 'Total/Day', 'Interval', 'Est. End'].map(h =>
                            <th key={h} style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 600, color: '#374151', fontSize: 11 }}>{h}</th>
                          )}
                        </tr></thead>
                        <tbody>
                          {validSlots.map((s, i) => {
                            const slotEnd = new Date(s.scheduledDate + 'T' + s.startTime)
                            slotEnd.setMinutes(slotEnd.getMinutes() + s.emailCount * (s.intervalMinutes || 1))
                            return (
                              <tr key={s._localId} style={{ borderTop: '1px solid #e5e7eb', background: i % 2 === 0 ? '#fff' : '#f9fafb' }}>
                                <td style={{ padding: '7px 10px', color: '#1a1a2e' }}>{s.scheduledDate}</td>
                                <td style={{ padding: '7px 10px', color: '#1a1a2e' }}>{s.startTime}</td>
                                <td style={{ padding: '7px 10px', fontWeight: 600, color: '#1a1a2e' }}>{s.emailCount}</td>
                                <td style={{ padding: '7px 10px', fontWeight: 700, color: '#6366f1' }}>{s.emailCount * inboxCount}</td>
                                <td style={{ padding: '7px 10px', color: '#6b7280' }}>{s.intervalMinutes}min</td>
                                <td style={{ padding: '7px 10px', color: '#374151' }}>{slotEnd.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                {dr.rowStatus !== 'scheduled' && (
                  <button className="btn btn-secondary" style={{ alignSelf: 'flex-start', fontSize: 13 }}
                    onClick={() => { setDetailRowId(null); openSlotsModal(dr.id) }}>
                    Edit Slots
                  </button>
                )}
              </div>
            </div>
          </div>
          </div>
        )
      })()}

      {/* Add multiple dates modal */}
      {multiDateRowId && (() => {
        const targetRow = campaigns.find(r => r.id === multiDateRowId)
        if (!targetRow) return null
        return (
          <AddMultipleDatesModal
            onGenerate={newSlots => {
              const generated: LocalSlot[] = newSlots.map(s => ({ ...s, _localId: newSlotId() }))
              updateRow(multiDateRowId, { slots: [...targetRow.slots.filter(s => s.scheduledDate !== ''), ...generated] })
              setMultiDate(null)
            }}
            onClose={() => setMultiDate(null)}
          />
        )
      })()}
    </>
  )

  function setShowMultiDate(id: string | null) { setMultiDate(id) }
}
