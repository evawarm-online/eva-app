'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useToast } from '@/components/ToastProvider'
import { getJson, usePolling } from '@/lib/usePolling'

// ── Types ─────────────────────────────────────────────────────────────────────
interface Client { id: string; name: string }

interface RecipientListInfo {
  id: string
  name: string
  description: string | null
}

interface PlanSummary {
  id: string
  name: string
  createdAt: string
  clientId: string
  archived: boolean
  clientName: string
  groupName: string
  counts: { Scheduled: number; Processing: number; Sent: number; Failed: number; Cancelled: number; total: number }
  opens: number
  firstSlot: string | null
  lastSlot:  string | null
  lastUpdated: string | null
  inboxCount: number
  recipientLists: RecipientListInfo[]
}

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
  inbox:      { id?: string; email: string; connectionStatus?: string; provider?: string }
  recipient:  { email: string; name?: string; recipientList?: { id?: string; name: string; description?: string | null } }
  messageSet: { name: string; subject: string }
  group?:        { name: string }
  schedulePlan?: { id?: string; name: string }
}

// ── Status config ─────────────────────────────────────────────────────────────
const STATUS_COLORS: Record<string, string> = {
  Scheduled:  '#6366f1',
  Processing: '#f59e0b',
  Sent:       '#10b981',
  Failed:     '#ef4444',
  Cancelled:  '#9ca3af',
}
const STATUS_ICONS: Record<string, string> = {
  Scheduled: '⏳', Processing: '🔄', Sent: '✅', Failed: '❌', Cancelled: '✕',
}

function StatusBadge({ status }: { status: string }) {
  const cls: Record<string, string> = {
    Scheduled: 'badge-info', Processing: 'badge-warning',
    Sent: 'badge-success', Failed: 'badge-danger', Cancelled: 'badge-muted',
  }
  return <span className={`badge ${cls[status] || 'badge-muted'}`}>{status}</span>
}

// ── Searchable dropdown ───────────────────────────────────────────────────────
function SearchableSelect({ placeholder, options, value, onChange }: {
  placeholder: string; options: { label: string; value: string }[]
  value: string; onChange: (v: string) => void
}) {
  const [open, setOpen]   = useState(false)
  const [q,    setQ]      = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [])

  const sel      = options.find(o => o.value === value)
  const filtered = options.filter(o => o.label.toLowerCase().includes(q.toLowerCase()))
  const choose   = (v: string) => { onChange(v); setOpen(false); setQ('') }

  return (
    <div ref={ref} style={{ position: 'relative', minWidth: 200 }}>
      <div className="form-select" style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', userSelect: 'none' }}
        onClick={() => { setOpen(v => !v); setQ('') }}>
        <span style={{ flex: 1, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {sel ? sel.label : <span style={{ color: 'var(--text-muted)' }}>{placeholder}</span>}
        </span>
        {value
          ? <span onClick={e => { e.stopPropagation(); onChange(''); setQ('') }} style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: 12 }}>✕</span>
          : <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>▾</span>}
      </div>
      {open && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 200, background: '#fff', border: '1px solid var(--border)', borderRadius: 8, boxShadow: '0 8px 24px rgba(0,0,0,.12)', maxHeight: 260, display: 'flex', flexDirection: 'column', marginTop: 4 }}>
          <div style={{ padding: '8px 8px 4px' }}>
            <input autoFocus className="form-input" style={{ width: '100%', fontSize: 12 }} placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} onClick={e => e.stopPropagation()} />
          </div>
          <div style={{ overflowY: 'auto', flex: 1 }}>
            <div style={{ padding: '6px 12px', fontSize: 13, cursor: 'pointer', color: 'var(--text-muted)' }} onMouseDown={() => choose('')}>— {placeholder} (all) —</div>
            {filtered.map(o => (
              <div key={o.value} onMouseDown={() => choose(o.value)} style={{ padding: '6px 12px', fontSize: 13, cursor: 'pointer', background: o.value === value ? 'var(--accent)' : undefined, color: o.value === value ? '#fff' : undefined }}>
                {o.label}
              </div>
            ))}
            {filtered.length === 0 && <div style={{ padding: '6px 12px', fontSize: 12, color: 'var(--text-muted)' }}>No results</div>}
          </div>
        </div>
      )}
    </div>
  )
}

