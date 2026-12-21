'use client'
import { useState, useRef } from 'react'
import Link from 'next/link'
import { useToast } from '@/components/ToastProvider'
import {
  QUICK_LAUNCH_SHEET_GUIDE,
  buildQuickLaunchTemplateBuffer,
} from '@/lib/quickLaunchTemplate'

interface PreviewCampaign {
  planName: string
  clientName: string
  groupName: string
  timezone: string
}

interface PreviewContentItem {
  contentId: string
  name: string
  subject: string
  body: string
  replyTo: string | null
}

interface PreviewRecipientList {
  setId: string
  name: string
  count: number
  recipients: Array<{ email: string; name: string | null }>
}

interface PreviewInbox {
  email: string
  recipientSetIds: string[]
  recipientCount: number
  scheduledCount: number
  contentId: string
  contentName: string
  slotBreakdown: Array<{ date: string; startTime: string; count: number }>
  existsInDb: boolean
  inboxId: string | null
  provider: string | null
  connectionStatus: string
  status: string
}

interface PreviewSlot {
  scheduledDate: string
  startTime: string
  emailsPerInbox: number
  intervalMinutes: number
  totalScheduled: number
}

interface QuickLaunchPreviewData {
  campaign: PreviewCampaign | null
  contents: PreviewContentItem[]
  recipientLists: PreviewRecipientList[]
  inboxes: PreviewInbox[]
  slots: PreviewSlot[]
  totalEmails: number
  dbCheck: {
    clientExists: boolean
    clientId: string | null
    groupExists: boolean
    groupId: string | null
    groupWillAutoCreate: boolean
  }
}

interface ParseResponse {
  valid: boolean
  errors: string[]
  warnings: string[]
  preview: QuickLaunchPreviewData
}

interface ExecuteSuccess {
  planId: string
  planName: string
  groupId: string
  slotsCreated: number
  created: number
  messageSetsCreated: number
  recipientListsProcessed: number
}

const SHEET_META: Record<string, { icon: string; color: string }> = {
  Campaign: { icon: '🎯', color: '#8b5cf6' },
  Inboxes: { icon: '📥', color: '#3b82f6' },
  Recipients: { icon: '👥', color: '#10b981' },
  Content: { icon: '📝', color: '#f59e0b' },
  Schedule: { icon: '📅', color: '#ec4899' },
}

const LAUNCH_HIGHLIGHTS = [
  'Group created (if new) under the client',
  'Inboxes linked to the group',
  'Recipient list(s) created (if new)',
  'Recipients added / linked (de-duped)',
  'Content template created (if new)',
  'Schedule plan + slots + all email jobs queued',
  'Reflects in: Groups, Recipient Lists, Schedule, Queue',
]

