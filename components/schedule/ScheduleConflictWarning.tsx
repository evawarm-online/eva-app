'use client'
import type { SlotConfig } from '@/lib/scheduleEngine'

interface Props {
  slots: SlotConfig[]
}

export default function ScheduleConflictWarning({ slots }: Props) {
  // Find conflicts (same date + same time)
  const conflicts: Array<{ date: string; time: string; indices: number[] }> = []
  const map: Record<string, number[]> = {}

  slots.forEach((slot, i) => {
    if (!slot.scheduledDate || !slot.startTime) return
    const key = `${slot.scheduledDate}|${slot.startTime}`
    if (!map[key]) map[key] = []
    map[key].push(i)
  })

  for (const key of Object.keys(map)) {
    if (map[key].length > 1) {
      const [date, time] = key.split('|')
      conflicts.push({ date, time, indices: map[key] })
    }
  }

  if (conflicts.length === 0) return null

  return (
    <div className="conflict-warning">
      <div className="conflict-warning-title">⚠ Schedule Conflicts Detected</div>
      <div className="conflict-warning-body">
        {conflicts.map((c, i) => {
          const dateStr = new Date(c.date + 'T12:00:00').toLocaleDateString('en-IN', {
            day: 'numeric', month: 'short', year: 'numeric'
          })
          return (
            <div key={i} className="conflict-item">
              <strong>{dateStr} at {c.time}</strong> — Slots {c.indices.map(idx => idx + 1).join(' and ')} share the same time.
              Review before continuing.
            </div>
          )
        })}
      </div>
    </div>
  )
}
