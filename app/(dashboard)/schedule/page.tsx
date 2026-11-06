'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'
import ScheduleSlotCard from '@/components/schedule/ScheduleSlotCard'
import AddMultipleDatesModal from '@/components/schedule/AddMultipleDatesModal'
import ScheduleConflictWarning from '@/components/schedule/ScheduleConflictWarning'
import ScheduleSummary from '@/components/schedule/ScheduleSummary'
import SchedulePreview from '@/components/schedule/SchedulePreview'
import type { SlotConfig } from '@/lib/scheduleEngine'

interface Client { id: string; name: string }
interface Group { id: string; name: string; clientId: string }
interface Inbox { id: string; email: string; clientId: string; groupId?: string; connectionStatus: string; status: string }
interface Recipient { id: string; email: string; name?: string; status: string; clientId?: string; groupLabel?: string }
interface MessageSet { id: string; name: string; subject: string; message: string; replyTo?: string }

interface LocalSlot extends SlotConfig {
  _localId: string
  _errors?: string[]
}

interface PreviewJob {
  jobIndex: number
  slotIndex: number
  inboxEmail: string
  recipientEmail: string
  messageSetName: string
  messageSetSubject: string
  scheduledAt: string
}

interface PreviewMeta {
  totalCount: number
  totalSlots: number
  firstScheduled?: string
  lastScheduled?: string
  messageSet: { name: string; subject: string }
}

const STEPS = ['Client', 'Group', 'Senders', 'Recipients', 'Message', 'Schedule']

let _localIdCounter = 0
function newLocalId() { return `slot-${++_localIdCounter}` }

function makeSlot(overrides: Partial<SlotConfig> = {}): LocalSlot {
  return {
    _localId: newLocalId(),
    scheduledDate: '',
    startTime: '09:30',
    emailCount: 5,
    intervalMinutes: 5,
    ...overrides,
  }
}

const TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' },
  { value: 'America/New_York', label: 'America/New_York (EST)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST)' },
  { value: 'Europe/London', label: 'Europe/London (GMT)' },
  { value: 'UTC', label: 'UTC' },
]

