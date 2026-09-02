'use client'
import type { SlotConfig } from '@/lib/scheduleEngine'

interface Props {
  slots: SlotConfig[]
  timezone: string
}

function fmt(iso: string, tz: string) {
  return new Date(iso).toLocaleString('en-IN', {
    timeZone: tz,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ScheduleSummary({ slots, timezone }: Props) {
  const validSlots = slots.filter(s => s.scheduledDate && s.startTime && s.emailCount > 0)
  const totalEmails = validSlots.reduce((sum, s) => sum + (s.emailCount || 0), 0)

  if (validSlots.length === 0) return null

  // Compute first/last scheduled from slot date+time (approximate local time)
  const times = validSlots
    .map(s => new Date(`${s.scheduledDate}T${s.startTime}:00`).getTime())
    .filter(t => !isNaN(t))
    .sort((a, b) => a - b)

  const firstLocal = times.length ? new Date(times[0]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + validSlots.find(s => new Date(`${s.scheduledDate}T${s.startTime}:00`).getTime() === times[0])?.startTime : '—'
  const lastSlot = validSlots.find(s => new Date(`${s.scheduledDate}T${s.startTime}:00`).getTime() === times[times.length - 1])
  const lastLocal = times.length ? new Date(times[times.length - 1]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + lastSlot?.startTime : '—'

  return (
    <div className="plan-summary-bar">
      <div className="summary-item">
        <span className="summary-label">Schedule Slots</span>
        <span className="summary-value accent">{validSlots.length}</span>
      </div>
      <div className="summary-item">
        <span className="summary-label">Total Emails</span>
        <span className="summary-value">{totalEmails}</span>
      </div>
      <div className="summary-item">
        <span className="summary-label">First Scheduled</span>
        <span className="summary-value">{firstLocal}</span>
      </div>
      <div className="summary-item">
        <span className="summary-label">Last Scheduled</span>
        <span className="summary-value">{lastLocal}</span>
      </div>
      <div className="summary-item">
        <span className="summary-label">Timezone</span>
        <span className="summary-value">{timezone}</span>
      </div>
    </div>
  )
}
