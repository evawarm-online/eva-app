'use client'
import { useState, useEffect, useCallback } from 'react'

interface Stats {
  totalClients: number
  connectedInboxes: number
  activeRecipients: number
  scheduled: number
  sentToday: number
  failed: number
  clientStats?: ClientStat[]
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

interface ScheduledEmail {
  id: string
  scheduledAt: string
  status: string
  inbox: { email: string }
  recipient: { email: string; name?: string }
  messageSet: { subject: string }
  group?: { name: string }
}

interface Inbox {
  id: string
  email: string
  connectionStatus: string
  lastChecked?: string
}

interface ActivityLog {
  id: string
  message: string
  level: string
  category: string
  createdAt: string
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    Scheduled: 'badge-info',
    Processing: 'badge-warning',
    Sent: 'badge-success',
    Failed: 'badge-danger',
    Cancelled: 'badge-muted',
    connected: 'badge-success',
    demo_connected: 'badge-accent',
    disconnected: 'badge-danger',
    active: 'badge-success',
  }
  return <span className={`badge ${map[status] || 'badge-muted'}`}>{status}</span>
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [schedule, setSchedule] = useState<ScheduledEmail[]>([])
  const [inboxes, setInboxes] = useState<Inbox[]>([])
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [loading, setLoading] = useState(true)

  const fetchAll = useCallback(async () => {
    try {
      const [s, sc, ix, lgRes] = await Promise.all([
        fetch('/api/dashboard/stats').then(r => r.json()),
        fetch('/api/dashboard/schedule-today').then(r => r.json()),
        fetch('/api/inboxes').then(r => r.json()),
        fetch('/api/activity-log?limit=10').then(r => r.json()),
      ])
      setStats(s)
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
    const interval = setInterval(fetchAll, 10000) // auto-refresh every 10s
    return () => clearInterval(interval)
  }, [fetchAll])

  const kpis = [
    { label: 'Clients', value: stats?.totalClients ?? '—', cls: '' },
    { label: 'Connected Inboxes', value: stats?.connectedInboxes ?? '—', cls: 'accent' },
    { label: 'Active Recipients', value: stats?.activeRecipients ?? '—', cls: '' },
    { label: 'Scheduled', value: stats?.scheduled ?? '—', cls: 'warning' },
    { label: 'Sent Today', value: stats?.sentToday ?? '—', cls: 'success' },
    { label: 'Failed', value: stats?.failed ?? '—', cls: stats?.failed ? 'danger' : '' },
  ]

  if (loading) return (
    <div className="page-header"><div className="page-title loading">Loading dashboard...</div></div>
  )

  const clientStats = stats?.clientStats || []

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Dashboard</h1>
        <p className="page-subtitle">Overview of your email scheduling operations</p>
      </div>
      <div className="page-body">
        {/* KPI Cards */}
        <div className="kpi-grid">
          {kpis.map(k => (
            <div className="kpi-card" key={k.label}>
              <div className="kpi-label">{k.label}</div>
              <div className={`kpi-value ${k.cls}`}>{k.value}</div>
            </div>
          ))}
        </div>

        {/* Per-Client Success/Failure Stats */}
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
                          <div style={{
                            flex: 1, height: 6, background: 'var(--bg-hover)', borderRadius: 3, overflow: 'hidden',
                          }}>
                            <div style={{
                              width: `${c.successRate}%`, height: '100%', borderRadius: 3,
                              background: c.successRate >= 80 ? 'var(--success)' : c.successRate >= 50 ? 'var(--warning)' : 'var(--danger)',
                              transition: 'width 0.4s ease',
                            }} />
                          </div>
                          <span style={{
                            fontSize: 12, fontWeight: 700, minWidth: 34, textAlign: 'right',
                            color: c.successRate >= 80 ? 'var(--success)' : c.successRate >= 50 ? 'var(--warning)' : 'var(--danger)',
                          }}>{c.total === 0 ? '—' : `${c.successRate}%`}</span>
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
                    <th>Time</th>
                    <th>Sender</th>
                    <th>Recipient</th>
                    <th>Subject</th>
                    <th>Status</th>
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
                  <thead>
                    <tr>
                      <th>Inbox</th>
                      <th>Status</th>
                    </tr>
                  </thead>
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
                  ⚠ Some inboxes are disconnected — Gmail OAuth tokens may have expired. <a href="/inboxes" style={{ color: 'var(--warning)', textDecoration: 'underline' }}>Reconnect in Inboxes →</a>
                </div>
              )}
            </div>

            {/* Activity Log preview */}
            <div>
              <div className="section-header">
                <span className="section-title">Recent Activity</span>
                <a href="/activity-log" style={{ fontSize: 12, color: 'var(--accent-hover)', textDecoration: 'none' }}>View all →</a>
              </div>
              <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                {logs.length === 0 ? (
                  <div className="empty-state" style={{ padding: 20 }}>No activity yet</div>
                ) : logs.slice(0, 8).map(log => (
                  <div key={log.id} style={{
                    padding: '9px 14px',
                    borderBottom: '1px solid var(--border-light)',
                    display: 'flex',
                    gap: 10,
                    alignItems: 'flex-start',
                  }}>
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
