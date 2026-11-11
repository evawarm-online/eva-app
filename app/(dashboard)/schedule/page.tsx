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
interface MessageSet { id: string; name: string; subject: string; message: string; replyTo?: string }
interface RecipientList { id: string; name: string; description?: string; _count: { recipients: number } }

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

interface BatchCampaign {
  id: string
  planName: string
  clientId: string
  clientName: string
  groupId: string
  groupName: string
  inboxIds: string[]
  recipientListIds: string[]
  recipientListNames: string[]
  estimatedRecipients: number
  messageSetId: string
  messageSetName: string
  timezone: string
  slots: LocalSlot[]
  preview: PreviewJob[]
  previewMeta: PreviewMeta
}

interface BatchResult {
  planName: string
  clientName: string
  created: number
  slotsCreated: number
  error?: string
}

const STEPS = ['Client', 'Group', 'Senders', 'Recipient Lists', 'Content', 'Schedule']

let _localIdCounter = 0
function newLocalId() { return `slot-${++_localIdCounter}` }
let _batchIdCounter = 0
function newBatchId() { return `batch-${++_batchIdCounter}` }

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

  // ── Data ─────────────────────────────────────────────────────────────────
  const [clients, setClients] = useState<Client[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [inboxes, setInboxes] = useState<Inbox[]>([])
  const [messageSets, setMessageSets] = useState<MessageSet[]>([])
  const [recipientLists, setRecipientLists] = useState<RecipientList[]>([])

  // ── Wizard selections ─────────────────────────────────────────────────────
  const [selectedClient, setSelectedClient] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('')
  const [selectedInboxes, setSelectedInboxes] = useState<string[]>([])
  const [selectedLists, setSelectedLists] = useState<string[]>([])
  const [selectedMessageSet, setSelectedMessageSet] = useState('')

  // ── Schedule plan ─────────────────────────────────────────────────────────
  const [planName, setPlanName] = useState('')
  const [timezone, setTimezone] = useState('Asia/Kolkata')
  const sendMode = 'broadcast'
  const [slots, setSlots] = useState<LocalSlot[]>([makeSlot()])
  const [showMultiDateModal, setShowMultiDateModal] = useState(false)

  // ── Preview / single confirm ──────────────────────────────────────────────
  const [preview, setPreview] = useState<PreviewJob[] | null>(null)
  const [previewMeta, setPreviewMeta] = useState<PreviewMeta | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [confirmedCount, setConfirmedCount] = useState(0)

  // ── Batch ─────────────────────────────────────────────────────────────────
  const [batch, setBatch] = useState<BatchCampaign[]>([])
  const [submittingAll, setSubmittingAll] = useState(false)
  const [batchResults, setBatchResults] = useState<BatchResult[] | null>(null)

  // ── Fetch data ────────────────────────────────────────────────────────────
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

  // Auto-suggest plan name on entering step 5
  useEffect(() => {
    if (step === 5 && !planName) {
      const client = clients.find(c => c.id === selectedClient)
      const group = groups.find(g => g.id === selectedGroup)
      const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
      if (client && group) setPlanName(`${client.name} — ${group.name} — ${today}`)
      setPreview(null)
    }
  }, [step])

  // ── Derived ───────────────────────────────────────────────────────────────
  const filteredGroups = groups.filter(g => g.clientId === selectedClient)
  const filteredInboxes = inboxes.filter(i =>
    i.clientId === selectedClient && (!selectedGroup || i.groupId === selectedGroup)
  )
  const estimatedRecipientCount = recipientLists
    .filter(l => selectedLists.includes(l.id))
    .reduce((sum, l) => sum + l._count.recipients, 0)
  const selectedMsgSet = messageSets.find(m => m.id === selectedMessageSet)

  const toggleInbox = (id: string) =>
    setSelectedInboxes(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  const toggleAllInboxes = () =>
    setSelectedInboxes(selectedInboxes.length === filteredInboxes.length ? [] : filteredInboxes.map(i => i.id))

  const canNext = [
    selectedClient,
    selectedGroup,
    selectedInboxes.length > 0,
    selectedLists.length > 0,
    selectedMessageSet,
    slots.length > 0,
  ]

  // ── Slot CRUD ─────────────────────────────────────────────────────────────
  const addSlot = () => { setSlots(prev => [...prev, makeSlot()]); setPreview(null) }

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

  // ── Generate preview ──────────────────────────────────────────────────────
  const generatePreview = async () => {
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
          clientId: selectedClient, groupId: selectedGroup,
          inboxIds: selectedInboxes, recipientListIds: selectedLists,
          messageSetId: selectedMessageSet, timezone, sendMode,
          slots: slots.map(s => ({
            scheduledDate: s.scheduledDate, startTime: s.startTime,
            emailCount: s.emailCount, intervalMinutes: s.intervalMinutes,
            messageSetId: s.messageSetId,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        if (data.slotErrors)
          setSlots(slots.map((s, i) => ({ ...s, _errors: data.slotErrors[i] || s._errors })))
        toast(data.error || 'Preview failed', 'error')
        return
      }
      setPreview(data.preview)
      setPreviewMeta(data)
    } catch { toast('Failed to generate preview', 'error') }
    finally { setPreviewing(false) }
  }

  // ── Wizard reset (keeps batch intact) ────────────────────────────────────
  const resetWizard = () => {
    setStep(0)
    setSelectedClient(''); setSelectedGroup(''); setSelectedInboxes([])
    setSelectedLists([]); setSelectedMessageSet('')
    setPlanName(''); setSlots([makeSlot()])
    setPreview(null); setPreviewMeta(null)
  }

  // ── Add current campaign to batch ─────────────────────────────────────────
  const addToBatch = () => {
    if (!preview || !previewMeta) { toast('Generate a preview first', 'error'); return }
    const client = clients.find(c => c.id === selectedClient)
    const group = groups.find(g => g.id === selectedGroup)
    const msgSet = messageSets.find(m => m.id === selectedMessageSet)
    const listNames = recipientLists.filter(l => selectedLists.includes(l.id)).map(l => l.name)

    setBatch(prev => [...prev, {
      id: newBatchId(),
      planName,
      clientId: selectedClient, clientName: client?.name ?? '',
      groupId: selectedGroup, groupName: group?.name ?? '',
      inboxIds: selectedInboxes,
      recipientListIds: selectedLists, recipientListNames: listNames,
      estimatedRecipients: estimatedRecipientCount,
      messageSetId: selectedMessageSet, messageSetName: msgSet?.name ?? '',
      timezone, slots: [...slots], preview, previewMeta,
    }])

    resetWizard()
    toast(`"${planName}" added to batch! Configure another or confirm all.`, 'success')
  }

  // ── Confirm single (no batch) ─────────────────────────────────────────────
  const confirmSchedule = async () => {
    if (!preview) return
    setConfirming(true)
    try {
      const res = await fetch('/api/schedule/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planName, clientId: selectedClient, groupId: selectedGroup,
          inboxIds: selectedInboxes, recipientListIds: selectedLists,
          messageSetId: selectedMessageSet, timezone, sendMode,
          slots: slots.map(s => ({
            scheduledDate: s.scheduledDate, startTime: s.startTime,
            emailCount: s.emailCount, intervalMinutes: s.intervalMinutes,
            messageSetId: s.messageSetId,
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) { toast(data.error || 'Failed to create schedule', 'error'); return }
      setConfirmedCount(data.created)
      setConfirmed(true)
      toast(`${data.created} email(s) scheduled!`, 'success')
    } catch { toast('Failed to confirm schedule', 'error') }
    finally { setConfirming(false) }
  }

  // ── Confirm all batch campaigns ───────────────────────────────────────────
  const confirmAllBatch = async () => {
    if (batch.length === 0) return
    setSubmittingAll(true)
    const results: BatchResult[] = []

    for (const campaign of batch) {
      try {
        const res = await fetch('/api/schedule/plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planName: campaign.planName,
            clientId: campaign.clientId, groupId: campaign.groupId,
            inboxIds: campaign.inboxIds, recipientListIds: campaign.recipientListIds,
            messageSetId: campaign.messageSetId,
            timezone: campaign.timezone, sendMode: 'broadcast',
            slots: campaign.slots.map(s => ({
              scheduledDate: s.scheduledDate, startTime: s.startTime,
              emailCount: s.emailCount, intervalMinutes: s.intervalMinutes,
              messageSetId: s.messageSetId,
            })),
          }),
        })
        const data = await res.json()
        if (!res.ok) {
          results.push({ planName: campaign.planName, clientName: campaign.clientName, created: 0, slotsCreated: 0, error: data.error || 'Failed' })
        } else {
          results.push({ planName: campaign.planName, clientName: campaign.clientName, created: data.created, slotsCreated: data.slotsCreated })
        }
      } catch {
        results.push({ planName: campaign.planName, clientName: campaign.clientName, created: 0, slotsCreated: 0, error: 'Network error' })
      }
    }

    setSubmittingAll(false)
    setBatchResults(results)
  }

  // ── Full reset ────────────────────────────────────────────────────────────
  const resetAll = () => {
    resetWizard()
    setConfirmed(false)
    setBatch([])
    setBatchResults(null)
  }

  // ── Batch results screen ──────────────────────────────────────────────────
  if (batchResults) {
    const totalEmails = batchResults.reduce((s, r) => s + r.created, 0)
    const totalSlots = batchResults.reduce((s, r) => s + r.slotsCreated, 0)
    const failed = batchResults.filter(r => r.error)
    return (
      <>
        <div className="page-header"><h1 className="page-title">Schedule</h1></div>
        <div className="page-body">
          <div className="card" style={{ padding: 32, maxWidth: 640, margin: '0 auto' }}>
            <div style={{ textAlign: 'center', marginBottom: 28 }}>
              <div style={{ fontSize: 52, marginBottom: 10 }}>{failed.length === 0 ? '🚀' : '⚠️'}</div>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>
                {failed.length === 0
                  ? `All ${batchResults.length} Campaign${batchResults.length !== 1 ? 's' : ''} Scheduled!`
                  : `${batchResults.length - failed.length} of ${batchResults.length} Campaigns Scheduled`}
              </h2>
              <p className="text-muted">{totalEmails} emails queued across {totalSlots} slots</p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 28 }}>
              {batchResults.map((r, i) => (
                <div key={i} style={{
                  display: 'flex', alignItems: 'center', gap: 12,
                  padding: '12px 16px', borderRadius: 10,
                  background: r.error ? 'rgba(239,68,68,0.06)' : 'rgba(16,185,129,0.06)',
                  border: `1px solid ${r.error ? 'rgba(239,68,68,0.2)' : 'rgba(16,185,129,0.2)'}`,
                }}>
                  <span style={{ fontSize: 20 }}>{r.error ? '❌' : '✅'}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{r.planName}</div>
                    <div style={{ fontSize: 12, color: r.error ? 'var(--danger)' : 'var(--text-muted)', marginTop: 2 }}>
                      {r.error ? r.error : `${r.created} emails · ${r.slotsCreated} slots`}
                    </div>
                  </div>
                  {!r.error && (
                    <span style={{
                      fontSize: 12, fontWeight: 700, color: 'var(--accent)',
                      background: 'rgba(99,102,241,0.1)', padding: '3px 10px', borderRadius: 20,
                    }}>
                      {r.created} emails
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="flex gap-2" style={{ justifyContent: 'center' }}>
              <a href="/queue" className="btn btn-primary">View Queue</a>
              <button className="btn btn-secondary" onClick={resetAll}>Schedule More</button>
            </div>
          </div>
        </div>
      </>
    )
  }

  // ── Single confirmed screen ───────────────────────────────────────────────
  if (confirmed) return (
    <>
      <div className="page-header"><h1 className="page-title">Schedule</h1></div>
      <div className="page-body">
        <div className="card" style={{ textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
          <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Schedule Plan Created!</h2>
          <p className="text-muted" style={{ marginBottom: 4 }}><strong>{planName}</strong></p>
          <p className="text-muted">
            {slots.length} schedule slot{slots.length !== 1 ? 's' : ''} created · {confirmedCount} email{confirmedCount !== 1 ? 's' : ''} queued.
            The worker will process them at the scheduled times.
          </p>
          <div className="flex gap-2 mt-4" style={{ justifyContent: 'center', marginTop: 20 }}>
            <a href="/queue" className="btn btn-primary">View Queue</a>
            <button className="btn btn-secondary" onClick={resetAll}>Schedule More</button>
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
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>

          {/* ── Wizard (left / full width when no batch) ── */}
          <div style={{ flex: 1, minWidth: 0 }}>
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
                  <select className="form-select" value={selectedClient}
                    onChange={e => { setSelectedClient(e.target.value); setSelectedGroup('') }}>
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
                <h3 className="section-title mb-3">Step 2 — Select Sender Group</h3>
                <div className="form-group" style={{ maxWidth: 320 }}>
                  <label className="form-label">Sender Group (for {clients.find(c => c.id === selectedClient)?.name})</label>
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

            {/* Step 3: Recipient Lists */}
            {step === 3 && (
              <div className="card">
                <h3 className="section-title mb-3">Step 4 — Select Recipient List(s)</h3>
                <div style={{
                  marginBottom: 14, padding: '10px 14px', borderRadius: 8,
                  background: 'rgba(16,185,129,0.07)', border: '1px solid rgba(16,185,129,0.25)', fontSize: 13,
                }}>
                  🌐 All global lists shown — independent of the selected client. Select multiple lists; recipients will be de-duplicated server-side.
                </div>
                {recipientLists.length === 0 ? (
                  <div className="empty-state" style={{ padding: 24 }}>
                    <p>No recipient lists found. <a href="/recipient-lists">Create a list first</a>.</p>
                  </div>
                ) : (
                  <div className="scroll-list">
                    {recipientLists.map(list => {
                      const checked = selectedLists.includes(list.id)
                      return (
                        <label key={list.id} className="checkbox-item" style={{
                          background: checked ? 'rgba(99,102,241,0.06)' : undefined,
                          border: checked ? '1px solid rgba(99,102,241,0.3)' : '1px solid transparent',
                          borderRadius: 8, padding: '10px 14px', marginBottom: 4,
                        }}>
                          <input type="checkbox" checked={checked}
                            onChange={() => setSelectedLists(prev =>
                              prev.includes(list.id) ? prev.filter(x => x !== list.id) : [...prev, list.id]
                            )} />
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 600 }}>📋 {list.name}</div>
                            {list.description && <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{list.description}</div>}
                          </div>
                          <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)', background: 'rgba(99,102,241,0.1)', padding: '2px 8px', borderRadius: 20 }}>
                            {list._count.recipients} recipients
                          </span>
                        </label>
                      )
                    })}
                  </div>
                )}
                {selectedLists.length > 0 && (
                  <div style={{ marginTop: 12, padding: '8px 12px', borderRadius: 8, background: 'rgba(99,102,241,0.08)', fontSize: 13 }}>
                    ✅ {selectedLists.length} list{selectedLists.length !== 1 ? 's' : ''} selected · ~{estimatedRecipientCount} recipients (de-duplicated server-side)
                  </div>
                )}
                <div className="flex gap-2 mt-3">
                  <button className="btn btn-secondary" onClick={() => setStep(2)}>← Back</button>
                  <button className="btn btn-primary" disabled={selectedLists.length === 0} onClick={() => setStep(4)}>Next →</button>
                </div>
              </div>
            )}

            {/* Step 4: Content */}
            {step === 4 && (
              <div className="card">
                <h3 className="section-title mb-3">Step 5 — Select Content</h3>
                <div className="form-group" style={{ maxWidth: 320 }}>
                  <label className="form-label">Content Template</label>
                  <select className="form-select" value={selectedMessageSet} onChange={e => setSelectedMessageSet(e.target.value)}>
                    <option value="">Select a content template...</option>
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
                {/* Plan header */}
                <div className="card mb-4" style={{ marginBottom: 16 }}>
                  <h3 className="section-title mb-3">Step 6 — Schedule Plan</h3>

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
                      <span className="plan-context-label">Lists</span>
                      <span className="plan-context-value">{selectedLists.length} list{selectedLists.length !== 1 ? 's' : ''} (~{estimatedRecipientCount})</span>
                    </span>
                    <span className="plan-context-sep">·</span>
                    <span className="plan-context-item">
                      <span className="plan-context-label">Content</span>
                      <span className="plan-context-value">{messageSets.find(m => m.id === selectedMessageSet)?.name}</span>
                    </span>
                  </div>

                  <div className="two-col" style={{ marginTop: 20 }}>
                    <div className="form-group">
                      <label className="form-label">Plan Name *</label>
                      <input className="form-input" type="text"
                        placeholder="e.g. Client A — Batch 1 — Nov Campaign"
                        value={planName} onChange={e => setPlanName(e.target.value)} />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Timezone</label>
                      <select className="form-select" value={timezone}
                        onChange={e => { setTimezone(e.target.value); setPreview(null) }}>
                        {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
                      </select>
                    </div>
                  </div>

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
                        <strong>{selectedInboxes.length} × ~{estimatedRecipientCount} = ~{selectedInboxes.length * estimatedRecipientCount} emails</strong>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Schedule slots */}
                <div className="card mb-4" style={{ marginBottom: 16 }}>
                  <div className="section-header" style={{ marginBottom: 16 }}>
                    <span className="section-title">Schedule Slots</span>
                    <span className="text-muted text-sm">{slots.length} slot{slots.length !== 1 ? 's' : ''}</span>
                  </div>
                  <ScheduleConflictWarning slots={slots} />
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
                  <div className="slot-add-row">
                    <button className="btn btn-ghost" onClick={addSlot}>+ Add Schedule Slot</button>
                    <button className="btn btn-ghost" onClick={() => setShowMultiDateModal(true)}>📅 Add Multiple Dates</button>
                  </div>
                </div>

                <ScheduleSummary
                  slots={slots}
                  timezone={timezone}
                  sendMode={sendMode}
                  inboxCount={selectedInboxes.length}
                  recipientCount={estimatedRecipientCount}
                />

                <div className="flex gap-2" style={{ marginTop: 16, marginBottom: 16 }}>
                  <button className="btn btn-secondary" onClick={() => setStep(4)}>← Back</button>
                  <button className="btn btn-primary"
                    onClick={generatePreview}
                    disabled={previewing || !planName.trim() || slots.length === 0}>
                    {previewing ? <><span className="spinner" /> Generating...</> : 'Generate Preview'}
                  </button>
                </div>

                {/* Preview + action choices */}
                {preview && previewMeta && (
                  <div className="card">
                    <div className="section-header" style={{ marginBottom: 16 }}>
                      <span className="section-title">Schedule Preview</span>
                      <span className="text-muted text-sm">
                        {previewMeta.totalCount} email{previewMeta.totalCount !== 1 ? 's' : ''} across {previewMeta.totalSlots} slot{previewMeta.totalSlots !== 1 ? 's' : ''}
                      </span>
                    </div>

                    <SchedulePreview preview={preview} meta={previewMeta} timezone={timezone} planName={planName} />

                    {/* ── Action: Add to Batch (primary) ── */}
                    <div style={{
                      display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap',
                      marginTop: 20, padding: '16px 20px', borderRadius: 12,
                      background: 'rgba(99,102,241,0.06)', border: '2px solid rgba(99,102,241,0.25)',
                    }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>📦 Add to Batch</div>
                        <div className="text-muted" style={{ fontSize: 12, marginTop: 3 }}>
                          Save this campaign and configure another client or group.
                          Confirm all campaigns at once when done.
                        </div>
                      </div>
                      <button className="btn btn-primary" style={{ whiteSpace: 'nowrap' }} onClick={addToBatch}>
                        + Add to Batch
                      </button>
                    </div>

                    {/* ── Divider ── */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '12px 0' }}>
                      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                      <span className="text-muted" style={{ fontSize: 12 }}>or</span>
                      <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
                    </div>

                    {/* ── Action: Schedule just this one (secondary) ── */}
                    <div style={{
                      display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap',
                      padding: '14px 20px', borderRadius: 12,
                      background: 'rgba(16,185,129,0.04)', border: '1px solid rgba(16,185,129,0.2)',
                    }}>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>⚡ Schedule Just This One</div>
                        <div className="text-muted" style={{ fontSize: 12, marginTop: 3 }}>
                          Confirm and queue this single campaign immediately.
                        </div>
                      </div>
                      <button className="btn btn-secondary" style={{ whiteSpace: 'nowrap' }}
                        onClick={confirmSchedule} disabled={confirming}>
                        {confirming
                          ? <><span className="spinner" /> Scheduling...</>
                          : `✓ Confirm (${preview.length} emails)`}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Batch Panel (right, sticky) ── */}
          {batch.length > 0 && (
            <div style={{ width: 300, flexShrink: 0, position: 'sticky', top: 20 }}>
              <div className="card" style={{ padding: 16 }}>

                {/* Header */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>📦 Batch Queue</div>
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      {batch.length} campaign{batch.length !== 1 ? 's' : ''} ready
                    </div>
                  </div>
                  <span style={{
                    background: 'var(--accent)', color: '#fff', borderRadius: '50%',
                    width: 26, height: 26, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 12, fontWeight: 700, flexShrink: 0,
                  }}>{batch.length}</span>
                </div>

                {/* Campaign cards */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                  {batch.map((c, i) => (
                    <div key={c.id} style={{
                      padding: '10px 12px', borderRadius: 8, position: 'relative',
                      background: 'rgba(99,102,241,0.05)', border: '1px solid rgba(99,102,241,0.15)',
                    }}>
                      <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 3, paddingRight: 20 }}>
                        {i + 1}. {c.clientName}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>
                        📁 {c.groupName} · {c.inboxIds.length} sender{c.inboxIds.length !== 1 ? 's' : ''}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 2 }}>
                        📋 {c.recipientListNames.join(', ')} (~{c.estimatedRecipients})
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>
                        📝 {c.messageSetName}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--accent)' }}>
                        {c.preview.length} emails · {c.slots.length} slot{c.slots.length !== 1 ? 's' : ''}
                      </div>
                      <button
                        onClick={() => setBatch(prev => prev.filter(x => x.id !== c.id))}
                        title="Remove from batch"
                        style={{
                          position: 'absolute', top: 8, right: 8, background: 'none', border: 'none',
                          cursor: 'pointer', color: 'var(--text-muted)', fontSize: 14,
                          padding: '2px 4px', lineHeight: 1, borderRadius: 4,
                        }}>✕</button>
                    </div>
                  ))}
                </div>

                {/* Totals */}
                <div style={{
                  borderTop: '1px solid var(--border)', paddingTop: 10, marginBottom: 12,
                  fontSize: 12, color: 'var(--text-muted)',
                }}>
                  Total:{' '}
                  <strong style={{ color: 'var(--text)' }}>
                    {batch.reduce((s, c) => s + c.preview.length, 0)} emails
                  </strong>
                  {' '}across{' '}
                  <strong style={{ color: 'var(--text)' }}>
                    {batch.reduce((s, c) => s + c.slots.length, 0)} slots
                  </strong>
                </div>

                {/* Confirm all button */}
                <button
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={submittingAll}
                  onClick={confirmAllBatch}
                >
                  {submittingAll
                    ? <><span className="spinner" /> Scheduling all...</>
                    : `🚀 Confirm & Schedule All (${batch.length})`}
                </button>
              </div>
            </div>
          )}

        </div>
      </div>

      {showMultiDateModal && (
        <AddMultipleDatesModal
          onGenerate={addMultipleSlots}
          onClose={() => setShowMultiDateModal(false)}
        />
      )}
    </>
  )
}
