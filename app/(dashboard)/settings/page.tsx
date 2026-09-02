'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Settings {
  id: string
  timezone: string
  emailProvider: string
  schedulerActive: boolean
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

export default function SettingsPage() {
  const { toast } = useToast()
  const [settings, setSettings] = useState<Settings | null>(null)
  const [form, setForm] = useState({ timezone: 'Asia/Kolkata', emailProvider: 'demo', schedulerActive: true })
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)

  const fetchSettings = useCallback(async () => {
    const res = await fetch('/api/settings')
    const data = await res.json()
    setSettings(data)
    setForm({ timezone: data.timezone, emailProvider: data.emailProvider, schedulerActive: data.schedulerActive })
    setLoading(false)
  }, [])

  useEffect(() => { fetchSettings() }, [fetchSettings])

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
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  if (loading) return <div className="page-header"><div className="page-title loading">Loading...</div></div>

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Application configuration</p>
      </div>
      <div className="page-body" style={{ maxWidth: 640 }}>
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

        {/* Gmail OAuth info */}
        <div className="card">
          <div className="section-title mb-3" style={{ marginBottom: 12 }}>Gmail OAuth Setup (Phase 2)</div>
          <p className="text-muted text-sm" style={{ marginBottom: 12, lineHeight: 1.7 }}>
            To connect real Gmail accounts, you need to configure Google Cloud OAuth credentials.
          </p>
          <ol style={{ listStyle: 'decimal', paddingLeft: 20, color: 'var(--text-secondary)', fontSize: 13, lineHeight: 2 }}>
            <li>Go to <strong style={{ color: 'var(--text-primary)' }}>Google Cloud Console</strong></li>
            <li>Create a new project or select existing</li>
            <li>Enable <strong style={{ color: 'var(--text-primary)' }}>Gmail API</strong></li>
            <li>Create OAuth 2.0 credentials (Web Application)</li>
            <li>Add authorized redirect URI: <span className="font-mono" style={{ color: 'var(--accent-hover)' }}>http://localhost:3000/api/auth/callback/google</span></li>
            <li>Add to your <span className="font-mono">.env</span>: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET</li>
            <li>Set Email Provider above to &quot;Gmail OAuth&quot;</li>
            <li>Go to Inboxes → click &quot;Connect Gmail&quot; for each inbox</li>
          </ol>
          <div className="warning-box mt-3" style={{ marginTop: 12 }}>
            <strong>Security:</strong> OAuth tokens are stored server-side only and never exposed to the browser.
          </div>
        </div>
      </div>
    </>
  )
}
