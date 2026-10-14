'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Settings {
  id: string
  timezone: string
  emailProvider: string
  schedulerActive: boolean
}

interface DiagInbox {
  email: string
  connectionStatus: string
  provider: string
  isDemo: boolean
  hasOauthToken: boolean
  hasRefreshToken: boolean
  tokenExpiryDate: string | null
  tokenExpired: boolean
}

interface DiagQueue {
  scheduledTotal: number
  overdueNow: number
  processing: number
  stuckProcessing: number
  failed: number
  sent: number
  nextDue: { scheduledAt: string; isOverdue: boolean } | null
}

interface DiagEnv {
  CRON_SECRET_SET: boolean
  CRON_SECRET_LENGTH: number
  GOOGLE_CLIENT_ID_SET: boolean
  GOOGLE_CLIENT_SECRET_SET: boolean
  GOOGLE_REDIRECT_URI: string
  NEXTAUTH_URL: string
  NODE_ENV: string
  DATABASE_URL_SET: boolean
}

interface DiagResult {
  verdict: 'ALL_OK' | 'PROBLEMS_FOUND'
  issues: string[]
  env: DiagEnv
  db: string
  appSettings: { schedulerActive: boolean; emailProvider: string; timezone: string } | null
  queue: DiagQueue | string
  inboxes: DiagInbox[] | string
  recentActivity: { message: string; level: string; createdAt: string }[]
  serverTime: { utc: string; localTimezone: string }
}

const TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST +5:30)' },
  { value: 'America/New_York', label: 'America/New_York (EST -5:00)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST -8:00)' },
  { value: 'Europe/London', label: 'Europe/London (GMT)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET +1:00)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (+8:00)' },
  { value: 'UTC', label: 'UTC' },
]

function Check({ ok, label, detail }: { ok: boolean; label: string; detail?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '8px 0', borderBottom: '1px solid var(--border-light)' }}>
      <span style={{ fontSize: 15, flexShrink: 0, marginTop: 1 }}>{ok ? '✅' : '❌'}</span>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, color: ok ? 'var(--text-primary)' : 'var(--danger)' }}>{label}</div>
        {detail && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{detail}</div>}
      </div>
    </div>
  )
}

