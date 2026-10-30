'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }
interface InboxOption { id: string; email: string }
interface PlanOption  { id: string; name: string }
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

const PAGE_SIZE = 20
const STATUS_LIST = ['Scheduled', 'Processing', 'Sent', 'Failed', 'Cancelled'] as const
const STATUS_COLORS: Record<string, string> = {
  Scheduled:  'var(--info)',
  Processing: 'var(--warning)',
  Sent:       'var(--success)',
  Failed:     'var(--danger)',
  Cancelled:  'var(--text-muted)',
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

/** Searchable dropdown — shows a text input + filtered options list */
function SearchableSelect({
  placeholder,
  options,
  value,
  onChange,
}: {
  placeholder: string
  options: { label: string; value: string }[]
  value: string
  onChange: (v: string) => void
}) {
  const [open,   setOpen]   = useState(false)
  const [query,  setQuery]  = useState('')
  const ref = useRef<HTMLDivElement>(null)

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const selected = options.find(o => o.value === value)
  const filtered = options.filter(o =>
    o.label.toLowerCase().includes(query.toLowerCase())
  )

  const choose = (v: string) => { onChange(v); setOpen(false); setQuery('') }
  const clear  = (e: React.MouseEvent) => { e.stopPropagation(); onChange(''); setQuery('') }

  return (
    <div ref={ref} style={{ position: 'relative', minWidth: 210 }}>
      {/* Trigger */}
      <div
        className="form-select"
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          cursor: 'pointer', userSelect: 'none', gap: 6,
        }}
        onClick={() => { setOpen(v => !v); setQuery('') }}
      >
        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13 }}>
          {selected ? selected.label : <span style={{ color: 'var(--text-muted)' }}>{placeholder}</span>}
        </span>
        {value
          ? <span onClick={clear} style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: 12, flexShrink: 0 }}>✕</span>
          : <span style={{ color: 'var(--text-muted)', fontSize: 11, flexShrink: 0 }}>▾</span>
        }
      </div>

      {/* Dropdown panel */}
      {open && (
        <div style={{
          position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 100,
          background: 'var(--bg-card)', border: '1px solid var(--border)',
          borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.15)',
          maxHeight: 280, display: 'flex', flexDirection: 'column', marginTop: 4,
        }}>
          <div style={{ padding: '8px 8px 4px' }}>
            <input
              autoFocus
              className="form-input"
              style={{ width: '100%', fontSize: 12, padding: '5px 10px' }}
              placeholder="Search…"
              value={query}
              onChange={e => setQuery(e.target.value)}
              onClick={e => e.stopPropagation()}
            />
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            <div
              style={{ padding: '6px 12px', fontSize: 13, cursor: 'pointer', color: 'var(--text-muted)' }}
              onMouseDown={() => choose('')}
            >
              — {placeholder} (all) —
            </div>
            {filtered.length === 0
              ? <div style={{ padding: '6px 12px', fontSize: 12, color: 'var(--text-muted)' }}>No results</div>
              : filtered.map(o => (
                  <div
                    key={o.value}
                    onMouseDown={() => choose(o.value)}
                    style={{
                      padding: '6px 12px', fontSize: 12, cursor: 'pointer',
                      background: o.value === value ? 'var(--accent)' : undefined,
                      color:      o.value === value ? '#fff' : undefined,
                      fontFamily: 'monospace',
                    }}
                  >
                    {o.label}
                  </div>
                ))
            }
          </div>
        </div>
      )}
    </div>
  )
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

// Generate list of previous months for archive selector
function getPreviousMonths(count = 6): { label: string; value: string }[] {
  const months = []
  const now = new Date()
  for (let i = 1; i <= count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const year = d.getFullYear()
    const month = String(d.getMonth() + 1).padStart(2, '0')
    const label = d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    months.push({ label, value: `${year}-${month}` })
  }
  return months
}

