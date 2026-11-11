'use client'
import { useState, useEffect, useCallback } from 'react'

// ── Types ─────────────────────────────────────────────────────────────────────
interface Stats {
  totalClients: number
  connectedInboxes: number
  activeRecipients: number
  scheduled: number
  sentToday: number
  failed: number
  clientStats?: ClientStat[]
  lastCronAt: string | null
  schedulerActive: boolean
}

interface ClientStat {
  id: string
  name: string
  sent: number
  failed: number
  scheduled: number
  total: number
  successRate: number
  topErrors: { reason: string; count: number }[]
}

interface CampaignReport {
  id: string
  name: string
  archived: boolean
  createdAt: string
  clientName: string
  groupName: string
  counts: { total: number; sent: number; failed: number; scheduled: number; processing: number; cancelled: number }
  opens: number
  openRate: number
  deliveryRate: number
  firstSlot: string | null
  lastSlot: string | null
  topErrors: { reason: string; count: number }[]
  campaignStatus: 'empty' | 'active' | 'completed' | 'partial' | 'failed'
}

interface ScheduledEmail {
  id: string
  scheduledAt: string
  status: string
  inbox: { email: string }
  recipient: { email: string; name?: string }
  messageSet: { subject: string }
}

interface Inbox {
  id: string
  email: string
  connectionStatus: string
}

interface ActivityLog {
  id: string
  message: string
  level: string
  createdAt: string
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Scheduled: 'badge-info', Processing: 'badge-warning',
    Sent: 'badge-success', Failed: 'badge-danger', Cancelled: 'badge-muted',
    connected: 'badge-success', demo_connected: 'badge-accent', disconnected: 'badge-danger',
  }
  return <span className={`badge ${map[status] || 'badge-muted'}`}>{status}</span>
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