export default function SettingsPage() {
  const { toast } = useToast()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [form, setForm] = useState({ timezone: 'Asia/Kolkata', emailProvider: 'demo', schedulerActive: true })
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  // Diagnostics
  const [diag, setDiag] = useState<DiagResult | null>(null)
  const [diagLoading, setDiagLoading] = useState(false)
  const [cronTestResult, setCronTestResult] = useState<Record<string, unknown> | null>(null)
  const [cronTesting, setCronTesting] = useState(false)

  const fetchSettings = useCallback(async () => {
    const res = await fetch('/api/settings')
    const data = await res.json()
    setSettings(data)
    setForm({ timezone: data.timezone, emailProvider: data.emailProvider, schedulerActive: data.schedulerActive })
    setLoading(false)
  }, [])

  useEffect(() => { fetchSettings() }, [fetchSettings])

  const runDiag = useCallback(async () => {
    setDiagLoading(true)
    try {
      const res = await fetch('/api/debug/cron-status')
      const data = await res.json()
      setDiag(data)
    } catch (e) {
      toast('Diagnostic failed: ' + String(e), 'error')
    } finally {
      setDiagLoading(false)
    }
  }, [toast])

  // Auto-run diagnostics on page load
  useEffect(() => { runDiag() }, [runDiag])

  const testCronNow = async () => {
    setCronTesting(true)
    setCronTestResult(null)
    try {
      const res = await fetch('/api/cron/run', {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${prompt('Enter your CRON_SECRET:') || ''}` },
      })
      const data = await res.json()
      setCronTestResult(data)
      if (res.ok) toast(`Cron ran: ${data.sent ?? 0} sent, ${data.failed ?? 0} failed`, data.failed > 0 ? 'error' : 'success')
      else toast('Cron call failed: ' + (data.error || res.status), 'error')
    } catch (e) {
      toast('Cron test error: ' + String(e), 'error')
    } finally {
      setCronTesting(false)
    }
  }

  const save = async () => {
    setSaving(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) { const e = await res.json(); toast(e.error, 'error'); return }
      toast('Settings saved', 'success')
      fetchSettings()
      setTimeout(runDiag, 500)
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  if (loading) return <div className="page-header"><div className="page-title loading">Loading...</div></div>

  const queue = diag?.queue && typeof diag.queue === 'object' ? diag.queue as DiagQueue : null
  const inboxes = Array.isArray(diag?.inboxes) ? diag!.inboxes as DiagInbox[] : []

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Application configuration and diagnostics</p>
      </div>
      <div className="page-body" style={{ maxWidth: 760 }}>

        {/* ── DIAGNOSTICS PANEL ── */}
        <div className="card" style={{
          marginBottom: 24,
          borderColor: diag?.verdict === 'PROBLEMS_FOUND' ? 'rgba(239,68,68,0.4)' : diag?.verdict === 'ALL_OK' ? 'rgba(34,197,94,0.3)' : 'var(--border)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div className="section-title">🔍 Sending Pipeline Diagnostics</div>
              <div className="text-muted text-sm" style={{ marginTop: 4 }}>
                Live check of every layer — env vars, scheduler, queue, inbox tokens
              </div>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={runDiag} disabled={diagLoading}>
              {diagLoading ? <span className="spinner" /> : '🔄 Re-run'}
            </button>
          </div>

          {diagLoading && !diag && <div className="empty-state"><div className="spinner" /></div>}

          {diag && (
            <>
              {/* Verdict banner */}
              <div style={{
                padding: '12px 16px', borderRadius: 8, marginBottom: 16,
                background: diag.verdict === 'ALL_OK' ? 'var(--success-light)' : 'var(--danger-light)',
                border: `1px solid ${diag.verdict === 'ALL_OK' ? 'rgba(34,197,94,0.25)' : 'rgba(239,68,68,0.25)'}`,
              }}>
                <div style={{ fontWeight: 700, color: diag.verdict === 'ALL_OK' ? 'var(--success)' : 'var(--danger)', fontSize: 14 }}>
                  {diag.verdict === 'ALL_OK' ? '✅ Everything looks good' : `❌ ${diag.issues.length} issue(s) found`}
                </div>
                {diag.issues.map((issue, i) => (
                  <div key={i} style={{ fontSize: 12.5, color: 'var(--danger)', marginTop: 6, paddingLeft: 4 }}>
                    • {issue}
                  </div>
                ))}
              </div>

              {/* Checks grid */}
              <div className="two-col" style={{ gap: 20 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Environment</div>
                  <Check ok={diag.env.CRON_SECRET_SET} label="CRON_SECRET set" detail={diag.env.CRON_SECRET_SET ? `Length: ${diag.env.CRON_SECRET_LENGTH} chars` : 'All cron calls return 401 — emails never process'} />
                  <Check ok={diag.env.GOOGLE_CLIENT_ID_SET} label="GOOGLE_CLIENT_ID set" detail={!diag.env.GOOGLE_CLIENT_ID_SET ? 'Gmail sends will fail' : undefined} />
                  <Check ok={diag.env.GOOGLE_CLIENT_SECRET_SET} label="GOOGLE_CLIENT_SECRET set" detail={!diag.env.GOOGLE_CLIENT_SECRET_SET ? 'Gmail sends will fail' : undefined} />
                  <Check ok={diag.env.DATABASE_URL_SET} label="DATABASE_URL set" />
                  <Check ok={diag.env.NEXTAUTH_URL !== '(not set)'} label="NEXTAUTH_URL set" detail={diag.env.NEXTAUTH_URL} />
                  <Check ok={diag.env.GOOGLE_REDIRECT_URI !== '(not set)'} label="GOOGLE_REDIRECT_URI set" detail={diag.env.GOOGLE_REDIRECT_URI} />

                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '16px 0 8px' }}>Scheduler</div>
                  <Check ok={diag.db === 'connected'} label="Database connected" detail={diag.db !== 'connected' ? diag.db : undefined} />
                  <Check ok={!!diag.appSettings?.schedulerActive} label="Scheduler active" detail={!diag.appSettings?.schedulerActive ? 'Go to Configuration below and enable' : `Provider: ${diag.appSettings?.emailProvider}`} />
                  {queue && (
                    <>
                      <Check ok={queue.overdueNow === 0} label={`Overdue emails: ${queue.overdueNow}`} detail={queue.overdueNow > 0 ? 'Emails past their scheduled time but not processed — cron is not running!' : `${queue.scheduledTotal} scheduled total`} />
                      <Check ok={queue.stuckProcessing === 0} label={`Stuck in Processing: ${queue.stuckProcessing}`} detail={queue.stuckProcessing > 0 ? 'Emails stuck > 5 min — crash recovery will fix on next cron tick' : undefined} />
                    </>
                  )}
                </div>

                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Inbox OAuth Tokens</div>
                  {inboxes.length === 0 && <div className="text-muted text-sm">No inboxes configured</div>}
                  {inboxes.map(ix => (
                    <div key={ix.email} style={{ marginBottom: 10, padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border-light)' }}>
                      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4, color: 'var(--text-primary)' }}>{ix.email}</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <span className={`badge badge-sm ${ix.connectionStatus === 'connected' ? 'badge-success' : ix.connectionStatus === 'demo_connected' ? 'badge-accent' : 'badge-danger'}`} style={{ fontSize: 10 }}>
                          {ix.connectionStatus}
                        </span>
                        {ix.hasOauthToken ? (
                          <span className="badge badge-sm badge-success" style={{ fontSize: 10 }}>✓ token</span>
                        ) : (
                          <span className="badge badge-sm badge-danger" style={{ fontSize: 10 }}>✗ no token</span>
                        )}
                        {ix.hasOauthToken && (
                          ix.hasRefreshToken ? (
                            <span className="badge badge-sm badge-success" style={{ fontSize: 10 }}>✓ refresh_token</span>
                          ) : (
                            <span className="badge badge-sm badge-danger" style={{ fontSize: 10 }}>✗ no refresh_token — RECONNECT</span>
                          )
                        )}
                        {ix.tokenExpired && (
                          <span className="badge badge-sm badge-warning" style={{ fontSize: 10 }}>⏰ access expired</span>
                        )}
                      </div>
                      {ix.tokenExpiryDate && (
                        <div style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 4 }}>
                          Expires: {new Date(ix.tokenExpiryDate).toLocaleString('en-IN')}
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Queue summary */}
                  {queue && (
                    <>
                      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: '16px 0 8px' }}>Queue</div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        {[
                          { label: 'Scheduled', val: queue.scheduledTotal, color: 'var(--info)' },
                          { label: 'Overdue now', val: queue.overdueNow, color: queue.overdueNow > 0 ? 'var(--danger)' : 'var(--success)' },
                          { label: 'Processing', val: queue.processing, color: 'var(--warning)' },
                          { label: 'Stuck > 5m', val: queue.stuckProcessing, color: queue.stuckProcessing > 0 ? 'var(--danger)' : 'var(--text-muted)' },
                          { label: 'Failed', val: queue.failed, color: queue.failed > 0 ? 'var(--danger)' : 'var(--text-muted)' },
                          { label: 'Sent total', val: queue.sent, color: 'var(--success)' },
                        ].map(item => (
                          <div key={item.label} style={{ background: 'var(--bg-secondary)', borderRadius: 6, padding: '8px 10px' }}>
                            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{item.label}</div>
                            <div style={{ fontSize: 20, fontWeight: 700, color: item.color }}>{item.val}</div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Server time */}
              <div className="info-box" style={{ marginTop: 16, fontSize: 12 }}>
                🕐 Server time (UTC): <strong>{diag.serverTime.utc}</strong> — your scheduled times are stored in UTC. Make sure your schedule plan timezone matches your intent.
              </div>

              {/* Manual cron trigger */}
              <div style={{ marginTop: 16, padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 8, border: '1px solid var(--border)' }}>
                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>🧪 Manually trigger cron (for testing)</div>
                <div className="text-muted text-sm" style={{ marginBottom: 10 }}>
                  This will immediately process all overdue emails — useful to test if the cron runs correctly.
                </div>
                <button className="btn btn-secondary btn-sm" onClick={testCronNow} disabled={cronTesting}>
                  {cronTesting ? <><span className="spinner" /> Running...</> : '▶ Run cron now'}
                </button>
                {cronTestResult && (
                  <div className="font-mono" style={{ marginTop: 10, fontSize: 11, background: 'var(--bg-card)', padding: 10, borderRadius: 6, border: '1px solid var(--border)', whiteSpace: 'pre-wrap' }}>
                    {JSON.stringify(cronTestResult, null, 2)}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Current Status */}
        <div className="card mb-4" style={{ marginBottom: 20 }}>
          <div className="section-title mb-3" style={{ marginBottom: 12 }}>System Status</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <div>
              <div className="text-muted text-xs">Scheduler</div>
              <span className={`badge mt-2 ${settings?.schedulerActive ? 'badge-success' : 'badge-danger'}`}>
                {settings?.schedulerActive ? 'Running' : 'Paused'}
              </span>
            </div>
            <div>
              <div className="text-muted text-xs">Provider</div>
              <span className={`badge mt-2 ${settings?.emailProvider === 'demo' ? 'badge-warning' : 'badge-accent'}`}>
                {settings?.emailProvider === 'demo' ? '⚡ Demo Mode' : '✉ Gmail Mode'}
              </span>
            </div>
            <div>
              <div className="text-muted text-xs">Timezone</div>
              <div className="text-sm" style={{ marginTop: 6 }}>{settings?.timezone}</div>
            </div>
          </div>
        </div>

        {/* Settings Form */}
        <div className="card mb-4" style={{ marginBottom: 20 }}>
          <div className="section-title mb-3" style={{ marginBottom: 16 }}>Configuration</div>

          <div className="form-group">
            <label className="form-label">Default Timezone</label>
            <select className="form-select" value={form.timezone} onChange={e => setForm({ ...form, timezone: e.target.value })}>
              {TIMEZONES.map(tz => <option key={tz.value} value={tz.value}>{tz.label}</option>)}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Email Provider</label>
            <select className="form-select" value={form.emailProvider} onChange={e => setForm({ ...form, emailProvider: e.target.value })}>
              <option value="demo">Demo Mode (no real emails sent)</option>
              <option value="gmail">Gmail OAuth (requires credentials)</option>
            </select>
            {form.emailProvider === 'demo' && (
              <div className="info-box mt-2" style={{ marginTop: 8 }}>
                Demo Mode processes emails through the Demo Provider. No real emails are sent.
                Full scheduling, queue, and status management works normally.
              </div>
            )}
            {form.emailProvider === 'gmail' && (
              <div className="warning-box mt-2" style={{ marginTop: 8 }}>
                Gmail Mode requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to be set in your .env file.
                Each inbox must be connected via OAuth before scheduling.
              </div>
            )}
          </div>

          <div className="form-group">
            <label className="form-label">Scheduler Status</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.schedulerActive}
                  onChange={e => setForm({ ...form, schedulerActive: e.target.checked })}
                  style={{ width: 16, height: 16, accentColor: 'var(--accent)' }}
                />
                <span>Scheduler Active</span>
              </label>
              <span className="text-muted text-sm">(Uncheck to pause the background worker)</span>
            </div>
          </div>

          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>

        {/* Cron setup guide */}
        <div className="card">
          <div className="section-title mb-3" style={{ marginBottom: 12 }}>⏰ Cron Job Setup (cron-job.org)</div>
          <p className="text-muted text-sm" style={{ marginBottom: 12, lineHeight: 1.7 }}>
            Your app relies on an external cron service to trigger email sending every minute. If emails are not sending, check this setup:
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {[
              { label: 'Cron URL', value: `${diag?.env.NEXTAUTH_URL !== '(not set)' ? diag?.env.NEXTAUTH_URL : 'https://your-render-url.onrender.com'}/api/cron/run` },
              { label: 'Method', value: 'GET (or POST)' },
              { label: 'Schedule', value: '* * * * * (every 1 minute)' },
              { label: 'Header', value: 'Authorization: Bearer <your CRON_SECRET>' },
            ].map(item => (
              <div key={item.label} style={{ display: 'flex', gap: 12, padding: '8px 12px', background: 'var(--bg-secondary)', borderRadius: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', minWidth: 110 }}>{item.label}</span>
                <span className="font-mono" style={{ fontSize: 12, color: 'var(--accent-hover)' }}>{item.value}</span>
              </div>
            ))}
          </div>
          <div className="warning-box" style={{ marginTop: 14 }}>
            <strong>Free Render tier:</strong> Your server spins down after 15 min of inactivity. Also set up a <strong>keep-alive ping</strong> on cron-job.org hitting <code>/api/ping</code> every 10 minutes.
          </div>
        </div>
      </div>
    </>
  )
}