export default function QueuePage() {
  const { toast } = useToast()
  const [emails,      setEmails]      = useState<ScheduledEmail[]>([])
  const [total,       setTotal]       = useState(0)
  const [clients,     setClients]     = useState<Client[]>([])
  const [inboxes,     setInboxes]     = useState<InboxOption[]>([])
  const [plans,       setPlans]       = useState<PlanOption[]>([])
  const [loading,     setLoading]     = useState(true)
  const [viewEmail,   setViewEmail]   = useState<ScheduledEmail | null>(null)

  // Filters
  const [filterStatus,    setFilterStatus]    = useState('')
  const [filterClient,    setFilterClient]    = useState('')
  const [filterDate,      setFilterDate]      = useState('')
  const [filterSender,    setFilterSender]    = useState('') // inbox email
  const [filterRecipient, setFilterRecipient] = useState('') // recipient email (free text)
  const [filterPlan,      setFilterPlan]      = useState('') // plan name search

  // API-returned per-status counts (scoped to current filter, excluding status filter)
  const [apiStatusCounts, setApiStatusCounts] = useState<Record<string, number>>({})

  // Pagination
  const [page, setPage] = useState(1)

  // Archive
  const [showArchive,    setShowArchive]    = useState(false)
  const [archiveMonth,   setArchiveMonth]   = useState('')
  const [archiveEmails,  setArchiveEmails]  = useState<ScheduledEmail[]>([])
  const [archiveTotal,   setArchiveTotal]   = useState(0)
  const [archivePage,    setArchivePage]    = useState(1)
  const [archiveLoading, setArchiveLoading] = useState(false)
  const previousMonths = getPreviousMonths(12)

  // ── Fetch inboxes & plan names once for dropdowns ──────────────────────────
  useEffect(() => {
    Promise.all([
      fetch('/api/inboxes').then(r => r.json()),
      fetch('/api/scheduled-emails/plans').then(r => r.json()).catch(() => []),
    ]).then(([inboxData, planData]) => {
      if (Array.isArray(inboxData)) {
        const unique: InboxOption[] = []
        const seen = new Set<string>()
        for (const i of inboxData) {
          if (!seen.has(i.email)) { seen.add(i.email); unique.push({ id: i.email, email: i.email }) }
        }
        setInboxes(unique)
      }
      if (Array.isArray(planData)) setPlans(planData)
    })
  }, [])

  const fetchQueue = useCallback(async () => {
    const params = new URLSearchParams()
    if (filterStatus)    params.set('status',    filterStatus)
    if (filterClient)    params.set('clientId',  filterClient)
    if (filterDate)      params.set('date',       filterDate)
    if (filterSender)    params.set('sender',     filterSender)
    if (filterRecipient) params.set('recipient',  filterRecipient)
    if (filterPlan)      params.set('plan',       filterPlan)
    params.set('limit', String(PAGE_SIZE))
    params.set('page',  String(page))

    const [q, cl] = await Promise.all([
      fetch(`/api/scheduled-emails?${params}`, { cache: 'no-store' }).then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
    ])
    setEmails(q.emails || [])
    setTotal(q.total  || 0)
    setApiStatusCounts(q.statusCounts || {})
    setClients(Array.isArray(cl) ? cl : [])
    setLoading(false)
  }, [filterStatus, filterClient, filterDate, filterSender, filterRecipient, filterPlan, page])

  useEffect(() => { setPage(1) },
    [filterStatus, filterClient, filterDate, filterSender, filterRecipient, filterPlan])

  useEffect(() => {
    fetchQueue()
    const interval = setInterval(fetchQueue, 10000)
    return () => clearInterval(interval)
  }, [fetchQueue])

  // Fetch archive
  const fetchArchive = useCallback(async () => {
    if (!archiveMonth) return
    setArchiveLoading(true)
    try {
      const params = new URLSearchParams()
      params.set('archiveMonth', archiveMonth)
      params.set('limit', String(PAGE_SIZE))
      params.set('page', String(archivePage))
      const res  = await fetch(`/api/scheduled-emails?${params}`, { cache: 'no-store' })
      const data = await res.json()
      setArchiveEmails(data.emails || [])
      setArchiveTotal(data.total   || 0)
    } finally {
      setArchiveLoading(false)
    }
  }, [archiveMonth, archivePage])

  useEffect(() => {
    if (showArchive && archiveMonth) fetchArchive()
  }, [fetchArchive, showArchive, archiveMonth])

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
      await fetch(`/api/track/open/${id}`, { cache: 'no-store' })
      toast('✅ Open tracked! Refreshing...', 'success')
      setTimeout(fetchQueue, 500)
    } catch {
      toast('Failed to simulate open', 'error')
    }
  }

  const viewDetail = async (email: ScheduledEmail) => {
    const res  = await fetch(`/api/scheduled-emails/${email.id}`)
    const full = await res.json()
    setViewEmail(full)
  }

  const hasFilter = filterStatus || filterClient || filterDate || filterSender || filterRecipient || filterPlan
  const totalPages = Math.ceil(total / PAGE_SIZE)
  const archiveTotalPages = Math.ceil(archiveTotal / PAGE_SIZE)

  // Status summary: use API-returned counts (scoped to filters) when a filter is active
  const summaryLabel = filterSender
    ? `Sender: ${filterSender}`
    : filterRecipient
      ? `Recipient: ${filterRecipient}`
      : filterPlan
        ? `Plan: ${filterPlan}`
        : filterClient
          ? (clients.find(c => c.id === filterClient)?.name || 'Client')
          : null

  function EmailTable({ rows, onCancel, onRetry, onSimOpen, onView }: {
    rows: ScheduledEmail[]
    onCancel?: (id: string) => void
    onRetry?: (id: string) => void
    onSimOpen?: (id: string) => void
    onView: (e: ScheduledEmail) => void
  }) {
    if (rows.length === 0) return (
      <div className="empty-state" style={{ padding: 32 }}>No records found.</div>
    )
    return (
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
            {rows.map(e => (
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
                    <button className="btn btn-ghost btn-sm" onClick={() => onView(e)}>View</button>
                    {e.status === 'Sent' && onSimOpen && (
                      <button
                        className="btn btn-ghost btn-sm"
                        style={{ fontSize: 11, color: 'var(--text-muted)', border: '1px dashed var(--border)' }}
                        title="Simulate open tracking (for local testing only)"
                        onClick={() => onSimOpen(e.id)}
                      >
                        👁 Test Open
                      </button>
                    )}
                    {e.status === 'Failed' && onRetry && (
                      <button className="btn btn-success btn-sm" onClick={() => onRetry(e.id)}>Retry</button>
                    )}
                    {(e.status === 'Scheduled' || e.status === 'Processing') && onCancel && (
                      <button className="btn btn-danger btn-sm" onClick={() => onCancel(e.id)}>Cancel</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Queue</h1>
        <p className="page-subtitle">Monitor and manage scheduled email jobs</p>
      </div>
      <div className="page-body">

        {/* ── Filter bar ─────────────────────────────────────────────────────── */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'flex-end' }}>

          {/* Sender dropdown */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Sender</span>
            <SearchableSelect
              placeholder="All senders"
              value={filterSender}
              onChange={setFilterSender}
              options={inboxes.map(i => ({ label: i.email, value: i.email }))}
            />
          </div>

          {/* Recipient free-text search */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 200 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Recipient</span>
            <input
              className="form-input"
              placeholder="Search recipient email…"
              value={filterRecipient}
              onChange={e => setFilterRecipient(e.target.value)}
              style={{ fontSize: 13 }}
            />
          </div>

          {/* Plan dropdown */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Plan</span>
            <SearchableSelect
              placeholder="All plans"
              value={filterPlan}
              onChange={setFilterPlan}
              options={plans.map(p => ({ label: p.name, value: p.name }))}
            />
          </div>

          {/* Status */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Status</span>
            <select className="form-select" value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
              <option value="">All statuses</option>
              {STATUS_LIST.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {/* Client */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Client</span>
            <select className="form-select" value={filterClient} onChange={e => setFilterClient(e.target.value)}>
              <option value="">All clients</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>

          {/* Date */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Date</span>
            <div className="flex gap-1" style={{ alignItems: 'center' }}>
              <input className="form-input" type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)} style={{ width: 150 }} />
              <button
                className="btn btn-ghost btn-sm"
                style={filterDate === new Date().toLocaleDateString('en-CA') ? { background: 'var(--accent)', color: '#fff' } : {}}
                onClick={() => {
                  const today = new Date().toLocaleDateString('en-CA')
                  setFilterDate(prev => prev === today ? '' : today)
                }}
              >Today</button>
            </div>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', marginLeft: 'auto' }}>
            {hasFilter && (
              <button className="btn btn-ghost btn-sm" onClick={() => {
                setFilterStatus(''); setFilterClient(''); setFilterDate('')
                setFilterSender(''); setFilterRecipient(''); setFilterPlan('')
              }}>
                ✕ Clear all
              </button>
            )}
            <button className="btn btn-ghost btn-sm" onClick={() => { setLoading(true); fetchQueue() }}>🔄 Refresh</button>
            <span className="text-muted text-sm" style={{ alignSelf: 'center' }}>Auto-refreshes every 10s</span>
          </div>
        </div>

        {/* ── Status summary boxes (scoped to active filter) ──────────────────── */}
        <div style={{ marginBottom: 16 }}>
          {summaryLabel && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6, fontWeight: 500 }}>
              📊 Summary for <strong style={{ color: 'var(--accent)' }}>{summaryLabel}</strong>
            </div>
          )}
          <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
            {STATUS_LIST.map(s => {
              const count = apiStatusCounts[s] || 0
              const isActive = filterStatus === s
              return (
                <div
                  key={s}
                  onClick={() => setFilterStatus(filterStatus === s ? '' : s)}
                  style={{
                    minWidth: 110, padding: '10px 16px', borderRadius: 10,
                    background: isActive ? STATUS_COLORS[s] : 'var(--bg-card)',
                    border: `2px solid ${isActive ? STATUS_COLORS[s] : 'var(--border)'}`,
                    cursor: 'pointer', transition: 'all .15s',
                    boxShadow: isActive ? '0 2px 8px rgba(0,0,0,.15)' : undefined,
                  }}
                >
                  <div style={{ fontSize: 11, color: isActive ? 'rgba(255,255,255,.8)' : 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>{s}</div>
                  <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2, color: isActive ? '#fff' : count > 0 ? STATUS_COLORS[s] : 'var(--text-muted)' }}>
                    {count}
                  </div>
                </div>
              )
            })}
            <div style={{ minWidth: 110, padding: '10px 16px', borderRadius: 10, background: 'var(--bg-card)', border: '2px solid var(--border)' }}>
              <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.05em' }}>Total</div>
              <div style={{ fontSize: 26, fontWeight: 800, marginTop: 2 }}>{total}</div>
            </div>
          </div>
        </div>

        {/* ── Email table ─────────────────────────────────────────────────────── */}
        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          <>
            <EmailTable
              rows={emails}
              onCancel={cancel}
              onRetry={retry}
              onSimOpen={simulateOpen}
              onView={viewDetail}
            />

            {totalPages > 1 && (
              <div className="flex gap-2" style={{ marginTop: 16, alignItems: 'center', justifyContent: 'center' }}>
                <button className="btn btn-secondary btn-sm" disabled={page === 1} onClick={() => setPage(p => Math.max(1, p - 1))}>← Prev</button>
                <span className="text-muted text-sm">Page {page} of {totalPages} ({total} total)</span>
                <button className="btn btn-secondary btn-sm" disabled={page === totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))}>Next →</button>
              </div>
            )}
          </>
        )}

        {emails.some(e => e.status === 'Failed' && e.errorMessage) && (
          <div className="error-box mt-4" style={{ marginTop: 16 }}>
            <strong>Failed emails:</strong> Some emails failed. Click &quot;Retry&quot; to re-queue them for immediate processing.
          </div>
        )}

        {/* ── Archive Section ─────────────────────────────────────────────────── */}
        <div style={{ marginTop: 32 }}>
          <button
            className="btn btn-ghost"
            style={{
              display: 'flex', alignItems: 'center', gap: 8, width: '100%',
              justifyContent: 'space-between', padding: '12px 16px',
              border: '1px solid var(--border)', borderRadius: 10,
              background: showArchive ? 'var(--bg-hover)' : 'var(--bg-card)',
            }}
            onClick={() => setShowArchive(v => !v)}
          >
            <span style={{ fontWeight: 600, fontSize: 14 }}>📁 Archive — Previous Months</span>
            <span className="text-muted text-sm">{showArchive ? '▲ Collapse' : '▼ Expand'}</span>
          </button>

          {showArchive && (
            <div className="card" style={{ marginTop: 12 }}>
              <div className="filters-bar" style={{ marginBottom: 16 }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Select Month:</label>
                <select
                  className="form-select"
                  value={archiveMonth}
                  onChange={e => { setArchiveMonth(e.target.value); setArchivePage(1) }}
                  style={{ minWidth: 200 }}
                >
                  <option value="">— Choose a month —</option>
                  {previousMonths.map(m => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
                {archiveMonth && (
                  <span className="text-muted text-sm">{archiveTotal} record{archiveTotal !== 1 ? 's' : ''}</span>
                )}
              </div>

              {!archiveMonth ? (
                <div className="empty-state" style={{ padding: 24 }}>
                  <p>Select a month above to view archived emails.</p>
                </div>
              ) : archiveLoading ? (
                <div className="empty-state"><div className="spinner" /></div>
              ) : (
                <>
                  <EmailTable rows={archiveEmails} onView={viewDetail} />
                  {archiveTotalPages > 1 && (
                    <div className="flex gap-2" style={{ marginTop: 16, alignItems: 'center', justifyContent: 'center' }}>
                      <button className="btn btn-secondary btn-sm" disabled={archivePage === 1} onClick={() => setArchivePage(p => Math.max(1, p - 1))}>← Prev</button>
                      <span className="text-muted text-sm">Page {archivePage} of {archiveTotalPages}</span>
                      <button className="btn btn-secondary btn-sm" disabled={archivePage === archiveTotalPages} onClick={() => setArchivePage(p => Math.min(archiveTotalPages, p + 1))}>Next →</button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {viewEmail && <ViewEmailModal email={viewEmail} onClose={() => setViewEmail(null)} />}
    </>
  )
}