export default function SchedulePage() {
  const { toast } = useToast()
  const [step, setStep] = useState(0)

  // Data
  const [clients, setClients] = useState<Client[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [inboxes, setInboxes] = useState<Inbox[]>([])
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [messageSets, setMessageSets] = useState<MessageSet[]>([])

  // Wizard selections
  const [selectedClient, setSelectedClient] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('')
  const [selectedInboxes, setSelectedInboxes] = useState<string[]>([])
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([])
  const [selectedMessageSet, setSelectedMessageSet] = useState('')
  const [filterRecipientGroup, setFilterRecipientGroup] = useState('') // filter inside recipients step

  // Schedule Plan
  const [planName, setPlanName] = useState('')
  const [timezone, setTimezone] = useState('Asia/Kolkata')
  const sendMode = 'broadcast'
  const [slots, setSlots] = useState<LocalSlot[]>([makeSlot()])
  const [showMultiDateModal, setShowMultiDateModal] = useState(false)

  // Preview + confirm
  const [preview, setPreview] = useState<PreviewJob[] | null>(null)
  const [previewMeta, setPreviewMeta] = useState<PreviewMeta | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [confirmedCount, setConfirmedCount] = useState(0)

  const fetchData = useCallback(async () => {
    const [cl, gr, ix, re, ms] = await Promise.all([
      fetch('/api/clients').then(r => r.json()),
      fetch('/api/groups').then(r => r.json()),
      fetch('/api/inboxes').then(r => r.json()),
      fetch('/api/recipients').then(r => r.json()),
      fetch('/api/message-sets').then(r => r.json()),
    ])
    setClients(Array.isArray(cl) ? cl : [])
    setGroups(Array.isArray(gr) ? gr : [])
    setInboxes(Array.isArray(ix) ? ix : [])
    setRecipients(Array.isArray(re) ? re : [])
    setMessageSets(Array.isArray(ms) ? ms : [])
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  // Auto-suggest plan name when entering step 5
  useEffect(() => {
    if (step === 5 && !planName) {
      const client = clients.find(c => c.id === selectedClient)
      const group = groups.find(g => g.id === selectedGroup)
      const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
      if (client && group) {
        setPlanName(`${client.name} — ${group.name} — ${today}`)
      }
      setPreview(null)
    }
  }, [step])

  // Reset email count per slot to spread across recipients
  useEffect(() => {
    if (step === 5 && selectedRecipients.length > 0) {
      setSlots(prev => prev.map((s, i) => ({
        ...s,
        emailCount: i === 0 ? Math.min(selectedRecipients.length, 5) : s.emailCount,
      })))
      setPreview(null)
    }
  }, [step, selectedRecipients.length])

  const filteredGroups = groups.filter(g => g.clientId === selectedClient)
  const filteredInboxes = inboxes.filter(i => i.clientId === selectedClient && (!selectedGroup || i.groupId === selectedGroup))

  // ── Recipients are GLOBAL (not client-scoped) ─────────────────────────────
  // Collect all unique groupLabels across all recipients for the filter dropdown
  const allRecipientGroups = Array.from(
    new Set(recipients.filter(r => r.groupLabel).map(r => r.groupLabel as string))
  ).sort()
  const activeRecipients = recipients.filter(r =>
    r.status === 'active' &&
    (!filterRecipientGroup || r.groupLabel === filterRecipientGroup)
  )

  const selectedMsgSet = messageSets.find(m => m.id === selectedMessageSet)

  const toggleInbox = (id: string) => setSelectedInboxes(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  const toggleRecipient = (id: string) => setSelectedRecipients(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  const toggleAllInboxes = () => setSelectedInboxes(selectedInboxes.length === filteredInboxes.length ? [] : filteredInboxes.map(i => i.id))
  const toggleAllRecipients = () => setSelectedRecipients(selectedRecipients.length === activeRecipients.length ? [] : activeRecipients.map(r => r.id))

  const canNext = [
    selectedClient,
    selectedGroup,
    selectedInboxes.length > 0,
    selectedRecipients.length > 0,
    selectedMessageSet,
    slots.length > 0,
  ]

  // Slot CRUD
  const addSlot = () => {
    setSlots(prev => [...prev, makeSlot()])
    setPreview(null)
  }

  const updateSlot = (localId: string, changes: Partial<SlotConfig>) => {
    setSlots(prev => prev.map(s => s._localId === localId ? { ...s, ...changes, _errors: undefined } : s))
    setPreview(null)
  }

  const duplicateSlot = (localId: string) => {
    const idx = slots.findIndex(s => s._localId === localId)
    if (idx === -1) return
    const copy: LocalSlot = { ...slots[idx], _localId: newLocalId(), _errors: undefined }
    setSlots(prev => [...prev.slice(0, idx + 1), copy, ...prev.slice(idx + 1)])
    setPreview(null)
  }

  const deleteSlot = (localId: string) => {
    if (slots.length === 1) { toast('At least one slot is required', 'error'); return }
    setSlots(prev => prev.filter(s => s._localId !== localId))
    setPreview(null)
  }

  const addMultipleSlots = (newSlots: Omit<SlotConfig, 'slotId'>[]) => {
    const generated: LocalSlot[] = newSlots.map(s => ({ ...s, _localId: newLocalId() }))
    setSlots(prev => [...prev.filter(s => s.scheduledDate !== ''), ...generated])
    setShowMultiDateModal(false)
    setPreview(null)
  }

  const generatePreview = async () => {
    // Client-side validation
    let hasErrors = false
    const validated = slots.map(slot => {
      const errors: string[] = []
      if (!slot.scheduledDate) errors.push('Date is required')
      if (!slot.startTime) errors.push('Start time is required')
      if (!slot.emailCount || slot.emailCount < 1) errors.push('At least 1 email required')
      if (errors.length) hasErrors = true
      return { ...slot, _errors: errors.length ? errors : undefined }
    })
    setSlots(validated)
    if (hasErrors) { toast('Fix slot errors before generating preview', 'error'); return }

    setPreviewing(true)
    try {
      const res = await fetch('/api/schedule/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: selectedClient,
          groupId: selectedGroup,
          inboxIds: selectedInboxes,
          recipientIds: selectedRecipients,
          messageSetId: selectedMessageSet,
          timezone,
          sendMode,
          slots: slots.map(s => ({
            scheduledDate: s.scheduledDate,
            startTime: s.startTime,
            emailCount: s.emailCount,
            intervalMinutes: s.intervalMinutes,
            messageSetId: s.messageSetId,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.slotErrors) {
          // Mark per-slot errors
          const validated2 = slots.map((s, i) => ({
            ...s,
            _errors: data.slotErrors[i] || s._errors,
          }))
          setSlots(validated2)
        }
        toast(data.error || 'Preview failed', 'error')
        return
      }
      setPreview(data.preview)
      setPreviewMeta(data)
    } catch { toast('Failed to generate preview', 'error') }
    finally { setPreviewing(false) }
  }

  const confirmSchedule = async () => {
    if (!preview) return
    setConfirming(true)
    try {
      const res = await fetch('/api/schedule/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planName,
          clientId: selectedClient,
          groupId: selectedGroup,
          inboxIds: selectedInboxes,
          recipientIds: selectedRecipients,
          messageSetId: selectedMessageSet,
          timezone,
          sendMode,
          slots: slots.map(s => ({
            scheduledDate: s.scheduledDate,
            startTime: s.startTime,
            emailCount: s.emailCount,
            intervalMinutes: s.intervalMinutes,
            messageSetId: s.messageSetId,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) { toast(data.error || 'Failed to create schedule', 'error'); return }
      setConfirmedCount(data.created)
      setConfirmed(true)
      toast(`${data.created} email(s) scheduled across ${data.slotsCreated} slot(s)!`, 'success')
    } catch { toast('Failed to confirm schedule', 'error') }
    finally { setConfirming(false) }
  }

  const reset = () => {
    setStep(0)
    setSelectedClient(''); setSelectedGroup(''); setSelectedInboxes([])
    setSelectedRecipients([]); setSelectedMessageSet('')
    setFilterRecipientGroup('')
    setPlanName(''); setSlots([makeSlot()])
    setPreview(null); setConfirmed(false)
  }

  // ── Confirmed screen ──────────────────────────────────────────────────────
  if (confirmed) return (
    <>
      <div className="page-header"><h1 className="page-title">Schedule</h1></div>
      <div className="page-body">
        <div className="card" style={{ textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Schedule Plan Created!</h2>
          <p className="text-muted" style={{ marginBottom: 4 }}>
            <strong>{planName}</strong>
          </p>
          <p className="text-muted">
            {slots.length} schedule slot{slots.length !== 1 ? 's' : ''} created · {confirmedCount} email{confirmedCount !== 1 ? 's' : ''} queued.
            The worker will process them at the scheduled times.
          </p>
          <div className="flex gap-2 mt-4" style={{ justifyContent: 'center', marginTop: 20 }}>
            <a href="/queue" className="btn btn-primary">View Queue</a>
            <button className="btn btn-secondary" onClick={reset}>Schedule More</button>
          </div>
        </div>
      </div>
    </>
  )

  // ── Main wizard ───────────────────────────────────────────────────────────
  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Schedule</h1>
        <p className="page-subtitle">Create a new schedule plan with multiple sending slots</p>
      </div>
      <div className="page-body">
        {/* Steps */}
        <div className="steps">
          {STEPS.map((s, i) => (
            <button key={s} className={`step ${i === step ? 'active' : i < step ? 'done' : ''}`}
              onClick={() => i < step && setStep(i)}>
              <span className="step-number">{i < step ? '✓' : i + 1}</span>
              {s}
            </button>
          ))}
        </div>

        {/* Step 0: Client */}
        {step === 0 && (
          <div className="card">
            <h3 className="section-title mb-3">Step 1 — Select Client</h3>
            <div className="form-group" style={{ maxWidth: 320 }}>
              <label className="form-label">Client</label>
              <select className="form-select" value={selectedClient} onChange={e => { setSelectedClient(e.target.value); setSelectedGroup('') }}>
                <option value="">Select a client...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <button className="btn btn-primary mt-3" disabled={!canNext[0]} onClick={() => setStep(1)}>Next →</button>
          </div>
        )}

        {/* Step 1: Group */}
        {step === 1 && (
          <div className="card">
            <h3 className="section-title mb-3">Step 2 — Select Group</h3>
            <div className="form-group" style={{ maxWidth: 320 }}>
              <label className="form-label">Group (for {clients.find(c => c.id === selectedClient)?.name})</label>
              <select className="form-select" value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)}>
                <option value="">Select a group...</option>
                {filteredGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div className="flex gap-2 mt-3">
              <button className="btn btn-secondary" onClick={() => setStep(0)}>← Back</button>
              <button className="btn btn-primary" disabled={!canNext[1]} onClick={() => setStep(2)}>Next →</button>
            </div>
          </div>
        )}

        {/* Step 2: Senders */}
        {step === 2 && (
          <div className="card">
            <h3 className="section-title mb-3">Step 3 — Select Sender Inboxes</h3>
            <div className="flex gap-2 mb-3" style={{ alignItems: 'center' }}>
              <button className="btn btn-ghost btn-sm" onClick={toggleAllInboxes}>
                {selectedInboxes.length === filteredInboxes.length ? 'Deselect All' : 'Select All'}
              </button>
              <span className="text-muted text-sm">{selectedInboxes.length} selected</span>
            </div>
            <div className="scroll-list">
              {filteredInboxes.length === 0 ? (
                <div className="empty-state" style={{ padding: 20 }}>No inboxes in this group</div>
              ) : filteredInboxes.map(ix => (
                <label key={ix.id} className="checkbox-item">
                  <input type="checkbox" checked={selectedInboxes.includes(ix.id)} onChange={() => toggleInbox(ix.id)} />
                  <span className="font-mono" style={{ flex: 1 }}>{ix.email}</span>
                  <span className={`badge badge-sm ${ix.connectionStatus === 'demo_connected' || ix.connectionStatus === 'connected' ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: 10 }}>
                    {ix.connectionStatus === 'demo_connected' ? 'Demo' : ix.connectionStatus}
                  </span>
                </label>
              ))}
            </div>
            <div className="flex gap-2 mt-3">
              <button className="btn btn-secondary" onClick={() => setStep(1)}>← Back</button>
              <button className="btn btn-primary" disabled={!canNext[2]} onClick={() => setStep(3)}>Next →</button>
            </div>
          </div>
        )}

        {/* Step 3: Recipients */}
        {step === 3 && (
          <div className="card">
            <h3 className="section-title mb-3">Step 4 — Select Recipients</h3>

            {/* Global recipients note + group-label filter */}
            <div style={{
              marginBottom: 14, padding: '10px 14px', borderRadius: 8,
              background: 'rgba(16,185,129,0.07)', border: '1px solid rgba(16,185,129,0.25)',
              fontSize: 13, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap',
            }}>
              <span>🌐</span>
              <span style={{ flex: 1 }}>
                Showing <strong>all recipients</strong> — independent of the selected client.
                Use the filter below to narrow by recipient group.
              </span>
              <select
                className="form-select"
                style={{ minWidth: 190, fontSize: 12 }}
                value={filterRecipientGroup}
                onChange={e => { setFilterRecipientGroup(e.target.value); setSelectedRecipients([]) }}
              >
                <option value="">All groups ({recipients.filter(r => r.status === 'active').length} active)</option>
                {allRecipientGroups.map(g => (
                  <option key={g} value={g}>
                    {g} ({recipients.filter(r => r.status === 'active' && r.groupLabel === g).length})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2 mb-3" style={{ alignItems: 'center' }}>
              <button className="btn btn-ghost btn-sm" onClick={toggleAllRecipients}>
                {selectedRecipients.length === activeRecipients.length && activeRecipients.length > 0 ? 'Deselect All' : 'Select All'}
              </button>
              <span className="text-muted text-sm">{selectedRecipients.length} selected</span>
            </div>

            <div className="scroll-list">
              {activeRecipients.length === 0 ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  <p style={{ marginBottom: 8 }}>No active recipients found{filterRecipientGroup ? ` in group "${filterRecipientGroup}"` : ''}.</p>
                  <p className="text-muted text-sm">
                    Go to the <strong>Recipients</strong> tab to add recipients.
                  </p>
                </div>
              ) : activeRecipients.map(r => (
                <label key={r.id} className="checkbox-item">
                  <input type="checkbox" checked={selectedRecipients.includes(r.id)} onChange={() => toggleRecipient(r.id)} />
                  <span className="font-mono" style={{ flex: 1 }}>{r.email}</span>
                  {r.name && <span className="text-muted text-sm">{r.name}</span>}
                  {r.groupLabel && (
                    <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'rgba(99,102,241,0.12)', color: 'var(--accent)', fontWeight: 600 }}>
                      {r.groupLabel}
                    </span>
                  )}
                </label>
              ))}
            </div>
            <div className="flex gap-2 mt-3">
              <button className="btn btn-secondary" onClick={() => setStep(2)}>← Back</button>
              <button className="btn btn-primary" disabled={!canNext[3]} onClick={() => setStep(4)}>Next →</button>
            </div>
          </div>
        )}

        {/* Step 4: Message */}
        {step === 4 && (
          <div className="card">
            <h3 className="section-title mb-3">Step 5 — Select Message Set</h3>
            <div className="form-group" style={{ maxWidth: 320 }}>
              <label className="form-label">Message Set</label>
              <select className="form-select" value={selectedMessageSet} onChange={e => setSelectedMessageSet(e.target.value)}>
                <option value="">Select a message set...</option>
                {messageSets.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            {selectedMsgSet && (
              <div className="card-sm mt-3" style={{ marginTop: 16 }}>
                <div className="text-muted text-sm" style={{ marginBottom: 4 }}>Subject</div>
                <div style={{ fontWeight: 600, marginBottom: 10 }}>{selectedMsgSet.subject}</div>
                <div className="text-muted text-sm" style={{ marginBottom: 4 }}>Message Preview</div>
                <div className="email-body" style={{ maxHeight: 150 }}>{selectedMsgSet.message}</div>
                {selectedMsgSet.replyTo && (
                  <div className="text-muted text-sm mt-2">Reply-To: <span className="font-mono">{selectedMsgSet.replyTo}</span></div>
                )}
              </div>
            )}
            <div className="flex gap-2 mt-3" style={{ marginTop: 16 }}>
              <button className="btn btn-secondary" onClick={() => setStep(3)}>← Back</button>
              <button className="btn btn-primary" disabled={!canNext[4]} onClick={() => setStep(5)}>Next →</button>
            </div>
          </div>
        )}

        {/* Step 5: Schedule Plan */}
        {step === 5 && (
          <div>
            {/* Plan Header Card */}
            <div className="card mb-4" style={{ marginBottom: 16 }}>
              <h3 className="section-title mb-3">Step 6 — Schedule Plan</h3>

              {/* Inherited context */}
              <div className="plan-context-bar">
                <span className="plan-context-item">
                  <span className="plan-context-label">Client</span>
                  <span className="plan-context-value">{clients.find(c => c.id === selectedClient)?.name}</span>
                </span>
                <span className="plan-context-sep">·</span>
                <span className="plan-context-item">
                  <span className="plan-context-label">Group</span>
                  <span className="plan-context-value">{groups.find(g => g.id === selectedGroup)?.name}</span>
                </span>
                <span className="plan-context-sep">·</span>
                <span className="plan-context-item">
                  <span className="plan-context-label">Senders</span>
                  <span className="plan-context-value">{selectedInboxes.length}</span>
                </span>
                <span className="plan-context-sep">·</span>
                <span className="plan-context-item">
                  <span className="plan-context-label">Recipients</span>
                  <span className="plan-context-value">{selectedRecipients.length}</span>
                </span>
                <span className="plan-context-sep">·</span>
                <span className="plan-context-item">
                  <span className="plan-context-label">Message</span>
                  <span className="plan-context-value">{messageSets.find(m => m.id === selectedMessageSet)?.name}</span>
                </span>
              </div>

              <div className="two-col" style={{ marginTop: 20 }}>
                <div className="form-group">
                  <label className="form-label">Plan Name *</label>
                  <input
                    className="form-input"
                    type="text"
                    placeholder="e.g. Client A — Group 1 — August Campaign"
                    value={planName}
                    onChange={e => setPlanName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Timezone</label>
                  <select className="form-select" value={timezone} onChange={e => { setTimezone(e.target.value); setPreview(null) }}>
                    {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
                  </select>
                </div>
              </div>

              {/* Send Mode: Broadcast only */}
              <div style={{
                marginTop: 16, padding: '12px 16px', borderRadius: 10,
                background: 'rgba(99,102,241,0.08)', border: '1.5px solid rgba(99,102,241,0.25)',
                display: 'flex', alignItems: 'center', gap: 12,
              }}>
                <span style={{ fontSize: 22 }}>📢</span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>Broadcast Mode</div>
                  <div className="text-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    Every sender sends to every recipient ·{' '}
                    <strong>{selectedInboxes.length} × {selectedRecipients.length} = {selectedInboxes.length * selectedRecipients.length} emails</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Schedule Slots */}
            <div className="card mb-4" style={{ marginBottom: 16 }}>
              <div className="section-header" style={{ marginBottom: 16 }}>
                <span className="section-title">Schedule Slots</span>
                <span className="text-muted text-sm">{slots.length} slot{slots.length !== 1 ? 's' : ''}</span>
              </div>

              {/* Conflict warning */}
              <ScheduleConflictWarning slots={slots} />

              {/* Slot cards */}
              <div className="slot-list">
                {slots.map((slot, i) => (
                  <ScheduleSlotCard
                    key={slot._localId}
                    slot={slot}
                    index={i + 1}
                    messageSets={messageSets}
                    defaultMessageSetId={selectedMessageSet}
                    timezone={timezone}
                    onUpdate={(changes) => updateSlot(slot._localId, changes)}
                    onDuplicate={() => duplicateSlot(slot._localId)}
                    onDelete={() => deleteSlot(slot._localId)}
                  />
                ))}
              </div>

              {/* Add slot actions */}
              <div className="slot-add-row">
                <button className="btn btn-ghost" onClick={addSlot}>
                  + Add Schedule Slot
                </button>
                <button className="btn btn-ghost" onClick={() => setShowMultiDateModal(true)}>
                  📅 Add Multiple Dates
                </button>
              </div>
            </div>

            {/* Summary */}
            <ScheduleSummary
              slots={slots}
              timezone={timezone}
              sendMode={sendMode}
              inboxCount={selectedInboxes.length}
              recipientCount={selectedRecipients.length}
            />

            {/* Actions */}
            <div className="flex gap-2" style={{ marginTop: 16, marginBottom: 16 }}>
              <button className="btn btn-secondary" onClick={() => setStep(4)}>← Back</button>
              <button
                className="btn btn-primary"
                onClick={generatePreview}
                disabled={previewing || !planName.trim() || slots.length === 0}
              >
                {previewing ? <><span className="spinner" /> Generating...</> : 'Generate Preview'}
              </button>
            </div>

            {/* Preview */}
            {preview && previewMeta && (
              <div className="card">
                <div className="section-header" style={{ marginBottom: 16 }}>
                  <span className="section-title">Schedule Preview</span>
                  <span className="text-muted text-sm">{previewMeta.totalCount} email{previewMeta.totalCount !== 1 ? 's' : ''} across {previewMeta.totalSlots} slot{previewMeta.totalSlots !== 1 ? 's' : ''}</span>
                </div>

                <SchedulePreview
                  preview={preview}
                  meta={previewMeta}
                  timezone={timezone}
                  planName={planName}
                />

                <div className="warning-box" style={{ marginTop: 16, marginBottom: 16 }}>
                  Review the schedule above. Click <strong>Confirm & Schedule</strong> to create these queue entries.
                </div>
                <button className="btn btn-primary btn-lg" onClick={confirmSchedule} disabled={confirming}>
                  {confirming
                    ? <><span className="spinner" /> Scheduling...</>
                    : `✓ Confirm & Schedule (${preview.length} emails)`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add Multiple Dates Modal */}
      {showMultiDateModal && (
        <AddMultipleDatesModal
          onGenerate={addMultipleSlots}
          onClose={() => setShowMultiDateModal(false)}
        />
      )}
    </>
  )
}
