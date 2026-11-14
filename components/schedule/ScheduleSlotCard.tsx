'use client'
import { useState } from 'react'
import type { SlotConfig } from '@/lib/scheduleEngine'

interface MessageSet { id: string; name: string }

interface Props {
  slot: SlotConfig & { _localId: string; _errors?: string[] }
  index: number            // display number (1-based)
  messageSets: MessageSet[]
  defaultMessageSetId: string
  timezone: string
  suggestion?: { count: number; totalRec: number; inboxCount: number }
  onUpdate: (changes: Partial<SlotConfig>) => void
  onDuplicate: () => void
  onDelete: () => void
}

const INTERVAL_OPTIONS = [
  { value: 0, label: 'No interval (all at once)' },
  { value: 1, label: '1 minute' },
  { value: 2, label: '2 minutes' },
  { value: 3, label: '3 minutes' },
  { value: 5, label: '5 minutes' },
  { value: 10, label: '10 minutes' },
  { value: 15, label: '15 minutes' },
  { value: 30, label: '30 minutes' },
  { value: 60, label: '1 hour' },
]

function formatSlotSummary(slot: SlotConfig, defaultMsgId: string, messageSets: MessageSet[]) {
  const parts = []
  if (slot.scheduledDate) parts.push(new Date(slot.scheduledDate + 'T12:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }))
  if (slot.startTime) parts.push(slot.startTime)
  if (slot.emailCount) parts.push(`${slot.emailCount} email${slot.emailCount !== 1 ? 's' : ''}`)
  if (slot.intervalMinutes) parts.push(`${slot.intervalMinutes} min interval`)
  else parts.push('no interval')

  const msgId = slot.messageSetId || defaultMsgId
  const msgSet = messageSets.find(m => m.id === msgId)
  if (msgSet) parts.push(slot.messageSetId ? msgSet.name : `${msgSet.name} (inherited)`)

  return parts.join(' · ')
}

export default function ScheduleSlotCard({ slot, index, messageSets, defaultMessageSetId, timezone, suggestion, onUpdate, onDuplicate, onDelete }: Props) {
  const [advanced, setAdvanced] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const hasErrors = slot._errors && slot._errors.length > 0
  const msgSetInherited = !slot.messageSetId

  return (
    <div className={`slot-card ${hasErrors ? 'slot-card-error' : ''}`}>
      {/* Header */}
      <div className="slot-card-header">
        <div className="slot-card-title" onClick={() => setCollapsed(c => !c)} style={{ cursor: 'pointer' }}>
          <span className="slot-number">Slot {index}</span>
          {collapsed && (
            <span className="slot-summary text-muted text-sm">
              {formatSlotSummary(slot, defaultMessageSetId, messageSets)}
            </span>
          )}
        </div>
        <div className="slot-card-actions">
          <button className="mode-pill" onClick={() => setAdvanced(a => !a)} title="Toggle advanced options">
            {advanced ? 'Basic' : 'Advanced'}
          </button>
          <button className="btn btn-ghost btn-sm" onClick={onDuplicate} title="Duplicate this slot">⧉ Duplicate</button>
          <button className="btn btn-ghost btn-sm slot-delete" onClick={onDelete} title="Delete this slot">✕</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setCollapsed(c => !c)} title={collapsed ? 'Expand' : 'Collapse'}>
            {collapsed ? '▼' : '▲'}
          </button>
        </div>
      </div>

      {/* Errors */}
      {hasErrors && !collapsed && (
        <div className="slot-errors">
          {slot._errors!.map((e, i) => <div key={i} className="slot-error-item">⚠ {e}</div>)}
        </div>
      )}

      {/* Body */}
      {!collapsed && (
        <div className="slot-card-body">
          {/* Row 1: Date / Time / Emails / Interval */}
          <div className="slot-fields">
            <div className="form-group">
              <label className="form-label">Date *</label>
              <input
                className={`form-input${hasErrors && !slot.scheduledDate ? ' input-error' : ''}`}
                type="date"
                value={slot.scheduledDate}
                min={new Date().toISOString().split('T')[0]}
                onChange={e => onUpdate({ scheduledDate: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Start Time *</label>
              <input
                className={`form-input${hasErrors && !slot.startTime ? ' input-error' : ''}`}
                type="time"
                value={slot.startTime}
                onChange={e => onUpdate({ startTime: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Emails *</label>
              <input
                className="form-input"
                type="number"
                min={1}
                max={999}
                value={slot.emailCount}
                onChange={e => onUpdate({ emailCount: Math.max(1, Number(e.target.value)) })}
              />
              {suggestion && (
                <p className="text-muted text-sm" style={{ marginTop: 4, fontSize: 11 }}>
                  {suggestion.totalRec > 0
                    ? <>📊 ~{suggestion.count}/inbox · {suggestion.totalRec} recipients ÷ {suggestion.inboxCount} inbox{suggestion.inboxCount !== 1 ? 'es' : ''}</>
                    : '⚠ No recipient lists selected yet'}
                </p>
              )}
            </div>
            <div className="form-group">
              <label className="form-label">
                Interval
                <span className="tooltip-trigger" title="Controls the spacing between jobs created for this schedule slot."> ⓘ</span>
              </label>
              <select
                className="form-select"
                value={slot.intervalMinutes}
                onChange={e => onUpdate({ intervalMinutes: Number(e.target.value) })}
              >
                {INTERVAL_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
              <p className="text-muted text-sm" style={{ marginTop: 4 }}>
                {slot.intervalMinutes === 0
                  ? 'Schedule together at start time'
                  : `One email every ${slot.intervalMinutes} min`}
              </p>
            </div>
          </div>

          {/* Row 2: Advanced options */}
          {advanced && (
            <div className="slot-advanced">
              <div className="slot-advanced-divider">
                <span>Advanced Options</span>
              </div>
              <div className="slot-fields">
                <div className="form-group" style={{ gridColumn: 'span 2' }}>
                  <label className="form-label">Message Set</label>
                  <select
                    className="form-select"
                    value={slot.messageSetId || ''}
                    onChange={e => onUpdate({ messageSetId: e.target.value || undefined })}
                  >
                    <option value="">Inherited from plan</option>
                    {messageSets.map(m => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </select>
                  <p className="text-muted text-sm" style={{ marginTop: 4 }}>
                    {msgSetInherited
                      ? <span className="badge-inherited">Inherited from plan</span>
                      : <span className="badge-custom">Custom override</span>}
                  </p>
                </div>
                <div className="form-group" style={{ gridColumn: 'span 2' }}>
                  <label className="form-label">Timezone</label>
                  <div className="text-muted text-sm" style={{ paddingTop: 8 }}>
                    {timezone} <span className="text-muted">(inherited from plan)</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