export default function QuickLaunchPage() {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [executing, setExecuting] = useState(false)
  const [parseResult, setParseResult] = useState<ParseResponse | null>(null)
  const [launchResult, setLaunchResult] = useState<ExecuteSuccess | null>(null)

  // Client authorization attestation state
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false)
  const [authorizedClientName, setAuthorizedClientName] = useState('')
  const [authorizedBy, setAuthorizedBy] = useState('')
  const [attestationError, setAttestationError] = useState('')

  const handleDownloadTemplate = () => {
    try {
      const buffer = buildQuickLaunchTemplateBuffer()
      const blob = new Blob([new Uint8Array(buffer)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'evawarm-quick-launch-template.xlsx'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast('Template workbook downloaded', 'success')
    } catch (e) {
      toast(`Failed to generate template: ${String(e)}`, 'error')
    }
  }

  const handleFileSelect = (file: File | null) => {
    if (!file) return
    setSelectedFile(file)
    setParseResult(null)
    setLaunchResult(null)
    setAttestationError('')
  }

  const handleValidateAndPreview = async () => {
    if (!selectedFile) {
      toast('Please select an .xlsx file first', 'error')
      return
    }
    setParsing(true)
    setParseResult(null)
    setLaunchResult(null)
    setAttestationError('')

    try {
      const formData = new FormData()
      formData.append('file', selectedFile)
      const res = await fetch('/api/quick-launch/parse', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        toast(data.error || 'Failed to parse workbook', 'error')
        return
      }
      setParseResult(data)
      if (data.preview?.campaign?.clientName && !authorizedClientName.trim()) {
        setAuthorizedClientName(data.preview.campaign.clientName)
      }
      if (data.valid) {
        toast('Workbook validated and ready for review', 'success')
      } else {
        toast(`Workbook parsed with ${data.errors?.length || 1} validation issue(s)`, 'error')
      }
    } catch {
      toast('Network error while parsing workbook', 'error')
    } finally {
      setParsing(false)
    }
  }

  const handleExecute = async () => {
    if (!selectedFile || !parseResult?.valid) return

    if (!authorizationConfirmed || !authorizedClientName.trim() || !authorizedBy.trim()) {
      setAttestationError(
        'Please check the authorization confirmation box and fill in both Client organization and Authorized by.'
      )
      return
    }
    setAttestationError('')
    setExecuting(true)

    try {
      const formData = new FormData()
      formData.append('file', selectedFile)
      formData.append('authorizationConfirmed', String(authorizationConfirmed))
      formData.append('authorizedClientName', authorizedClientName.trim())
      formData.append('authorizedBy', authorizedBy.trim())

      const res = await fetch('/api/quick-launch/execute', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        toast(data.error || 'Quick Launch failed', 'error')
        return
      }
      setLaunchResult(data)
      toast(`Scheduled ${data.created} email(s) successfully`, 'success')
    } catch {
      toast('Network error during Quick Launch', 'error')
    } finally {
      setExecuting(false)
    }
  }

  const preview = parseResult?.preview
  const canSubmit =
    Boolean(selectedFile) &&
    Boolean(parseResult?.valid) &&
    authorizationConfirmed &&
    authorizedClientName.trim().length > 0 &&
    authorizedBy.trim().length > 0 &&
    !executing

  return (
    <>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>⚡</span>
            <span>Quick Launch</span>
          </h1>
          <p className="page-subtitle">
            Upload an Excel (.xlsx) file with 5 sheet tabs to set up an entire send in one go
          </p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleDownloadTemplate}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <span>⬇</span>
          <span>Download Template (.xlsx)</span>
        </button>
      </div>

      <div className="page-body">
        {/* Main 2-column grid: Left workflow & preview, Right Excel Sheet Tabs Guide */}
        <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1.45fr) minmax(300px, 0.95fr)',
          gap: 20,
          alignItems: 'start',
        }}
      >
        {/* LEFT COLUMN */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Dropzone */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={e => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                fileInputRef.current?.click()
              }
            }}
            onDragOver={e => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={e => {
              e.preventDefault()
              setDragActive(false)
              const dropped = e.dataTransfer.files?.[0] || null
              if (dropped) handleFileSelect(dropped)
            }}
            style={{
              background: 'var(--bg-card)',
              border: `2px dashed ${dragActive ? 'var(--accent)' : 'var(--border)'}`,
              borderRadius: 12,
              padding: '44px 20px',
              textAlign: 'center',
              cursor: 'pointer',
              transition: 'border-color 0.15s ease, background 0.15s ease',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls"
              style={{ display: 'none' }}
              onChange={e => handleFileSelect(e.target.files?.[0] || null)}
            />
            <div style={{ fontSize: 38, lineHeight: 1, marginBottom: 10 }}>
              {selectedFile ? '📊' : '📁'}
            </div>
            {selectedFile ? (
              <>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                  {selectedFile.name}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  {Math.max(1, Math.round(selectedFile.size / 1024))} KB · Click or drop to replace file
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
                  Drop your .xlsx file here
                </div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  or click to browse
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  Only .xlsx (Excel) files are accepted
                </div>
              </>
            )}
          </div>

          {/* Full-width Validate & Preview button */}
          <button
            type="button"
            className="btn btn-primary"
            disabled={!selectedFile || parsing}
            onClick={handleValidateAndPreview}
            style={{
              width: '100%',
              justifyContent: 'center',
              padding: '11px 16px',
              fontWeight: 600,
              fontSize: 14,
              opacity: !selectedFile ? 0.65 : 1,
            }}
          >
            {parsing ? 'Validating & Parsing...' : '✓ Validate & Preview'}
          </button>

          {/* What happens on launch? checklist (shown cleanly before preview) */}
          {!parseResult && !launchResult && (
            <div className="card" style={{ padding: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>💡</span>
                <span>What happens on launch?</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {LAUNCH_HIGHLIGHTS.map(line => (
                  <div key={line} style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: 'var(--accent)', fontWeight: 700 }}>✓</span>
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Launch Result Banner */}
          {launchResult && (
            <div
              className="card"
              style={{
                borderColor: 'var(--success)',
                background: 'var(--success-light)',
              }}
            >
              <h2 style={{ fontSize: 16, fontWeight: 700, color: 'var(--success)', marginBottom: 6 }}>
                Quick Launch Scheduled Successfully
              </h2>
              <p style={{ fontSize: 13, marginBottom: 12 }}>
                Plan <strong>{launchResult.planName}</strong> created with{' '}
                <strong>{launchResult.slotsCreated}</strong> slot(s),{' '}
                <strong>{launchResult.created}</strong> scheduled email(s),{' '}
                <strong>{launchResult.recipientListsProcessed}</strong> recipient set(s), and{' '}
                <strong>{launchResult.messageSetsCreated}</strong> new content template(s).
              </p>
              <div style={{ display: 'flex', gap: 10 }}>
                <Link href="/queue" className="btn btn-primary">
                  View in Queue →
                </Link>
                <Link href="/schedule" className="btn btn-secondary">
                  Open Schedule
                </Link>
              </div>
            </div>
          )}

          {/* Validation Errors & Warnings */}
          {parseResult && (parseResult.errors.length > 0 || parseResult.warnings.length > 0) && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {parseResult.errors.length > 0 && (
                <div className="card" style={{ borderColor: 'var(--danger)', background: 'var(--danger-light)' }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--danger)', marginBottom: 6 }}>
                    Validation Errors ({parseResult.errors.length})
                  </h3>
                  <ul style={{ paddingLeft: 18, margin: 0, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {parseResult.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
              {parseResult.warnings.length > 0 && (
                <div className="card" style={{ borderColor: 'var(--warning)', background: 'var(--warning-light)' }}>
                  <h3 style={{ fontSize: 14, fontWeight: 700, color: 'var(--warning)', marginBottom: 6 }}>
                    Warnings ({parseResult.warnings.length})
                  </h3>
                  <ul style={{ paddingLeft: 18, margin: 0, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {parseResult.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Parsed Preview */}
          {preview && preview.campaign && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <h2 style={{ fontSize: 15, fontWeight: 700 }}>Preview: {preview.campaign.planName}</h2>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`badge ${preview.dbCheck.clientExists ? 'badge-success' : 'badge-danger'}`}>
                    Client: {preview.campaign.clientName} {preview.dbCheck.clientExists ? '✓' : '(Missing)'}
                  </span>
                  <span className="badge badge-info">
                    Group: {preview.campaign.groupName}{' '}
                    {preview.dbCheck.groupExists ? '✓' : preview.dbCheck.groupWillAutoCreate ? '(Auto-create)' : ''}
                  </span>
                  <span className="badge badge-secondary">TZ: {preview.campaign.timezone}</span>
                  <span className="badge badge-primary">Total Emails: {preview.totalEmails}</span>
                </div>
              </div>

              {/* Recipient Sets */}
              <div>
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Recipient Sets ({preview.recipientLists.length})
                </h3>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {preview.recipientLists.map(list => (
                    <div
                      key={list.setId}
                      style={{
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        padding: '7px 11px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span className="badge badge-info">{list.setId}</span>
                      <span style={{ fontWeight: 600, fontSize: 13 }}>{list.name}</span>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        ({list.count} recipient{list.count === 1 ? '' : 's'})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Content Templates */}
              <div>
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Content Templates ({preview.contents.length})
                </h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                  {preview.contents.map(c => (
                    <div
                      key={c.contentId}
                      style={{
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        borderRadius: 8,
                        padding: 10,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span className="badge badge-primary">{c.contentId}</span>
                        <strong style={{ fontSize: 13 }}>{c.name}</strong>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 2 }}>
                        Subject: <span style={{ color: 'var(--text-primary)' }}>{c.subject}</span>
                      </div>
                      {c.replyTo && (
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Reply-To: {c.replyTo}</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* Per-Inbox Mappings */}
              <div>
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Per-Inbox Mapping ({preview.inboxes.length})
                </h3>
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Inbox Email</th>
                        <th>Status</th>
                        <th>Mapped Sets</th>
                        <th>Content</th>
                        <th>Scheduled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.inboxes.map(ix => (
                        <tr key={ix.email}>
                          <td style={{ fontWeight: 600 }}>{ix.email}</td>
                          <td>
                            {ix.existsInDb && ix.connectionStatus !== 'disconnected' && ix.status === 'active' ? (
                              <span className="badge badge-success">{ix.connectionStatus}</span>
                            ) : (
                              <span className="badge badge-danger">{ix.connectionStatus}</span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {ix.recipientSetIds.map(sid => (
                                <span key={sid} className="badge badge-info">{sid}</span>
                              ))}
                            </div>
                          </td>
                          <td>
                            <span className="badge badge-primary">{ix.contentId}</span>{' '}
                            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{ix.contentName}</span>
                          </td>
                          <td>
                            <strong>{ix.scheduledCount}</strong> / {ix.recipientCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Schedule Slots */}
              <div>
                <h3 style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 8 }}>
                  Chronological Schedule Slots ({preview.slots.length})
                </h3>
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Date</th>
                        <th>Start Time</th>
                        <th>Emails / Inbox</th>
                        <th>Interval (min)</th>
                        <th>Total Planned</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.slots.map((s, idx) => (
                        <tr key={`${s.scheduledDate}-${s.startTime}-${idx}`}>
                          <td>{idx + 1}</td>
                          <td>{s.scheduledDate}</td>
                          <td>{s.startTime}</td>
                          <td>{s.emailsPerInbox}</td>
                          <td>{s.intervalMinutes}</td>
                          <td><strong>{s.totalScheduled}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* Client Authorization Attestation + Execute */}
          {preview && !launchResult && (
            <div className="card">
              <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: 10 }}>
                Client Authorization Attestation &amp; Launch
              </h2>
              <div
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 14,
                  marginBottom: 14,
                }}
              >
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', marginBottom: 12 }}>
                  <input
                    type="checkbox"
                    checked={authorizationConfirmed}
                    onChange={e => {
                      setAuthorizationConfirmed(e.target.checked)
                      setAttestationError('')
                    }}
                    style={{ marginTop: 3 }}
                  />
                  <span style={{ fontSize: 13, lineHeight: 1.45 }}>
                    I confirm these recipients are employees of the client organization named below, and that the client has authorized Evawarm to send internal staff email to them.
                  </span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Client organization *</label>
                    <input
                      className="form-input"
                      required
                      value={authorizedClientName}
                      onChange={e => {
                        setAuthorizedClientName(e.target.value)
                        setAttestationError('')
                      }}
                      placeholder="e.g. Acme Corp"
                    />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Authorized by (name) *</label>
                    <input
                      className="form-input"
                      required
                      value={authorizedBy}
                      onChange={e => {
                        setAuthorizedBy(e.target.value)
                        setAttestationError('')
                      }}
                      placeholder="e.g. Priya Nair (HR Director)"
                    />
                  </div>
                </div>
                {attestationError && (
                  <p style={{ color: 'var(--danger)', fontSize: 12, marginTop: 8 }}>{attestationError}</p>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {parseResult?.valid
                    ? 'Ready to create templates, recipient lists, group assignments, and queued sends.'
                    : 'Resolve all validation errors above before launching.'}
                </span>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!canSubmit}
                  onClick={handleExecute}
                >
                  {executing ? 'Executing Quick Launch...' : `Execute Quick Launch (${preview?.totalEmails ?? 0} Emails)`}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Excel Sheet Tabs Guide */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
            <span>📊</span>
            <span>Excel Sheet Tabs Guide</span>
          </div>

          {QUICK_LAUNCH_SHEET_GUIDE.map(card => {
            const meta = SHEET_META[card.sheet] || { icon: '📄', color: 'var(--accent)' }
            return (
              <div
                key={card.sheet}
                className="card"
                style={{
                  padding: '13px 15px',
                  borderLeft: `3px solid ${meta.color}`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: 13.5, color: meta.color }}>
                    <span>{meta.icon}</span>
                    <span>{card.sheet}</span>
                  </div>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      padding: '2px 8px',
                      borderRadius: 6,
                      background: 'var(--bg-secondary)',
                      border: '1px solid var(--border)',
                      color: 'var(--info)',
                    }}
                  >
                    Sheet Tab
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {card.columns.map(col => (
                    <code
                      key={col}
                      style={{
                        fontSize: 11.5,
                        padding: '2px 8px',
                        borderRadius: 6,
                        background: 'var(--bg-secondary)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {col}
                    </code>
                  ))}
                </div>

                <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                  {card.notes[0]}
                  {card.notes[1] ? ` ${card.notes[1]}` : ''}
                </div>
              </div>
            )
          })}
        </div>
      </div>
      </div>
    </>
  )
}
