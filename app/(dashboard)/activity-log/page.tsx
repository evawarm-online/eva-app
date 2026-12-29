'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { getJson, usePolling } from '@/lib/usePolling'

interface ActivityLog {
  id: string
  message: string
  level: string
  category: string
  createdAt: string
}

function LogRow({ log }: { log: ActivityLog }) {
  const levelColor = log.level === 'error'
    ? 'var(--danger)'
    : log.level === 'warning'
    ? 'var(--warning)'
    : 'var(--text-muted)'

  const levelIcon = log.level === 'error' ? '✕' : log.level === 'warning' ? '⚠' : '●'

  return (
    <div style={{
      display: 'flex',
      gap: 12,
      padding: '10px 16px',
      borderBottom: '1px solid var(--border-light)',
      alignItems: 'flex-start',
      transition: 'background 0.1s',
    }}
      onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
      onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
    >
      <span style={{ color: levelColor, fontSize: 12, flexShrink: 0, marginTop: 2, width: 12, textAlign: 'center' }}>{levelIcon}</span>
      <span style={{ color: 'var(--text-muted)', fontSize: 11.5, flexShrink: 0, whiteSpace: 'nowrap', marginTop: 1 }}>
        {new Date(log.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
      </span>
      <span style={{ fontSize: 13, color: log.level === 'error' ? 'var(--danger)' : log.level === 'warning' ? 'var(--warning)' : 'var(--text-primary)', flex: 1, lineHeight: 1.5, wordBreak: 'break-word' }}>
        {log.message}
      </span>
      <span style={{
        fontSize: 10, fontWeight: 600, padding: '2px 7px', borderRadius: 4, flexShrink: 0,
        background: log.level === 'error' ? 'var(--danger-light)' : log.level === 'warning' ? 'var(--warning-light)' : 'var(--bg-hover)',
        color: log.level === 'error' ? 'var(--danger)' : log.level === 'warning' ? 'var(--warning)' : 'var(--text-muted)',
        textTransform: 'uppercase' as const,
        letterSpacing: '0.04em',
      }}>{log.level}</span>
    </div>
  )
}

export default function ActivityLogPage() {
  const [activeTab, setActiveTab] = useState<'user_action' | 'system_error'>('user_action')
  const [logs, setLogs] = useState<ActivityLog[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const limit = 50

  const latestFetch = useRef(0)
  const fetchLogs = useCallback(async () => {
    const current = ++latestFetch.current
    try {
      const params = new URLSearchParams({
        category: activeTab,
        page: String(page),
        limit: String(limit),
      })
      const data = await getJson<{ logs: ActivityLog[]; total: number }>(`/api/activity-log?${params}`)
      if (current !== latestFetch.current) return
      setLogs(data.logs)
      setTotal(data.total)
    } finally {
      if (current === latestFetch.current) setLoading(false)
    }
  }, [activeTab, page])

  useEffect(() => {
    setPage(1)
    setLoading(true)
  }, [activeTab])

  usePolling(fetchLogs, 30000)

  const totalPages = Math.ceil(total / limit)

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Activity Log</h1>
        <p className="page-subtitle">Track user actions and monitor system errors</p>
      </div>
      <div className="page-body">
        {/* Tabs */}
        <div className="steps" style={{ marginBottom: 20 }}>
          <button
            className={`step ${activeTab === 'user_action' ? 'active' : ''}`}
            onClick={() => setActiveTab('user_action')}
          >
            <span className="step-number" style={{ background: activeTab === 'user_action' ? 'var(--accent)' : 'var(--bg-hover)', color: activeTab === 'user_action' ? 'white' : undefined }}>
              👤
            </span>
            User Activity
          </button>
          <button
            className={`step ${activeTab === 'system_error' ? 'active' : ''}`}
            onClick={() => setActiveTab('system_error')}
            style={activeTab === 'system_error' ? { color: 'var(--danger)', borderBottomColor: 'var(--danger)' } : {}}
          >
            <span className="step-number" style={{ background: activeTab === 'system_error' ? 'var(--danger)' : 'var(--bg-hover)', color: activeTab === 'system_error' ? 'white' : undefined }}>
              ⚠
            </span>
            System Errors
          </button>
        </div>

        {/* Tab description */}
        <div className="info-box" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>
            {activeTab === 'user_action'
              ? '👤 Showing user-triggered actions: inbox additions, schedule creations, connects/disconnects, etc.'
              : '⚠ Showing system & cron errors: failed email sends, OAuth token issues, processing errors, etc.'}
          </span>
          <span style={{ fontWeight: 700, fontSize: 13 }}>{total} record{total !== 1 ? 's' : ''}</span>
        </div>

        {/* Log list */}
        <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: 'var(--bg-card)' }}>
          {/* Header */}
          <div style={{
            display: 'flex', gap: 12, padding: '10px 16px',
            background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border)',
            fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em',
          }}>
            <span style={{ width: 12 }}>L</span>
            <span style={{ minWidth: 130 }}>Time</span>
            <span style={{ flex: 1 }}>Message</span>
            <span>Level</span>
          </div>

          {loading ? (
            <div className="empty-state"><div className="spinner" /></div>
          ) : logs.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontSize: 32, marginBottom: 8 }}>{activeTab === 'user_action' ? '👤' : '✅'}</div>
              <p>{activeTab === 'user_action' ? 'No user actions recorded yet.' : 'No system errors recorded. Everything is running smoothly!'}</p>
            </div>
          ) : (
            <div>
              {logs.map(log => <LogRow key={log.id} log={log} />)}
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex gap-2" style={{ marginTop: 16, alignItems: 'center', justifyContent: 'center' }}>
            <button
              className="btn btn-secondary btn-sm"
              disabled={page === 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
            >← Prev</button>
            <span className="text-muted text-sm">Page {page} of {totalPages}</span>
            <button
              className="btn btn-secondary btn-sm"
              disabled={page === totalPages}
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            >Next →</button>
          </div>
        )}

        {/* Auto-refresh note */}
        <div className="text-muted text-sm" style={{ textAlign: 'center', marginTop: 12 }}>
          Auto-refreshes every 30s
          <button className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={fetchLogs}>🔄 Refresh now</button>
        </div>
      </div>
    </>
  )
}
