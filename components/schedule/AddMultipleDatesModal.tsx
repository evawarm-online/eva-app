'use client'
import { useState } from 'react'
import { generateDateRange, type SlotConfig } from '@/lib/scheduleEngine'

interface Props {
  onGenerate: (slots: Omit<SlotConfig, 'slotId'>[]) => void
  onClose: () => void
}

const WEEKDAYS = [
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
  { label: 'Sun', value: 0 },
]

const today = new Date().toISOString().split('T')[0]

export default function AddMultipleDatesModal({ onGenerate, onClose }: Props) {
  const [startDate, setStartDate] = useState(today)
  const [endDate, setEndDate] = useState('')
  const [time, setTime] = useState('09:30')
  const [emailsPerDay, setEmailsPerDay] = useState(5)
  const [interval, setInterval] = useState(5)
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([1, 2, 3, 4, 5]) // Mon-Fri
  const [useWeekdays, setUseWeekdays] = useState(false)
  const [error, setError] = useState('')

  const toggleWeekday = (v: number) => {
    setSelectedWeekdays(prev => prev.includes(v) ? prev.filter(x => x !== v) : [...prev, v])
  }

  const handleCreate = () => {
    setError('')

    if (!startDate) { setError('Start date is required'); return }
    if (!endDate) { setError('End date is required'); return }
    if (endDate < startDate) { setError('End date must be after start date'); return }
    if (!time) { setError('Time is required'); return }
    if (emailsPerDay < 1) { setError('Emails per day must be at least 1'); return }
    if (useWeekdays && selectedWeekdays.length === 0) { setError('Select at least one weekday'); return }

    // Generate dates
    const weekdays = useWeekdays ? selectedWeekdays : [0, 1, 2, 3, 4, 5, 6]
    const dates = generateDateRange(startDate, endDate, weekdays)

    if (dates.length === 0) {
      setError('No dates match the selected criteria')
      return
    }

    const newSlots: Omit<SlotConfig, 'slotId'>[] = dates.map(date => ({
      scheduledDate: date,
      startTime: time,
      emailCount: emailsPerDay,
      intervalMinutes: interval,
    }))

    onGenerate(newSlots)
  }

  // Preview of how many dates will be generated
  const previewCount = (() => {
    if (!startDate || !endDate || endDate < startDate) return 0
    const weekdays = useWeekdays ? selectedWeekdays : [0, 1, 2, 3, 4, 5, 6]
    return generateDateRange(startDate, endDate, weekdays).length
  })()

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-md" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Add Multiple Schedule Dates</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          {error && (
            <div className="warning-box mb-3" style={{ marginBottom: 12, color: 'var(--danger)', borderColor: 'rgba(239,68,68,0.3)' }}>
              {error}
            </div>
          )}

          <div className="two-col">
            <div className="form-group">
              <label className="form-label">Start Date *</label>
              <input className="form-input" type="date" value={startDate} min={today}
                onChange={e => setStartDate(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">End Date *</label>
              <input className="form-input" type="date" value={endDate} min={startDate || today}
                onChange={e => setEndDate(e.target.value)} />
            </div>
          </div>

          <div className="two-col">
            <div className="form-group">
              <label className="form-label">Preferred Time *</label>
              <input className="form-input" type="time" value={time} onChange={e => setTime(e.target.value)} />
            </div>
            <div className="form-group">
              <label className="form-label">Emails Per Day *</label>
              <input className="form-input" type="number" min={1} max={999} value={emailsPerDay}
                onChange={e => setEmailsPerDay(Math.max(1, Number(e.target.value)))} />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Interval Between Emails (minutes)</label>
            <select className="form-select" value={interval} onChange={e => setInterval(Number(e.target.value))}>
              <option value={0}>No interval (all at once)</option>
              <option value={1}>1 minute</option>
              <option value={2}>2 minutes</option>
              <option value={3}>3 minutes</option>
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>1 hour</option>
            </select>
          </div>

          {/* Weekday filter */}
          <div className="form-group">
            <label className="checkbox-item" style={{ gap: 8, marginBottom: 10 }}>
              <input type="checkbox" checked={useWeekdays} onChange={e => setUseWeekdays(e.target.checked)} />
              <span style={{ fontWeight: 500 }}>Filter by weekday</span>
            </label>
            {useWeekdays && (
              <div className="weekday-grid">
                {WEEKDAYS.map(day => (
                  <button
                    key={day.value}
                    className={`weekday-btn${selectedWeekdays.includes(day.value) ? ' selected' : ''}`}
                    onClick={() => toggleWeekday(day.value)}
                    type="button"
                  >
                    {day.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Preview count */}
          {previewCount > 0 && (
            <div className="plan-summary-bar" style={{ marginTop: 8 }}>
              <div className="summary-item">
                <span className="summary-label">Slots to create</span>
                <span className="summary-value accent">{previewCount}</span>
              </div>
              <div className="summary-item">
                <span className="summary-label">Total emails</span>
                <span className="summary-value">{previewCount * emailsPerDay}</span>
              </div>
              <div className="summary-item">
                <span className="summary-label">Date range</span>
                <span className="summary-value">{startDate} → {endDate}</span>
              </div>
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" onClick={handleCreate} disabled={previewCount === 0}>
            Create {previewCount > 0 ? `${previewCount} ` : ''}Schedule Slot{previewCount !== 1 ? 's' : ''}
          </button>
        </div>
      </div>
    </div>
  )
}
