'use client'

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

interface Props {
  preview: PreviewJob[]
  meta: PreviewMeta
  timezone: string
  planName: string
}

export default function SchedulePreview({ preview, meta, timezone, planName }: Props) {
  const senders = [...new Set(preview.map(p => p.inboxEmail))].length
  const recipients = [...new Set(preview.map(p => p.recipientEmail))].length
  const msgSets = [...new Set(preview.map(p => p.messageSetName))].length

  return (
    <div className="schedule-preview">
      {/* Stats */}
      <div className="preview-stats">
        <div className="preview-stat">
          <span className="preview-stat-value accent">{meta.totalSlots}</span>
          <span className="preview-stat-label">Slots</span>
        </div>
        <div className="preview-stat">
          <span className="preview-stat-value">{meta.totalCount}</span>
          <span className="preview-stat-label">Total Emails</span>
        </div>
        <div className="preview-stat">
          <span className="preview-stat-value">{senders}</span>
          <span className="preview-stat-label">Senders</span>
        </div>
        <div className="preview-stat">
          <span className="preview-stat-value">{recipients}</span>
          <span className="preview-stat-label">Recipients</span>
        </div>
        <div className="preview-stat">
          <span className="preview-stat-value">{msgSets}</span>
          <span className="preview-stat-label">Message Sets</span>
        </div>
        {meta.firstScheduled && (
          <div className="preview-stat">
            <span className="preview-stat-value" style={{ fontSize: 12 }}>
              {new Date(meta.firstScheduled).toLocaleString('en-IN', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="preview-stat-label">First Scheduled</span>
          </div>
        )}
        {meta.lastScheduled && (
          <div className="preview-stat">
            <span className="preview-stat-value" style={{ fontSize: 12 }}>
              {new Date(meta.lastScheduled).toLocaleString('en-IN', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
            </span>
            <span className="preview-stat-label">Last Scheduled</span>
          </div>
        )}
        <div className="preview-stat">
          <span className="preview-stat-value" style={{ fontSize: 11 }}>{timezone}</span>
          <span className="preview-stat-label">Timezone</span>
        </div>
      </div>

      {/* Table */}
      <div className="table-wrapper preview-table">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Slot</th>
              <th>Scheduled At</th>
              <th>Sender</th>
              <th>Recipient</th>
              <th>Message Set</th>
            </tr>
          </thead>
          <tbody>
            {preview.map((p) => (
              <tr key={p.jobIndex}>
                <td className="td-muted">{p.jobIndex + 1}</td>
                <td className="td-muted">{p.slotIndex + 1}</td>
                <td className="td-muted text-sm">
                  {new Date(p.scheduledAt).toLocaleString('en-IN', {
                    timeZone: timezone,
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </td>
                <td className="font-mono" style={{ fontSize: 12 }}>{p.inboxEmail}</td>
                <td className="font-mono td-muted" style={{ fontSize: 12 }}>{p.recipientEmail}</td>
                <td className="td-muted text-sm">{p.messageSetName}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