// ── View email modal ──────────────────────────────────────────────────────────
function ViewEmailModal({ email, onClose }: { email: ScheduledEmail; onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Email Detail</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="two-col mb-3" style={{ marginBottom: 12 }}>
            <div><div className="form-label">From</div><div className="font-mono text-sm">{email.inbox.email}</div></div>
            <div><div className="form-label">To</div><div className="font-mono text-sm">{email.recipient.email}</div></div>
          </div>
          <div className="two-col mb-3" style={{ marginBottom: 12 }}>
            <div><div className="form-label">Subject</div><div style={{ fontWeight: 600 }}>{email.messageSet.subject}</div></div>
            <div><div className="form-label">Status</div><StatusBadge status={email.status} /></div>
          </div>
          <div className="two-col mb-3" style={{ marginBottom: 12 }}>
            <div><div className="form-label">Scheduled At</div><div className="text-sm td-muted">{new Date(email.scheduledAt).toLocaleString('en-IN')}</div></div>
            <div><div className="form-label">Sent At</div><div className="text-sm td-muted">{email.sentAt ? new Date(email.sentAt).toLocaleString('en-IN') : '—'}</div></div>
          </div>
          {email.status === 'Sent' && (
            <div className="two-col mb-3" style={{ marginBottom: 12 }}>
              <div>
                <div className="form-label">📬 First Opened</div>
                {email.openedAt
                  ? <div style={{ color: 'var(--success)', fontWeight: 600, fontSize: 13 }}>✓ {new Date(email.openedAt).toLocaleString('en-IN')}</div>
                  : <div className="text-sm td-muted">Not opened yet</div>}
              </div>
              <div>
                <div className="form-label">👁 Open Count</div>
                <div style={{ fontSize: 22, fontWeight: 700, color: email.openCount > 0 ? 'var(--success)' : 'var(--text-muted)' }}>{email.openCount}</div>
              </div>
            </div>
          )}
          {email.errorMessage && <div className="error-box mb-3" style={{ marginBottom: 12 }}><strong>Error:</strong> {email.errorMessage}</div>}
          {email.generatedBody
            ? <div><div className="form-label" style={{ marginBottom: 6 }}>Generated Email Body</div><div className="email-body">{email.generatedBody}</div></div>
            : <div className="info-box">{email.status === 'Sent' ? 'Email sent via Gmail. Open count updates when recipient opens it.' : 'Email body available after sending.'}</div>}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

// ── Campaign card ─────────────────────────────────────────────────────────────
function CampaignCard({
  plan, expanded, refreshTick, onToggle, onCancel, onRetry, onDelete, onSimOpen, onView, onArchive, onDeletePlan,
}: {
  plan: PlanSummary
  expanded: boolean
  refreshTick: number
  onToggle: () => void
  onCancel: (id: string) => void
  onRetry:  (id: string) => void
  onDelete: (id: string, status: string) => void
  onSimOpen: (id: string) => void
  onView:   (e: ScheduledEmail) => void
  onArchive: (id: string, archived: boolean) => void
  onDeletePlan: (id: string, name: string) => void
}) {
  const [emails,  setEmails]  = useState<ScheduledEmail[]>([])
  const [loading, setLoading] = useState(false)
  const [loaded,  setLoaded]  = useState(false)
  const [statusFilter, setStatusFilter] = useState('')
  const [expandedInboxes, setExpandedInboxes] = useState<Set<string>>(new Set())
  const [selectedByInbox, setSelectedByInbox] = useState<Record<string, Set<string>>>({})
  const { toast } = useToast()

  const latestLoad = useRef(0)
  const loadEmails = useCallback(async () => {
    const load = ++latestLoad.current
    setLoading(true)
    try {
      const d = await getJson<{ emails: ScheduledEmail[] }>(`/api/scheduled-emails?schedulePlanId=${encodeURIComponent(plan.id)}&limit=1000`)
      if (load !== latestLoad.current) return
      setEmails(d.emails)
      setLoaded(true)
    } catch (e) {
      console.error(e) // keep showing the rows we already have
    } finally {
      if (load === latestLoad.current) setLoading(false)
    }
  }, [plan.id])

  // Reload the rows only when something in this send changed, or on a manual refresh
  useEffect(() => {
    if (expanded) {
      loadEmails()
    }
  }, [expanded, refreshTick, plan.lastUpdated, plan.counts.total, loadEmails])

  const refresh = () => {
    loadEmails()
  }

  const visibleEmails = statusFilter ? emails.filter(e => e.status === statusFilter) : emails

  // Group emails by inbox
  const inboxGroups = (() => {
    const map = new Map<string, {
      key: string
      email: string
      connectionStatus: string
      provider: string
      allEmails: ScheduledEmail[]
      visible: ScheduledEmail[]
      lists: RecipientListInfo[]
    }>()
    for (const e of emails) {
      const key = e.inbox.id || e.inbox.email
      let group = map.get(key)
      if (!group) {
        group = {
          key,
          email: e.inbox.email,
          connectionStatus: e.inbox.connectionStatus || 'unknown',
          provider: e.inbox.provider || 'gmail',
          allEmails: [],
          visible: [],
          lists: [],
        }
        map.set(key, group)
      }
      group.allEmails.push(e)
      if (!statusFilter || e.status === statusFilter) {
        group.visible.push(e)
      }
      const rl = e.recipient.recipientList
      if (rl) {
        const rlId = rl.id || rl.name
        if (!group.lists.some(x => (x.id || x.name) === rlId)) {
          group.lists.push({ id: rlId, name: rl.name, description: rl.description ?? null })
        }
      }
    }
    const groups = Array.from(map.values())
    return statusFilter ? groups.filter(g => g.visible.length > 0) : groups
  })()

  const toggleInboxExpand = (inboxKey: string) => {
    setExpandedInboxes(prev => {
      const next = new Set(prev)
      if (next.has(inboxKey)) next.delete(inboxKey)
      else next.add(inboxKey)
      return next
    })
  }

  const toggleRow = (inboxKey: string, id: string) => {
    setSelectedByInbox(prev => {
      const next = new Set(prev[inboxKey] || [])
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return { ...prev, [inboxKey]: next }
    })
  }

  const toggleAllForInbox = (inboxKey: string, rows: ScheduledEmail[]) => {
    setSelectedByInbox(prev => {
      const current = prev[inboxKey] || new Set<string>()
      const allSel = rows.length > 0 && rows.every(e => current.has(e.id))
      const next = new Set(current)
      rows.forEach(e => (allSel ? next.delete(e.id) : next.add(e.id)))
      return { ...prev, [inboxKey]: next }
    })
  }

  const bulkAction = async (action: string, ids: string[], inboxKey?: string) => {
    const res  = await fetch('/api/scheduled-emails/bulk-action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ids }) })
    const data = await res.json()
    if (!res.ok) { toast(data.error || 'Failed', 'error'); return }
    toast(`Done — ${data.affected} email(s) affected`, 'success')
    if (inboxKey) {
      setSelectedByInbox(prev => ({ ...prev, [inboxKey]: new Set() }))
    } else {
      setSelectedByInbox({})
    }
    refresh()
  }

  // Completion %
  const pct = plan.counts.total > 0 ? Math.round(((plan.counts.Sent + plan.counts.Failed + plan.counts.Cancelled) / plan.counts.total) * 100) : 0
  const sentPct = plan.counts.total > 0 ? Math.round((plan.counts.Sent / plan.counts.total) * 100) : 0

  const fmtDate = (d: string | null) => d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
  const fmtTime = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  const fmtDT   = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' ' + fmtTime(d)

  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden', marginBottom: 12, background: 'var(--surface)' }}>
      {/* Campaign header row */}
      <div
        style={{ padding: '14px 18px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}
        onClick={onToggle}
      >
        {/* Chevron */}
        <span style={{ fontSize: 13, color: 'var(--text-muted)', transition: 'transform .2s', display: 'inline-block', transform: expanded ? 'rotate(90deg)' : 'none', flexShrink: 0 }}>▶</span>

        {/* Plan name + meta */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            📋 {plan.name}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>
            {plan.clientName} · {plan.groupName} · <strong>{plan.inboxCount}</strong> inbox{plan.inboxCount !== 1 ? 'es' : ''} · {fmtDate(plan.firstSlot)}{plan.lastSlot && plan.lastSlot !== plan.firstSlot ? ` → ${fmtDate(plan.lastSlot)}` : ''}
          </div>
          {plan.recipientLists && plan.recipientLists.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {plan.recipientLists.map(rl => (
                <span
                  key={rl.id}
                  style={{
                    fontSize: 11, padding: '2px 8px', borderRadius: 6,
                    background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.2)',
                    color: 'var(--accent)', fontWeight: 600,
                  }}
                >
                  📋 {rl.name}{rl.description ? ` — ${rl.description}` : ''}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Progress bar */}
        <div style={{ width: 80, flexShrink: 0 }}>
          <div style={{ height: 6, borderRadius: 3, background: '#e5e7eb', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${sentPct}%`, background: '#10b981', transition: 'width .4s', borderRadius: 3 }} />
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2, textAlign: 'center' }}>{sentPct}% sent</div>
        </div>

        {/* Status pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
          {(['Scheduled','Processing','Sent','Failed','Cancelled'] as const).map(s => {
            const count = plan.counts[s]
            if (count === 0 && s !== 'Sent') return null
            return (
              <span key={s} style={{
                fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20,
                background: `${STATUS_COLORS[s]}18`,
                color: STATUS_COLORS[s],
                border: `1px solid ${STATUS_COLORS[s]}40`,
              }}>
                {STATUS_ICONS[s]} {count}
              </span>
            )
          })}
          {plan.opens > 0 && (
            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 20, background: 'rgba(99,102,241,0.1)', color: 'var(--accent)', border: '1px solid rgba(99,102,241,0.3)' }}>
              👁 {plan.opens}
            </span>
          )}
        </div>

        {/* Total */}
        <div style={{ textAlign: 'center', flexShrink: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 18 }}>{plan.counts.total}</div>
          <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>emails</div>
        </div>

        {/* Quick retry failed */}
        {plan.counts.Failed > 0 && (
          <button
            className="btn btn-danger btn-sm"
            style={{ fontSize: 11, flexShrink: 0 }}
            onClick={e => {
              e.stopPropagation()
              if (confirm(`Retry ${plan.counts.Failed} failed email(s) in this send?`)) {
                fetch(`/api/scheduled-emails?schedulePlanId=${encodeURIComponent(plan.id)}&status=Failed&limit=500`)
                  .then(r => r.json())
                  .then(d => {
                    const ids = (d.emails || []).map((e: { id: string }) => e.id)
                    if (ids.length) bulkAction('retry', ids)
                  })
              }
            }}
          >
            🔁 Retry Failed ({plan.counts.Failed})
          </button>
        )}

        {/* Archive / Restore button */}
        <button
          title={plan.archived ? 'Restore to Active' : 'Move to Archive'}
          onClick={e => { e.stopPropagation(); onArchive(plan.id, !plan.archived) }}
          style={{
            flexShrink: 0, background: 'none',
            border: `1px solid ${plan.archived ? 'rgba(16,185,129,0.4)' : 'rgba(0,0,0,0.12)'}`,
            borderRadius: 8, padding: '4px 10px', fontSize: 11, cursor: 'pointer',
            color: plan.archived ? '#10b981' : 'var(--text-muted)', fontWeight: 600,
          }}
        >
          {plan.archived ? '↩ Restore' : '🗄 Archive'}
        </button>

        {/* Delete entire campaign */}
        <button
          title="Delete entire send and all its emails"
          onClick={e => {
            e.stopPropagation()
            onDeletePlan(plan.id, plan.name)
          }}
          style={{
            flexShrink: 0, background: 'none',
            border: '1px solid rgba(239,68,68,0.3)',
            borderRadius: 8, padding: '4px 10px', fontSize: 11, cursor: 'pointer',
            color: '#ef4444', fontWeight: 600,
          }}
        >
          🗑 Delete
        </button>
      </div>

      {/* Expanded inbox hierarchy */}
      {expanded && (
        <div style={{ borderTop: '1px solid var(--border)', background: 'var(--bg, #fff)' }}>
          {/* Sub-toolbar */}
          <div style={{ padding: '10px 18px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', borderBottom: '1px solid var(--border)', background: 'rgba(0,0,0,0.02)' }}>
            {/* Status filter tabs */}
            <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
              {['', 'Scheduled', 'Processing', 'Sent', 'Failed', 'Cancelled'].map(s => (
                <button key={s} onClick={() => setStatusFilter(s)} style={{
                  padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                  border: `1px solid ${!s ? 'var(--border)' : STATUS_COLORS[s] + '60'}`,
                  background: statusFilter === s ? (s ? STATUS_COLORS[s] : 'var(--accent)') : 'transparent',
                  color: statusFilter === s ? '#fff' : (s ? STATUS_COLORS[s] : 'var(--text-muted)'),
                }}>
                  {s || 'All'} {s ? `(${plan.counts[s as keyof typeof plan.counts]})` : `(${plan.counts.total})`}
                </button>
              ))}
            </div>

            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={refresh}>🔄 Refresh</button>

            <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)' }}>
              {loading ? (loaded ? 'Updating…' : 'Loading…') : `${inboxGroups.length} inbox${inboxGroups.length !== 1 ? 'es' : ''} · ${visibleEmails.length} email${visibleEmails.length !== 1 ? 's' : ''}`}
            </span>
          </div>

          {loading && !loaded ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 32 }}><div className="spinner" /></div>
          ) : !loaded ? (
            <div className="empty-state" style={{ padding: 24 }}>Could not load emails. Click Refresh to try again.</div>
          ) : inboxGroups.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>No emails in this send{statusFilter ? ` with status "${statusFilter}"` : ''}.</div>
          ) : (
            <div style={{ padding: '12px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              {inboxGroups.map(ixGroup => {
                const isInboxOpen = expandedInboxes.has(ixGroup.key)
                const ixTotal = ixGroup.allEmails.length
                const ixSent = ixGroup.allEmails.filter(e => e.status === 'Sent').length
                const ixFailed = ixGroup.allEmails.filter(e => e.status === 'Failed').length
                const ixScheduled = ixGroup.allEmails.filter(e => e.status === 'Scheduled').length
                const ixPct = ixTotal > 0 ? Math.round((ixSent / ixTotal) * 100) : 0
                const isDisconnected = ixGroup.connectionStatus === 'disconnected'

                const ixSelected = selectedByInbox[ixGroup.key] || new Set<string>()
                const ixVisible = ixGroup.visible
                const ixAllSel = ixVisible.length > 0 && ixVisible.every(e => ixSelected.has(e.id))
                const ixSomeSel = ixVisible.some(e => ixSelected.has(e.id))
                const ixSelectedIds = Array.from(ixSelected)
                const ixSelEmails = ixVisible.filter(e => ixSelected.has(e.id))

                return (
                  <div
                    key={ixGroup.key}
                    style={{
                      border: `1px solid ${isDisconnected ? 'rgba(239,68,68,0.4)' : 'var(--border)'}`,
                      borderRadius: 10,
                      overflow: 'hidden',
                      background: 'var(--bg-card, var(--surface))',
                    }}
                  >
                    {/* Inbox Header Row */}
                    <div
                      onClick={() => toggleInboxExpand(ixGroup.key)}
                      style={{
                        padding: '12px 16px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        flexWrap: 'wrap',
                        background: isInboxOpen ? 'rgba(99,102,241,0.04)' : 'transparent',
                      }}
                    >
                      <span style={{
                        fontSize: 12, color: 'var(--text-muted)', display: 'inline-block',
                        transition: 'transform .15s', transform: isInboxOpen ? 'rotate(90deg)' : 'none',
                      }}>▶</span>

                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>{ixGroup.email}</span>
                          <span className={`badge ${['connected', 'demo_connected'].includes(ixGroup.connectionStatus) ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: 10 }}>
                            {ixGroup.connectionStatus === 'demo_connected' ? 'Demo Connected' : ixGroup.connectionStatus}
                          </span>
                        </div>
                        {ixGroup.lists.length > 0 && (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                            {ixGroup.lists.map(rl => (
                              <span key={rl.id} style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                📋 <strong>{rl.name}</strong>{rl.description ? ` — ${rl.description}` : ''}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Inbox progress bar */}
                      <div style={{ width: 110, flexShrink: 0 }}>
                        <div style={{ height: 5, borderRadius: 3, background: '#e5e7eb', overflow: 'hidden' }}>
                          <div style={{ height: '100%', width: `${ixPct}%`, background: '#10b981', borderRadius: 3 }} />
                        </div>
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 3, textAlign: 'center' }}>
                          {ixSent} / {ixTotal} sent ({ixPct}%)
                        </div>
                      </div>

                      {/* Counts */}
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0, fontSize: 11, fontWeight: 700 }}>
                        <span style={{ color: '#10b981' }}>✅ {ixSent}</span>
                        {ixScheduled > 0 && <span style={{ color: '#6366f1' }}>⏳ {ixScheduled}</span>}
                        {ixFailed > 0 && <span style={{ color: '#ef4444' }}>❌ {ixFailed}</span>}
                      </div>
                    </div>

                    {/* Disconnected warning banner */}
                    {isDisconnected && (
                      <div style={{
                        padding: '8px 16px',
                        background: 'rgba(239,68,68,0.08)',
                        borderTop: '1px solid rgba(239,68,68,0.2)',
                        fontSize: 12,
                        color: '#dc2626',
                        fontWeight: 600,
                      }}>
                        ⚠ This inbox is currently disconnected — reconnect it in <a href="/inboxes" style={{ color: '#dc2626', textDecoration: 'underline' }}>Inboxes</a> or <a href="/teams" style={{ color: '#dc2626', textDecoration: 'underline' }}>Teams</a> so pending emails can send.
                      </div>
                    )}

                    {/* Expanded Recipients Table for this Inbox */}
                    {isInboxOpen && (
                      <div style={{ borderTop: '1px solid var(--border)' }}>
                        {/* Per-inbox bulk toolbar */}
                        {ixSelectedIds.length > 0 && (
                          <div style={{
                            padding: '8px 16px',
                            background: 'rgba(99,102,241,0.06)',
                            borderBottom: '1px solid var(--border)',
                            display: 'flex',
                            gap: 8,
                            alignItems: 'center',
                            flexWrap: 'wrap',
                          }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>
                              ☑ {ixSelectedIds.length} selected in {ixGroup.email}
                            </span>
                            {ixSelEmails.some(e => e.status === 'Failed') && (
                              <button className="btn btn-sm" style={{ fontSize: 11, background: '#10b981', color: '#fff' }} onClick={() => bulkAction('retry', ixSelectedIds, ixGroup.key)}>🔁 Retry</button>
                            )}
                            {ixSelEmails.some(e => ['Scheduled', 'Failed'].includes(e.status)) && (
                              <button className="btn btn-sm" style={{ fontSize: 11, background: '#f59e0b', color: '#fff' }} onClick={() => { if (confirm(`Cancel ${ixSelectedIds.length} email(s)?`)) bulkAction('cancel', ixSelectedIds, ixGroup.key) }}>✕ Cancel</button>
                            )}
                            <button className="btn btn-sm" style={{ fontSize: 11, background: '#ef4444', color: '#fff' }} onClick={() => { if (confirm(`Delete ${ixSelectedIds.length} record(s)?`)) bulkAction('delete', ixSelectedIds, ixGroup.key) }}>🗑 Delete</button>
                            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => setSelectedByInbox(prev => ({ ...prev, [ixGroup.key]: new Set() }))}>Clear</button>
                          </div>
                        )}

                        <div style={{ overflowX: 'auto' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
                                <th style={{ padding: '8px 12px', textAlign: 'left', width: 36 }}>
                                  <input
                                    type="checkbox"
                                    checked={ixAllSel}
                                    ref={el => { if (el) el.indeterminate = ixSomeSel && !ixAllSel }}
                                    onChange={() => toggleAllForInbox(ixGroup.key, ixVisible)}
                                  />
                                </th>
                                <th style={{ padding: '8px 10px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>Recipient</th>
                                <th style={{ padding: '8px 10px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>Recipient List</th>
                                <th style={{ padding: '8px 10px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>Scheduled At</th>
                                <th style={{ padding: '8px 10px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600 }}>Status</th>
                                <th style={{ padding: '8px 10px', textAlign: 'center', color: 'var(--text-muted)', fontWeight: 600 }}>Att.</th>
                                <th style={{ padding: '8px 10px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600, whiteSpace: 'nowrap' }}>Sent At</th>
                                <th style={{ padding: '8px 10px', textAlign: 'center', color: 'var(--text-muted)', fontWeight: 600 }}>Opens</th>
                                <th style={{ padding: '8px 10px', textAlign: 'left', color: 'var(--text-muted)', fontWeight: 600 }}>Actions</th>
                              </tr>
                            </thead>
                            <tbody>
                              {ixVisible.map((e, i) => {
                                const isSel = ixSelected.has(e.id)
                                return (
                                  <tr key={e.id} style={{ background: isSel ? 'rgba(99,102,241,0.06)' : i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.015)', borderBottom: '1px solid var(--border)' }}>
                                    <td style={{ padding: '7px 12px' }}>
                                      <input type="checkbox" checked={isSel} onChange={() => toggleRow(ixGroup.key, e.id)} />
                                    </td>
                                    <td style={{ padding: '7px 10px', fontFamily: 'monospace', color: 'var(--text-muted)', maxWidth: 200 }}>
                                      <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12 }}>
                                        {e.recipient.email}
                                        {e.recipient.name && <span style={{ color: 'var(--text-muted)', fontFamily: 'sans-serif', marginLeft: 4, fontSize: 11 }}>({e.recipient.name})</span>}
                                      </span>
                                    </td>
                                    <td style={{ padding: '7px 10px' }}>
                                      {e.recipient.recipientList
                                        ? <span style={{ fontSize: 10, padding: '2px 6px', borderRadius: 4, background: 'rgba(99,102,241,0.1)', color: 'var(--accent)' }}>📋 {e.recipient.recipientList.name}</span>
                                        : <span style={{ color: 'var(--text-muted)' }}>—</span>}
                                    </td>
                                    <td style={{ padding: '7px 10px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: 11 }}>{fmtDT(e.scheduledAt)}</td>
                                    <td style={{ padding: '7px 10px' }}><StatusBadge status={e.status} /></td>
                                    <td style={{ padding: '7px 10px', textAlign: 'center', color: 'var(--text-muted)' }}>{e.attempts}</td>
                                    <td style={{ padding: '7px 10px', whiteSpace: 'nowrap', color: 'var(--text-muted)', fontSize: 11 }}>
                                      {e.sentAt ? fmtTime(e.sentAt) : '—'}
                                    </td>
                                    <td style={{ padding: '7px 10px', textAlign: 'center' }}>
                                      {e.status === 'Sent'
                                        ? e.openCount > 0
                                          ? <span style={{ color: '#10b981', fontWeight: 700, cursor: 'help' }} title={`First opened: ${e.openedAt ? new Date(e.openedAt).toLocaleString('en-IN') : ''}`}>👁 {e.openCount}</span>
                                          : <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>—</span>
                                        : <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>—</span>}
                                    </td>
                                    <td style={{ padding: '7px 10px' }}>
                                      <div style={{ display: 'flex', gap: 4 }}>
                                        <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => onView(e)}>View</button>
                                        {e.status === 'Sent' && (
                                          <button className="btn btn-ghost btn-sm" style={{ fontSize: 10, color: 'var(--text-muted)', border: '1px dashed var(--border)' }} title="Simulate open" onClick={() => onSimOpen(e.id)}>👁</button>
                                        )}
                                        {e.status === 'Failed' && (
                                          <button className="btn btn-sm" style={{ fontSize: 11, background: '#10b981', color: '#fff' }} onClick={() => onRetry(e.id)}>Retry</button>
                                        )}
                                        {['Scheduled', 'Processing'].includes(e.status) && (
                                          <button className="btn btn-sm" style={{ fontSize: 11, background: '#ef4444', color: '#fff' }} onClick={() => onCancel(e.id)}>Cancel</button>
                                        )}
                                        <button className="btn btn-ghost btn-sm" style={{ fontSize: 10, color: '#ef4444', border: '1px solid #fca5a5' }} title="Delete" onClick={() => onDelete(e.id, e.status)}>🗑</button>
                                      </div>
                                    </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* Expanded footer summary */}
          {visibleEmails.length > 0 && (
            <div style={{ padding: '10px 18px', borderTop: '1px solid var(--border)', background: 'rgba(0,0,0,0.02)', display: 'flex', gap: 16, fontSize: 12, color: 'var(--text-muted)', flexWrap: 'wrap' }}>
              <span>Total: <strong style={{ color: 'var(--text)' }}>{plan.counts.total}</strong></span>
              <span>✅ Sent: <strong style={{ color: '#10b981' }}>{plan.counts.Sent}</strong></span>
              {plan.counts.Failed > 0 && <span>❌ Failed: <strong style={{ color: '#ef4444' }}>{plan.counts.Failed}</strong></span>}
              {plan.counts.Scheduled > 0 && <span>⏳ Scheduled: <strong style={{ color: '#6366f1' }}>{plan.counts.Scheduled}</strong></span>}
              {plan.opens > 0 && <span>👁 Opens: <strong style={{ color: '#6366f1' }}>{plan.opens}</strong></span>}
              <span style={{ marginLeft: 'auto' }}>
                Open rate: <strong style={{ color: plan.counts.Sent > 0 ? '#6366f1' : 'var(--text-muted)' }}>
                  {plan.counts.Sent > 0 ? `${Math.round((plan.opens / plan.counts.Sent) * 100)}%` : '—'}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Main queue page ───────────────────────────────────────────────────────────
export default function QueuePage() {
  const { toast } = useToast()

  const [plans,   setPlans]   = useState<PlanSummary[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)

  const [filterClient, setFilterClient] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [activeTab,    setActiveTab]    = useState<'active' | 'archived'>('active')
  const [viewEmail,    setViewEmail]    = useState<ScheduledEmail | null>(null)

  // Which plan is expanded
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [refreshing,  setRefreshing]  = useState(false)

  // Refreshes in the background: what is on screen stays until new data arrives
  const latestFetch = useRef(0)
  const fetchPlans = useCallback(async () => {
    const current = ++latestFetch.current
    const params = new URLSearchParams()
    if (filterClient) params.set('clientId', filterClient)
    try {
      const pd = await getJson<PlanSummary[]>(`/api/scheduled-emails/by-plan?${params}`)
      if (current === latestFetch.current) setPlans(pd)
    } catch (e) {
      console.error(e)
    } finally {
      if (current === latestFetch.current) setLoading(false)
    }
  }, [filterClient])
  usePolling(fetchPlans, 30000)

  useEffect(() => {
    getJson<Client[]>('/api/clients').then(setClients).catch(console.error)
  }, [])

  const manualRefresh = async () => {
    setRefreshing(true)
    setRefreshTick(t => t + 1)
    await fetchPlans()
    setRefreshing(false)
  }

  // Per-email actions (passed into CampaignCard)
  const cancel = async (id: string) => {
    const res = await fetch(`/api/scheduled-emails/${id}/cancel`, { method: 'POST' })
    if (!res.ok) { const e = await res.json(); toast(e.error, 'error'); return }
    toast('Email cancelled', 'success')
    fetchPlans()
  }
  const retry = async (id: string) => {
    const res = await fetch(`/api/scheduled-emails/${id}/retry`, { method: 'POST' })
    if (!res.ok) { const e = await res.json(); toast(e.error, 'error'); return }
    toast('Email queued for retry', 'success')
    fetchPlans()
  }
  const deleteOne = async (id: string, status: string) => {
    if (!confirm(`Delete this ${status} email record? This cannot be undone.`)) return
    const res = await fetch(`/api/scheduled-emails/${id}`, { method: 'DELETE' })
    if (!res.ok) { const e = await res.json(); toast(e.error, 'error'); return }
    toast('Deleted', 'success')
    fetchPlans()
  }
  const archivePlan = async (id: string, archived: boolean) => {
    const res = await fetch(`/api/schedule-plans/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived }),
    })
    if (!res.ok) { toast('Failed to update', 'error'); return }
    toast(archived ? '🗄 Send archived' : '↩ Send restored to active', 'success')
    if (expandedId === id) setExpandedId(null)
    fetchPlans()
  }
  const deletePlan = async (id: string, name: string) => {
    if (!confirm(`Delete send "${name}" and ALL its emails permanently?\n\nThis cannot be undone.`)) return
    const res = await fetch(`/api/schedule-plans/${id}`, { method: 'DELETE' })
    if (!res.ok) { toast('Failed to delete send', 'error'); return }
    toast(`🗑 Send "${name}" deleted`, 'success')
    if (expandedId === id) setExpandedId(null)
    fetchPlans()
  }
  const simulateOpen = async (id: string) => {
    try { await fetch(`/api/track/open/${id}`, { cache: 'no-store' }); toast('Open tracked!', 'success'); setTimeout(fetchPlans, 500) }
    catch { toast('Failed to simulate open', 'error') }
  }
  const viewDetail = async (email: ScheduledEmail) => {
    const res  = await fetch(`/api/scheduled-emails/${email.id}`)
    const full = await res.json()
    setViewEmail(full)
  }

  // Split plans by archived status, then apply filters
  const activePlans   = plans.filter(p => !p.archived)
  const archivedPlans = plans.filter(p =>  p.archived)
  const matchesStatus = (p: PlanSummary, status: string) =>
    !status || (p.counts[status as keyof typeof p.counts] ?? 0) > 0
  // The open send stays put even if a refresh finds it finished (and auto-archived)
  const visiblePlans  = plans
    .filter(p => p.id === expandedId || (p.archived === (activeTab === 'archived') && matchesStatus(p, filterStatus)))
    .filter(p => !filterClient || p.clientId === filterClient)
  const changeStatusFilter = (status: string) => {
    setFilterStatus(status)
    const open = plans.find(p => p.id === expandedId)
    if (open && !matchesStatus(open, status)) setExpandedId(null)
  }

  // Totals across active plans only (for summary boxes)
  const globalCounts = activePlans.reduce((acc, p) => ({
    Scheduled:  acc.Scheduled  + p.counts.Scheduled,
    Processing: acc.Processing + p.counts.Processing,
    Sent:       acc.Sent       + p.counts.Sent,
    Failed:     acc.Failed     + p.counts.Failed,
    Cancelled:  acc.Cancelled  + p.counts.Cancelled,
    total:      acc.total      + p.counts.total,
  }), { Scheduled: 0, Processing: 0, Sent: 0, Failed: 0, Cancelled: 0, total: 0 })

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Queue</h1>
          <p className="page-subtitle">Sends grouped by schedule plan — click to expand and see individual emails</p>
        </div>
        <div className="flex gap-2" style={{ alignItems: 'center' }}>
          <span className="text-muted text-sm">Auto-refresh 30s</span>
          <button className="btn btn-ghost btn-sm" disabled={refreshing} onClick={manualRefresh}>{refreshing ? 'Refreshing…' : '🔄 Refresh'}</button>
          {globalCounts.Failed > 0 && (
            <span className="btn btn-danger btn-sm" style={{ fontSize: 12 }}>
              🔁 {globalCounts.Failed} Failed
            </span>
          )}
        </div>
      </div>

      <div className="page-body">
        {/* ── Active/Archived tabs ──────────────────────────────────────── */}
        <div style={{ display: 'flex', gap: 0, marginBottom: 20, borderBottom: '2px solid var(--border)' }}>
          {(['active', 'archived'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => { setActiveTab(tab); setExpandedId(null); setFilterStatus('') }}
              style={{
                padding: '10px 24px', border: 'none', background: 'none', cursor: 'pointer',
                fontSize: 14, fontWeight: 700, borderBottom: activeTab === tab ? '2px solid var(--accent)' : '2px solid transparent',
                marginBottom: -2, color: activeTab === tab ? 'var(--accent)' : 'var(--text-muted)',
                display: 'flex', alignItems: 'center', gap: 8,
              }}
            >
              {tab === 'active' ? '📋 Active' : '🗄 Archived'}
              <span style={{
                fontSize: 11, fontWeight: 700, padding: '1px 7px', borderRadius: 20,
                background: activeTab === tab ? 'var(--accent)' : 'var(--border)',
                color: activeTab === tab ? '#fff' : 'var(--text-muted)',
              }}>
                {tab === 'active' ? activePlans.length : archivedPlans.length}
              </span>
            </button>
          ))}
        </div>

        {/* ── Global status summary (active tab only) ───────────────────── */}
        {activeTab === 'active' && (
          <div style={{ display: 'flex', gap: 10, marginBottom: 20, flexWrap: 'wrap' }}>
            {(['Scheduled','Processing','Sent','Failed','Cancelled'] as const).map(s => {
              const count = globalCounts[s]
              const active = filterStatus === s
              return (
                <div key={s} onClick={() => changeStatusFilter(filterStatus === s ? '' : s)} style={{
                  minWidth: 110, padding: '12px 18px', borderRadius: 12, cursor: 'pointer',
                  background: active ? STATUS_COLORS[s] : 'var(--surface)',
                  border: `2px solid ${active ? STATUS_COLORS[s] : 'var(--border)'}`,
                  transition: 'all .15s', boxShadow: active ? `0 4px 14px ${STATUS_COLORS[s]}40` : undefined,
                }}>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: active ? 'rgba(255,255,255,.8)' : 'var(--text-muted)' }}>{s}</div>
                  <div style={{ fontSize: 28, fontWeight: 800, marginTop: 2, color: active ? '#fff' : count > 0 ? STATUS_COLORS[s] : 'var(--text-muted)' }}>{count}</div>
                </div>
              )
            })}
            <div style={{ minWidth: 110, padding: '12px 18px', borderRadius: 12, background: 'var(--surface)', border: '2px solid var(--border)' }}>
              <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', color: 'var(--text-muted)' }}>Active</div>
              <div style={{ fontSize: 28, fontWeight: 800, marginTop: 2 }}>{activePlans.length}</div>
            </div>
          </div>
        )}

        {/* ── Archived tab banner ───────────────────────────────────────── */}
        {activeTab === 'archived' && archivedPlans.length > 0 && (
          <div style={{ marginBottom: 16, padding: '10px 16px', borderRadius: 8, background: 'rgba(107,114,128,0.08)', border: '1px solid rgba(107,114,128,0.2)', fontSize: 13, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <span>🗄</span>
            <span>Archived sends are read-only. Click <strong>↩ Restore</strong> on any send to move it back to Active.</span>
          </div>
        )}

        {/* ── Filters ───────────────────────────────────────────────────── */}
        <div style={{ display: 'flex', gap: 10, marginBottom: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <SearchableSelect
            placeholder="All clients"
            value={filterClient}
            onChange={setFilterClient}
            options={clients.map(c => ({ label: c.name, value: c.id }))}
          />
          {(filterClient || filterStatus) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilterClient(''); setFilterStatus('') }}>✕ Clear filters</button>
          )}
          <span className="text-muted text-sm" style={{ marginLeft: 'auto' }}>
            {visiblePlans.length} send{visiblePlans.length !== 1 ? 's' : ''}
            {filterStatus ? ` with "${filterStatus}" emails` : ''}
          </span>
        </div>

        {/* ── Campaign list ─────────────────────────────────────────────── */}
        {loading ? (
          <div className="empty-state"><div className="spinner" /></div>
        ) : visiblePlans.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 48 }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>{activeTab === 'archived' ? '🗄' : '📭'}</div>
            <h3 style={{ fontWeight: 700, marginBottom: 8 }}>
              {activeTab === 'archived' ? 'No archived sends' : 'No sends yet'}
            </h3>
            <p className="text-muted" style={{ marginBottom: 16 }}>
              {activeTab === 'archived'
                ? 'Archive completed sends from the Active tab to keep things tidy.'
                : 'Go to the Schedule tab to create your first send.'}
            </p>
            {activeTab === 'active' && <a href="/schedule" className="btn btn-primary">Go to Schedule →</a>}
          </div>
        ) : (
          <div>
            {visiblePlans.map(plan => (
              <CampaignCard
                key={plan.id}
                plan={plan}
                expanded={expandedId === plan.id}
                refreshTick={refreshTick}
                onToggle={() => setExpandedId(expandedId === plan.id ? null : plan.id)}
                onCancel={cancel}
                onRetry={retry}
                onDelete={deleteOne}
                onSimOpen={simulateOpen}
                onView={viewDetail}
                onArchive={archivePlan}
                onDeletePlan={deletePlan}
              />
            ))}
          </div>
        )}
      </div>

      {viewEmail && <ViewEmailModal email={viewEmail} onClose={() => setViewEmail(null)} />}
    </>
  )
}