function fmtDate(iso: string | null) {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

const STATUS_COLORS: Record<string, string> = {
  active: '#6366f1', completed: '#10b981', partial: '#f59e0b', failed: '#ef4444', empty: '#9ca3af',
}
const STATUS_LABELS: Record<string, string> = {
  active: 'In Progress', completed: 'Completed', partial: 'Partial', failed: 'Failed', empty: 'Empty',
}

type SortKey = 'createdAt' | 'deliveryRate' | 'openRate' | 'total' | 'sent' | 'failed'

// ── Campaign status pill ──────────────────────────────────────────────────────
function CampaignStatusPill({ status }: { status: CampaignReport['campaignStatus'] }) {
  const color = STATUS_COLORS[status] || '#9ca3af'
  return (
    <span style={{
      fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 20,
      background: `${color}18`, color, border: `1px solid ${color}40`,
      whiteSpace: 'nowrap',
    }}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

// ── Mini progress bar ─────────────────────────────────────────────────────────
function MiniBar({ value, color, bg = '#e5e7eb' }: { value: number; color: string; bg?: string }) {
  return (
    <div style={{ height: 5, borderRadius: 3, background: bg, overflow: 'hidden', flex: 1, minWidth: 60 }}>
      <div style={{ height: '100%', width: `${Math.min(100, value)}%`, background: color, borderRadius: 3, transition: 'width .4s' }} />
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────
export default function DashboardPage() {
  const [stats,     setStats]     = useState<Stats | null>(null)
  const [campaigns, setCampaigns] = useState<CampaignReport[]>([])
  const [schedule,  setSchedule]  = useState<ScheduledEmail[]>([])
  const [inboxes,   setInboxes]   = useState<Inbox[]>([])
  const [logs,      setLogs]      = useState<ActivityLog[]>([])
  const [loading,   setLoading]   = useState(true)

  // Campaign report controls
  const [sortKey,       setSortKey]       = useState<SortKey>('createdAt')
  const [sortAsc,       setSortAsc]       = useState(false)
  const [showArchived,  setShowArchived]  = useState(false)
  const [clientFilter,  setClientFilter]  = useState('')
  const [statusFilter,  setStatusFilter]  = useState<CampaignReport['campaignStatus'] | ''>('')
  const [expandedCamp,  setExpandedCamp]  = useState<string | null>(null)

  const fetchAll = useCallback(async () => {
    try {
      const [s, camps, sc, ix, lgRes] = await Promise.all([
        fetch('/api/dashboard/stats').then(r => r.json()),
        fetch('/api/dashboard/campaigns').then(r => r.json()),
        fetch('/api/dashboard/schedule-today').then(r => r.json()),
        fetch('/api/inboxes').then(r => r.json()),
        fetch('/api/activity-log?limit=10').then(r => r.json()),
      ])
      setStats(s)
      setCampaigns(Array.isArray(camps) ? camps : [])
      setSchedule(Array.isArray(sc) ? sc : [])
      setInboxes(Array.isArray(ix) ? ix : [])
      setLogs(Array.isArray(lgRes?.logs) ? lgRes.logs : [])
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchAll()
    const iv = setInterval(fetchAll, 15000)
    return () => clearInterval(iv)
  }, [fetchAll])

  const kpis = [
    { label: 'Clients',           value: stats?.totalClients    ?? '—', cls: '' },
    { label: 'Connected Inboxes', value: stats?.connectedInboxes ?? '—', cls: 'accent' },
    { label: 'Active Recipients', value: stats?.activeRecipients ?? '—', cls: '' },
    { label: 'Scheduled',         value: stats?.scheduled        ?? '—', cls: 'warning' },
    { label: 'Sent Today',        value: stats?.sentToday        ?? '—', cls: 'success' },
    { label: 'Failed',            value: stats?.failed           ?? '—', cls: stats?.failed ? 'danger' : '' },
  ]

  if (loading) return (
    <div className="page-header"><div className="page-title loading">Loading dashboard...</div></div>
  )

  const clientStats  = stats?.clientStats || []
  const cronSilent   = stats?.lastCronAt ? (Date.now() - new Date(stats.lastCronAt).getTime()) > 5 * 60 * 1000 : true
  const cronNeverRan = !stats?.lastCronAt
  const schedulerPaused = stats?.schedulerActive === false

  // ── Campaign report derived data ──────────────────────────────────────────
  const uniqueClients = Array.from(new Set(campaigns.map(c => c.clientName))).sort()

  const filteredCampaigns = campaigns
    .filter(c => showArchived ? c.archived : !c.archived)
    .filter(c => !clientFilter || c.clientName === clientFilter)
    .filter(c => !statusFilter || c.campaignStatus === statusFilter)
    .sort((a, b) => {
      let va: number, vb: number
      if (sortKey === 'createdAt')    { va = new Date(a.createdAt).getTime(); vb = new Date(b.createdAt).getTime() }
      else if (sortKey === 'deliveryRate') { va = a.deliveryRate; vb = b.deliveryRate }
      else if (sortKey === 'openRate')     { va = a.openRate;     vb = b.openRate }
      else if (sortKey === 'total')        { va = a.counts.total;  vb = b.counts.total }
      else if (sortKey === 'sent')         { va = a.counts.sent;   vb = b.counts.sent }
      else                                 { va = a.counts.failed; vb = b.counts.failed }
      return sortAsc ? va - vb : vb - va
    })

  // Dashboard shows only the 5 most recent
  const DASH_LIMIT = 5
  const visibleCampaigns = filteredCampaigns.slice(0, DASH_LIMIT)
  const hasMore = filteredCampaigns.length > DASH_LIMIT

  // Aggregate totals across ALL filtered campaigns (not just visible 5)
  const totals = filteredCampaigns.reduce((acc, c) => ({
    total:    acc.total    + c.counts.total,
    sent:     acc.sent     + c.counts.sent,
    failed:   acc.failed   + c.counts.failed,
    opens:    acc.opens    + c.opens,
  }), { total: 0, sent: 0, failed: 0, opens: 0 })
  const overallDelivery = totals.total > 0 ? Math.round((totals.sent / totals.total) * 100) : 0
  const overallOpen     = totals.sent  > 0 ? Math.round((totals.opens / totals.sent)  * 100) : 0

  const sortBtn = (key: SortKey, label: string) => (
    <button
      onClick={() => { if (sortKey === key) setSortAsc(p => !p); else { setSortKey(key); setSortAsc(false) } }}
      style={{
        background: 'none', border: 'none', cursor: 'pointer', fontSize: 11,
        fontWeight: 700, color: sortKey === key ? 'var(--accent)' : 'var(--text-muted)',
        letterSpacing: '.04em', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap',
      }}
    >
      {label} {sortKey === key ? (sortAsc ? '↑' : '↓') : ''}
    </button>
  )

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <p className="page-subtitle">Overview of your email scheduling operations</p>
      </div>
      <div className="page-body">

        {/* ── Cron health banners ───────────────────────────────────────── */}
        {schedulerPaused && (
          <div className="error-box" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>⛔ <strong>Scheduler is PAUSED</strong> — no emails will send. Go to <a href="/settings" style={{ color: 'var(--danger)', textDecoration: 'underline' }}>Settings</a> and enable the scheduler.</span>
          </div>
        )}
        {!schedulerPaused && cronNeverRan && (
          <div className="warning-box" style={{ marginBottom: 16 }}>
            ⚠ <strong>Cron has never run.</strong> Check your cron-job.org setup.
          </div>
        )}
        {!schedulerPaused && !cronNeverRan && cronSilent && (
          <div className="warning-box" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>⚠ <strong>Cron hasn&apos;t fired in 5+ minutes.</strong> Last run: {new Date(stats!.lastCronAt!).toLocaleString('en-IN')}</span>
            <a href="/settings" style={{ color: 'var(--warning)', textDecoration: 'underline', fontSize: 12, marginLeft: 12 }}>Settings →</a>
          </div>
        )}
        {!schedulerPaused && !cronNeverRan && !cronSilent && (
          <div style={{ marginBottom: 16, padding: '8px 14px', borderRadius: 8, background: 'var(--success-light)', border: '1px solid rgba(34,197,94,0.2)', fontSize: 12, color: 'var(--success)' }}>
            ✅ <strong>Cron is running.</strong> Last fired: {new Date(stats!.lastCronAt!).toLocaleString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
        )}

        {/* ── KPI Cards ────────────────────────────────────────────────── */}
        <div className="kpi-grid">
          {kpis.map(k => (
            <div className="kpi-card" key={k.label}>
              <div className="kpi-label">{k.label}</div>
              <div className={`kpi-value ${k.cls}`}>{k.value}</div>
            </div>
          ))}
        </div>

        {/* ════════════════════════════════════════════════════════════════
            CAMPAIGN REPORT
        ════════════════════════════════════════════════════════════════ */}
        <div style={{ marginBottom: 28 }}>
          {/* Section header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <span style={{ fontWeight: 800, fontSize: 16 }}>📊 Campaign Report</span>
              <span style={{ marginLeft: 10, fontSize: 12, color: 'var(--text-muted)' }}>
                {visibleCampaigns.length} of {filteredCampaigns.length} recent campaign{filteredCampaigns.length !== 1 ? 's' : ''}
              </span>
            </div>
            <a href="/queue" style={{ fontSize: 12, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>View all in Queue →</a>
          </div>

          {/* Summary aggregate bar */}
          {filteredCampaigns.length > 0 && (
            <div style={{ display: 'flex', gap: 16, marginBottom: 16, padding: '14px 18px', borderRadius: 12, background: 'var(--surface)', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
              <div style={{ textAlign: 'center', minWidth: 70 }}>
                <div style={{ fontSize: 24, fontWeight: 800 }}>{totals.total}</div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em' }}>Total Emails</div>
              </div>
              <div style={{ textAlign: 'center', minWidth: 70 }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: '#10b981' }}>{totals.sent}</div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em' }}>Sent</div>
              </div>
              <div style={{ textAlign: 'center', minWidth: 70 }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: totals.failed > 0 ? '#ef4444' : 'var(--text-muted)' }}>{totals.failed}</div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em' }}>Failed</div>
              </div>
              <div style={{ textAlign: 'center', minWidth: 70 }}>
                <div style={{ fontSize: 24, fontWeight: 800, color: '#6366f1' }}>{totals.opens}</div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em' }}>Opens</div>
              </div>
              <div style={{ flex: 1, minWidth: 160, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 90 }}>Delivery rate</span>
                  <MiniBar value={overallDelivery} color="#10b981" />
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#10b981', width: 36, textAlign: 'right' }}>{overallDelivery}%</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 90 }}>Open rate</span>
                  <MiniBar value={overallOpen} color="#6366f1" />
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#6366f1', width: 36, textAlign: 'right' }}>{overallOpen}%</span>
                </div>
              </div>
            </div>
          )}

          {/* Filters row */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            {/* Client filter */}
            <select
              className="form-select"
              style={{ fontSize: 12, minWidth: 150 }}
              value={clientFilter}
              onChange={e => setClientFilter(e.target.value)}
            >
              <option value="">All clients</option>
              {uniqueClients.map(c => <option key={c} value={c}>{c}</option>)}
            </select>

            {/* Status filter pills */}
            <div style={{ display: 'flex', gap: 4 }}>
              {(['', 'active', 'completed', 'partial', 'failed'] as const).map(s => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s === statusFilter ? '' : s)}
                  style={{
                    padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                    border: `1px solid ${!s ? 'var(--border)' : STATUS_COLORS[s] + '60'}`,
                    background: statusFilter === s ? (s ? STATUS_COLORS[s] : 'var(--accent)') : 'transparent',
                    color: statusFilter === s ? '#fff' : (s ? STATUS_COLORS[s] : 'var(--text-muted)'),
                  }}
                >
                  {s ? STATUS_LABELS[s] : 'All'}
                </button>
              ))}
            </div>

            {/* Archived toggle */}
            <button
              onClick={() => setShowArchived(p => !p)}
              style={{
                padding: '3px 12px', borderRadius: 20, fontSize: 11, fontWeight: 600, cursor: 'pointer',
                border: `1px solid ${showArchived ? 'rgba(107,114,128,0.5)' : 'var(--border)'}`,
                background: showArchived ? 'rgba(107,114,128,0.1)' : 'transparent',
                color: showArchived ? '#374151' : 'var(--text-muted)',
              }}
            >
              {showArchived ? '🗄 Archived' : '📋 Active'}
            </button>

            {(clientFilter || statusFilter) && (
              <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => { setClientFilter(''); setStatusFilter('') }}>
                ✕ Clear
              </button>
            )}
          </div>

          {/* Campaign table */}
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: 'var(--surface)', borderBottom: '2px solid var(--border)' }}>
                    <th style={{ padding: '9px 14px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', letterSpacing: '.05em', textTransform: 'uppercase' }}>Campaign</th>
                    <th style={{ padding: '9px 10px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)' }}>Client · Group</th>
                    <th style={{ padding: '9px 10px', textAlign: 'center', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)' }}>Status</th>
                    <th style={{ padding: '9px 10px', textAlign: 'center' }}>{sortBtn('total', 'Total')}</th>
                    <th style={{ padding: '9px 10px', textAlign: 'center' }}>{sortBtn('sent', 'Sent')}</th>
                    <th style={{ padding: '9px 10px', textAlign: 'center' }}>{sortBtn('failed', 'Failed')}</th>
                    <th style={{ padding: '9px 10px', minWidth: 140 }}>{sortBtn('deliveryRate', 'Delivery %')}</th>
                    <th style={{ padding: '9px 10px', minWidth: 120 }}>{sortBtn('openRate', 'Open %')}</th>
                    <th style={{ padding: '9px 14px', textAlign: 'left', fontWeight: 700, fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>Date Range</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCampaigns.length === 0 ? (
                    <tr>
                      <td colSpan={9} style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                        {showArchived ? '🗄 No archived campaigns' : '📭 No campaigns yet — go to Schedule to create one'}
                      </td>
                    </tr>
                  ) : visibleCampaigns.map((c, i) => {
                    const isExp = expandedCamp === c.id
                    const rowBg = i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.015)'
                    return (
                      <>
                        <tr
                          key={c.id}
                          style={{ background: rowBg, cursor: 'pointer', borderBottom: '1px solid var(--border)' }}
                          onClick={() => setExpandedCamp(isExp ? null : c.id)}
                        >
                          {/* Campaign name */}
                          <td style={{ padding: '10px 14px', maxWidth: 220 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 11, color: 'var(--text-muted)', transition: 'transform .15s', display: 'inline-block', transform: isExp ? 'rotate(90deg)' : 'none' }}>▶</span>
                              <div>
                                <div style={{ fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>
                                  {c.name}
                                </div>
                                <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 1 }}>
                                  {new Date(c.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Client · Group */}
                          <td style={{ padding: '10px 10px' }}>
                            <div style={{ fontWeight: 600, fontSize: 12 }}>{c.clientName}</div>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{c.groupName}</div>
                          </td>

                          {/* Status */}
                          <td style={{ padding: '10px 10px', textAlign: 'center' }}>
                            <CampaignStatusPill status={c.campaignStatus} />
                            {c.counts.scheduled > 0 && (
                              <div style={{ fontSize: 10, color: '#6366f1', marginTop: 2 }}>⏳ {c.counts.scheduled} pending</div>
                            )}
                          </td>

                          {/* Total */}
                          <td style={{ padding: '10px 10px', textAlign: 'center', fontWeight: 700 }}>{c.counts.total}</td>

                          {/* Sent */}
                          <td style={{ padding: '10px 10px', textAlign: 'center', fontWeight: 700, color: '#10b981' }}>{c.counts.sent}</td>

                          {/* Failed */}
                          <td style={{ padding: '10px 10px', textAlign: 'center', fontWeight: c.counts.failed > 0 ? 700 : 400, color: c.counts.failed > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                            {c.counts.failed > 0 ? c.counts.failed : '—'}
                          </td>

                          {/* Delivery % */}
                          <td style={{ padding: '10px 10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <MiniBar value={c.deliveryRate} color={c.deliveryRate >= 80 ? '#10b981' : c.deliveryRate >= 50 ? '#f59e0b' : '#ef4444'} />
                              <span style={{ fontSize: 12, fontWeight: 700, minWidth: 32, textAlign: 'right', color: c.deliveryRate >= 80 ? '#10b981' : c.deliveryRate >= 50 ? '#f59e0b' : '#ef4444' }}>
                                {c.counts.total === 0 ? '—' : `${c.deliveryRate}%`}
                              </span>
                            </div>
                          </td>

                          {/* Open % */}
                          <td style={{ padding: '10px 10px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <MiniBar value={c.openRate} color="#6366f1" />
                              <span style={{ fontSize: 12, fontWeight: 700, minWidth: 32, textAlign: 'right', color: '#6366f1' }}>
                                {c.counts.sent === 0 ? '—' : `${c.openRate}%`}
                              </span>
                            </div>
                          </td>

                          {/* Date range */}
                          <td style={{ padding: '10px 14px', fontSize: 11, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {fmtDate(c.firstSlot)}
                            {c.lastSlot && c.lastSlot !== c.firstSlot && (
                              <><br /><span>→ {fmtDate(c.lastSlot)}</span></>
                            )}
                          </td>
                        </tr>

                        {/* ── Expanded detail row ───────────────────────── */}
                        {isExp && (
                          <tr key={`${c.id}-exp`} style={{ background: 'rgba(99,102,241,0.03)', borderBottom: '2px solid var(--border)' }}>
                            <td colSpan={9} style={{ padding: '14px 24px' }}>
                              <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>

                                {/* Status breakdown */}
                                <div style={{ minWidth: 200 }}>
                                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Status Breakdown</div>
                                  {(['Sent','Failed','Scheduled','Processing','Cancelled'] as const).map(s => {
                                    const key = s.toLowerCase() as keyof typeof c.counts
                                    const count = c.counts[key] ?? 0
                                    const color = { Sent: '#10b981', Failed: '#ef4444', Scheduled: '#6366f1', Processing: '#f59e0b', Cancelled: '#9ca3af' }[s]
                                    return count > 0 ? (
                                      <div key={s} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5 }}>
                                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flexShrink: 0, display: 'inline-block' }} />
                                        <span style={{ fontSize: 12, flex: 1, color: 'var(--text)' }}>{s}</span>
                                        <span style={{ fontSize: 13, fontWeight: 700, color }}>{count}</span>
                                        <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 36 }}>
                                          {c.counts.total > 0 ? `${Math.round((count / c.counts.total) * 100)}%` : ''}
                                        </span>
                                      </div>
                                    ) : null
                                  })}
                                </div>

                                {/* Metrics */}
                                <div style={{ minWidth: 180 }}>
                                  <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Metrics</div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 80 }}>Delivery</span>
                                      <MiniBar value={c.deliveryRate} color="#10b981" />
                                      <span style={{ fontSize: 12, fontWeight: 800, color: '#10b981', width: 34 }}>{c.deliveryRate}%</span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                      <span style={{ fontSize: 11, color: 'var(--text-muted)', width: 80 }}>Open rate</span>
                                      <MiniBar value={c.openRate} color="#6366f1" />
                                      <span style={{ fontSize: 12, fontWeight: 800, color: '#6366f1', width: 34 }}>{c.openRate}%</span>
                                    </div>
                                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                                      👁 {c.opens} unique opens out of {c.counts.sent} sent
                                    </div>
                                  </div>
                                </div>

                                {/* Top errors */}
                                {c.topErrors.length > 0 && (
                                  <div style={{ minWidth: 220 }}>
                                    <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.05em' }}>Top Failure Reasons</div>
                                    {c.topErrors.map((e, i) => (
                                      <div key={i} style={{ fontSize: 12, color: '#ef4444', marginBottom: 4, display: 'flex', gap: 6 }}>
                                        <span style={{ fontWeight: 700, flexShrink: 0 }}>×{e.count}</span>
                                        <span style={{ color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 240 }} title={e.reason}>{e.reason}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'flex-start' }}>
                                  <a href="/queue" className="btn btn-secondary" style={{ fontSize: 11 }}>View in Queue →</a>
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    )
                  }).slice(0, DASH_LIMIT)}
                  {/* Show more row */}
                  {filteredCampaigns.length > DASH_LIMIT && (
                    <tr>
                      <td colSpan={9} style={{ padding: '12px 18px', textAlign: 'center', borderTop: '1px solid var(--border)', background: 'var(--surface)' }}>
                        <a href="/queue" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>
                          + {filteredCampaigns.length - DASH_LIMIT} more campaign{filteredCampaigns.length - DASH_LIMIT !== 1 ? 's' : ''} — View all in Queue →
                        </a>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* ── Per-Client Performance ────────────────────────────────────── */}
        {clientStats.length > 0 && (
          <div style={{ marginBottom: 24 }}>
            <div className="section-header">
              <span className="section-title">Client Performance</span>
              <span className="text-muted text-sm">All-time sent vs failed</span>
            </div>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Total</th>
                    <th>Sent</th>
                    <th>Failed</th>
                    <th>Scheduled</th>
                    <th style={{ minWidth: 140 }}>Success Rate</th>
                    <th>Top Failure Reasons</th>
                  </tr>
                </thead>
                <tbody>
                  {clientStats.map(c => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 600 }}>{c.name}</td>
                      <td className="td-muted text-center">{c.total}</td>
                      <td style={{ color: 'var(--success)', fontWeight: 600 }}>{c.sent}</td>
                      <td style={{ color: c.failed > 0 ? 'var(--danger)' : 'var(--text-muted)', fontWeight: c.failed > 0 ? 600 : 400 }}>{c.failed}</td>
                      <td className="td-muted text-center">{c.scheduled}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{ flex: 1, height: 6, background: 'var(--bg-hover)', borderRadius: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${c.successRate}%`, height: '100%', borderRadius: 3, background: c.successRate >= 80 ? 'var(--success)' : c.successRate >= 50 ? 'var(--warning)' : 'var(--danger)', transition: 'width 0.4s ease' }} />
                          </div>
                          <span style={{ fontSize: 12, fontWeight: 700, minWidth: 34, textAlign: 'right', color: c.successRate >= 80 ? 'var(--success)' : c.successRate >= 50 ? 'var(--warning)' : 'var(--danger)' }}>
                            {c.total === 0 ? '—' : `${c.successRate}%`}
                          </span>
                        </div>
                      </td>
                      <td>
                        {c.topErrors.length === 0 ? (
                          <span className="text-muted" style={{ fontSize: 12 }}>—</span>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            {c.topErrors.map((e, i) => (
                              <div key={i} style={{ fontSize: 11, color: 'var(--danger)', display: 'flex', gap: 4 }}>
                                <span style={{ fontWeight: 700 }}>×{e.count}</span>
                                <span style={{ color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }} title={e.reason}>{e.reason}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── Bottom two-col ────────────────────────────────────────────── */}
        <div className="two-col" style={{ gap: 20 }}>
          {/* Today's Schedule */}
          <div>
            <div className="section-header">
              <span className="section-title">Today&apos;s Schedule</span>
              <span className="text-muted text-sm">{schedule.length} item{schedule.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="table-wrapper">
              <table>
                <thead>
                  <tr>
                    <th>Time</th><th>Sender</th><th>Recipient</th><th>Subject</th><th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.length === 0 ? (
                    <tr><td colSpan={5} className="text-center text-muted" style={{ padding: 24 }}>No emails scheduled for today</td></tr>
                  ) : schedule.slice(0, 20).map(e => (
                    <tr key={e.id}>
                      <td className="td-muted font-mono">{formatTime(e.scheduledAt)}</td>
                      <td className="truncate" style={{ maxWidth: 140 }}>{e.inbox.email}</td>
                      <td className="truncate td-muted" style={{ maxWidth: 140 }}>{e.recipient.email}</td>
                      <td className="truncate" style={{ maxWidth: 120 }}>{e.messageSet.subject}</td>
                      <td><StatusBadge status={e.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right column */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Inbox Status */}
            <div>
              <div className="section-header">
                <span className="section-title">Inbox Status</span>
              </div>
              <div className="table-wrapper">
                <table>
                  <thead><tr><th>Inbox</th><th>Status</th></tr></thead>
                  <tbody>
                    {inboxes.length === 0 ? (
                      <tr><td colSpan={2} className="text-center text-muted" style={{ padding: 20 }}>No inboxes</td></tr>
                    ) : inboxes.slice(0, 10).map(ix => (
                      <tr key={ix.id}>
                        <td className="font-mono truncate" style={{ maxWidth: 180 }}>{ix.email}</td>
                        <td><StatusBadge status={ix.connectionStatus} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {inboxes.some(ix => ix.connectionStatus === 'disconnected') && (
                <div className="warning-box" style={{ marginTop: 10, fontSize: 12 }}>
                  ⚠ Some inboxes are disconnected. <a href="/inboxes" style={{ color: 'var(--warning)', textDecoration: 'underline' }}>Reconnect →</a>
                </div>
              )}
            </div>

            {/* Recent Activity */}
            <div>
              <div className="section-header">
                <span className="section-title">Recent Activity</span>
                <a href="/activity-log" style={{ fontSize: 12, color: 'var(--accent-hover)', textDecoration: 'none' }}>View all →</a>
              </div>
              <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                {logs.length === 0 ? (
                  <div className="empty-state" style={{ padding: 20 }}>No activity yet</div>
                ) : logs.slice(0, 8).map(log => (
                  <div key={log.id} style={{ padding: '9px 14px', borderBottom: '1px solid var(--border-light)', display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    <span style={{ color: log.level === 'error' ? 'var(--danger)' : log.level === 'warning' ? 'var(--warning)' : 'var(--text-muted)', fontSize: 11, flexShrink: 0, marginTop: 1 }}>
                      {new Date(log.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    <span style={{ fontSize: 12, color: log.level === 'error' ? 'var(--danger)' : 'var(--text-secondary)', lineHeight: 1.4 }}>{log.message}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

      </div>
    </>
  )
}
