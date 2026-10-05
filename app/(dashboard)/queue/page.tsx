'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }
interface ScheduledEmail {
  id: string
  scheduledAt: string
  status: string
  attempts: number
  sentAt?: string
  openedAt?: string
  openCount: number
  errorMessage?: string
  generatedBody?: string
  inbox: { email: string }
  recipient: { email: string; name?: string }
  messageSet: { name: string; subject: string }
  group?: { name: string }
  schedulePlan?: { name: string }
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Scheduled: 'badge-info',
    Processing: 'badge-warning',
    Sent: 'badge-success',
    Failed: 'badge-danger',
    Cancelled: 'badge-muted',
  }
  return <span className={`badge ${map[status] || 'badge-muted'}`}>{status}</span>
}

function ViewEmailModal({ email, onClose }: { email: ScheduledEmail; onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">View Email</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="two-col mb-3" style={{ marginBottom: 12 }}>
            <div>
              <div className="form-label">From</div>
              <div className="font-mono text-sm">{email.inbox.email}</div>
            </div>
            <div>
              <div className="form-label">To</div>
              <div className="font-mono text-sm">{email.recipient.email}</div>
            </div>
          </div>
          <div className="two-col mb-3" style={{ marginBottom: 12 }}>
            <div>
              <div className="form-label">Subject</div>
              <div style={{ fontWeight: 600 }}>{email.messageSet.subject}</div>
            </div>
            <div>
              <div className="form-label">Status</div>
              <StatusBadge status={email.status} />
            </div>
          </div>
          <div className="two-col mb-3" style={{ marginBottom: 12 }}>
            <div>
              <div className="form-label">Scheduled At</div>
              <div className="text-sm td-muted">{new Date(email.scheduledAt).toLocaleString('en-IN')}</div>
            </div>
            <div>
              <div className="form-label">Sent At</div>
              <div className="text-sm td-muted">{email.sentAt ? new Date(email.sentAt).toLocaleString('en-IN') : '—'}</div>
            </div>
          </div>

          {/* Open Tracking */}
          {email.status === 'Sent' && (
            <div className="two-col mb-3" style={{ marginBottom: 12 }}>
              <div>
                <div className="form-label">📬 First Opened</div>
                {email.openedAt ? (
                  <div className="text-sm" style={{ color: 'var(--success)', fontWeight: 600 }}>
                    ✓ {new Date(email.openedAt).toLocaleString('en-IN')}
                  </div>
                ) : (
                  <div className="text-sm td-muted">Not opened yet</div>
                )}
              </div>
              <div>
                <div className="form-label">👁 Open Count</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: email.openCount > 0 ? 'var(--success)' : 'var(--text-muted)' }}>
                  {email.openCount}
                </div>
              </div>
            </div>
          )}

          {email.errorMessage && (
            <div className="error-box mb-3" style={{ marginBottom: 12 }}>
              <strong>Error:</strong> {email.errorMessage}
            </div>
          )}
          {email.generatedBody ? (
            <div>
              <div className="form-label" style={{ marginBottom: 6 }}>Generated Email Body (Demo Mode)</div>
              <div className="email-body">{email.generatedBody}</div>
            </div>
          ) : (
            <div className="info-box">
              {email.status === 'Sent'
                ? 'Email was sent via Gmail. Tracking pixel embedded — open count updates when recipient opens it.'
                : 'Email body will be available after sending in Demo Mode'}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

export default function QueuePage() {
  const { toast } = useToast()
  const [emails, setEmails] = useState<ScheduledEmail[]>([])
  const [total, setTotal] = useState(0)
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [viewEmail, setViewEmail] = useState<ScheduledEmail | null>(null)

  // Filters
  const [filterStatus, setFilterStatus] = useState('')
  const [filterClient, setFilterClient] = useState('')
  const [filterDate, setFilterDate] = useState('')

  const fetchQueue = useCallback(async () => {
    const params = new URLSearchParams()
    if (filterStatus) params.set('status', filterStatus)
    if (filterClient) params.set('clientId', filterClient)
    if (filterDate) params.set('date', filterDate)
    params.set('limit', '200') // show up to 200 emails

    const [q, cl] = await Promise.all([
      fetch(`/api/scheduled-emails?${params}`, { cache: 'no-store' }).then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
    ])
    setEmails(q.emails || [])
    setTotal(q.total || 0)
    setClients(Array.isArray(cl) ? cl : [])
    setLoading(false)
  }, [filterStatus, filterClient, filterDate])

  useEffect(() => {
    fetchQueue()
    const interval = setInterval(fetchQueue, 10000) // auto-refresh
    return () => clearInterval(interval)
  }, [fetchQueue])

  const cancel = async (id: string) => {
    const res = await fetch(`/api/scheduled-emails/${id}/cancel`, { method: 'POST' })
    if (!res.ok) { const e = await res.json(); toast(e.error, 'error'); return }
    toast('Email cancelled', 'success')
    fetchQueue()
  }

  const retry = async (id: string) => {
    const res = await fetch(`/api/scheduled-emails/${id}/retry`, { method: 'POST' })
    if (!res.ok) { const e = await res.json(); toast(e.error, 'error'); return }
    toast('Email queued for retry', 'success')
    fetchQueue()
  }

  const simulateOpen = async (id: string) => {
    try {
      // Call the tracking pixel endpoint directly (simulates what recipient's email client does)
      await fetch(`/api/track/open/${id}`, { cache: 'no-store' })
      toast('✅ Open tracked! Refreshing...', 'success')
      setTimeout(fetchQueue, 500) // slight delay so DB write completes
    } catch {
      toast('Failed to simulate open', 'error')
    }
  }

  const viewDetail = async (email: ScheduledEmail) => {
    // Fetch latest (includes generatedBody)
    const res = await fetch(`/api/scheduled-emails/${email.id}`)
    const full = await res.json()
    setViewEmail(full)
  }

  const statusCounts = emails.reduce((acc, e) => {
    acc[e.status] = (acc[e.status] || 0) + 1
    return acc
  }, {} as Record<string, number>)

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Queue</h1>
        <p className="page-subtitle">Monitor and manage scheduled email jobs</p>
      </div>
      <div className="page-body">
        {/* Status summary */}
        <div className="flex gap-2 mb-4" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          {['Scheduled', 'Processing', 'Sent', 'Failed', 'Cancelled'].map(s => (
            <div key={s} className="card-sm" style={{ minWidth: 100 }}>
              <div className="text-muted text-xs">{s}</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{statusCounts[s] || 0}</div>
            </div>
          ))}
          <div className="card-sm" style={{ minWidth: 100 }}>
            <div className="text-muted text-xs">Total</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 2 }}>{total}</div>
          </div>
        </div>

        {/* Filters */}
        <div className="filters-bar">
          <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">All statuses</option>
            {['Scheduled', 'Processing', 'Sent', 'Failed', 'Cancelled'].map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select className="form-select" value={filterClient} onChange={e => setFilterClient(e.target.value)}>
            <option value="">All clients</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <input className="form-input" type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)} style={{ width: 160 }} />
          {/* Quick Today filter — sets date to today in YYYY-MM-DD (local) */}
          <button
            className={`btn btn-ghost btn-sm`}
            style={filterDate === new Date().toLocaleDateString('en-CA') ? { background: 'var(--accent)', color: '#fff' } : {}}
            onClick={() => {
              const today = new Date().toLocaleDateString('en-CA') // YYYY-MM-DD
              setFilterDate(prev => prev === today ? '' : today)
            }}
          >
            Today
          </button>
          {(filterStatus || filterClient || filterDate) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilterStatus(''); setFilterClient(''); setFilterDate('') }}>
              Clear filters
            </button>
          )}
          <button className="btn btn-ghost btn-sm" style={{ marginLeft: 'auto' }} onClick={() => { setLoading(true); fetchQueue() }}>
            🔄 Refresh
          </button>
          <span className="text-muted text-sm">Auto-refreshes every 10s</span>
        </div>

        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Scheduled At</th>
                  <th>Sender</th>
                  <th>Recipient</th>
                  <th>Message Set</th>
                  <th>Plan</th>
                  <th>Group</th>
                  <th>Status</th>
                  <th>Attempts</th>
                  <th>Sent At</th>
                  <th>Opens</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {emails.length === 0 ? (
                  <tr><td colSpan={10} className="text-center text-muted" style={{ padding: 40 }}>
                    No emails in queue. <a href="/schedule" style={{ color: 'var(--accent-hover)' }}>Schedule some →</a>
                  </td></tr>
                ) : emails.map(e => (
                  <tr key={e.id}>
                    <td className="font-mono td-muted text-sm" style={{ whiteSpace: 'nowrap' }}>
                      {new Date(e.scheduledAt).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="font-mono" style={{ maxWidth: 160 }}>
                      <span className="truncate" style={{ display: 'block' }}>{e.inbox.email}</span>
                    </td>
                    <td className="font-mono td-muted" style={{ maxWidth: 160 }}>
                      <span className="truncate" style={{ display: 'block' }}>{e.recipient.email}</span>
                    </td>
                    <td style={{ maxWidth: 130 }}>
                      <span className="truncate" style={{ display: 'block', fontSize: 12 }}>{e.messageSet.name}</span>
                    </td>
                    <td className="td-muted text-sm" style={{ maxWidth: 140 }}>
                      {e.schedulePlan ? (
                        <span className="truncate" style={{ display: 'block', fontSize: 11, color: 'var(--accent-hover)' }} title={e.schedulePlan.name}>
                          {e.schedulePlan.name.length > 20 ? e.schedulePlan.name.slice(0, 20) + '…' : e.schedulePlan.name}
                        </span>
                      ) : <span className="text-muted">—</span>}
                    </td>
                    <td className="td-muted text-sm">{e.group?.name || '—'}</td>
                    <td><StatusBadge status={e.status} /></td>
                    <td className="td-muted text-center">{e.attempts}</td>
                    <td className="td-muted text-sm">
                      {e.sentAt ? new Date(e.sentAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—'}
                    </td>
                    <td className="text-center">
                      {e.status === 'Sent' ? (
                        e.openCount > 0 ? (
                          <span title={`First opened: ${new Date(e.openedAt!).toLocaleString('en-IN')}`}
                            style={{ color: 'var(--success)', fontWeight: 700, cursor: 'help' }}>
                            👁 {e.openCount}
                          </span>
                        ) : (
                          <span className="td-muted text-sm" title="Tracking pixel not loaded yet">—</span>
                        )
                      ) : <span className="td-muted text-sm">—</span>}
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn btn-ghost btn-sm" onClick={() => viewDetail(e)}>View</button>
                        {e.status === 'Sent' && (
                          <button
                            className="btn btn-ghost btn-sm"
                            style={{ fontSize: 11, color: 'var(--text-muted)', border: '1px dashed var(--border)' }}
                            title="Simulate open tracking (for local testing only)"
                            onClick={() => simulateOpen(e.id)}
                          >
                            👁 Test Open
                          </button>
                        )}
                        {e.status === 'Failed' && (
                          <button className="btn btn-success btn-sm" onClick={() => retry(e.id)}>Retry</button>
                        )}
                        {(e.status === 'Scheduled' || e.status === 'Processing') && (
                          <button className="btn btn-danger btn-sm" onClick={() => cancel(e.id)}>Cancel</button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {emails.some(e => e.status === 'Failed' && e.errorMessage) && (
          <div className="error-box mt-4" style={{ marginTop: 16 }}>
            <strong>Failed emails:</strong> Some emails failed. Click &quot;Retry&quot; to re-queue them for immediate processing.
          </div>
        )}
      </div>
      {viewEmail && <ViewEmailModal email={viewEmail} onClose={() => setViewEmail(null)} />}
    </>
  )
}
