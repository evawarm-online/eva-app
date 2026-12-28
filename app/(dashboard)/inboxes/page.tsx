'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useToast } from '@/components/ToastProvider'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import RichTextEditor from '@/components/RichTextEditor'
import { useFitToPage } from '@/lib/useFitToPage'
import { formatDateDDMMYY } from '@/lib/dateFormat'

interface Client { id: string; name: string }
interface Group { id: string; name: string; clientId: string; client: { name: string }; _count: { inboxes: number } }
interface TeamMember { id: string; name: string; role?: string | null; status: string }
interface MessageSet { id: string; name: string; subject: string; replyTo?: string | null; message: string }
interface Inbox {
  id: string
  email: string
  clientId: string
  groupId?: string
  teamMemberId?: string | null
  defaultMessageSetId?: string | null
  provider: string
  connectionStatus: string
  status: string
  isDemo: boolean
  connectedAt?: string | null
  lastChecked?: string | null
  createdAt?: string
  oauthTokenJson?: string | null
  group?: { name: string }
  teamMember?: { id: string; name: string; role?: string | null } | null
  defaultMessageSet?: MessageSet | null
  signature?: string
}

// ── Bulk Import Modal ─────────────────────────────────────────────────────────
function BulkImportModal({ clients, teamMembers, messageSets, onClose, onSave }: {
  clients: Client[]
  teamMembers: TeamMember[]
  messageSets: MessageSet[]
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const [clientId, setClientId] = useState('')
  const [teamMemberId, setTeamMemberId] = useState('')
  const [defaultMessageSetId, setDefaultMessageSetId] = useState('')
  const [provider, setProvider] = useState('demo')
  const [rawEmails, setRawEmails] = useState('')
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<{ created: number; skipped: number; errors: string[] } | null>(null)

  const parsedEmails = rawEmails
    .split(/[\n,]+/)
    .map(e => e.trim().toLowerCase())
    .filter(e => e.includes('@') && e.length > 3)

  const handleImport = async () => {
    if (!clientId) { toast('Select a client first', 'error'); return }
    if (parsedEmails.length === 0) { toast('No valid emails found', 'error'); return }
    setSaving(true)
    setResult(null)
    try {
      const inboxes = parsedEmails.map(email => ({
        email, clientId,
        provider,
        isDemo: provider === 'demo',
      }))
      const res = await fetch('/api/inboxes/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inboxes,
          teamMemberId: teamMemberId || null,
          defaultMessageSetId: defaultMessageSetId || null,
        }),
      })
      const data = await res.json()
      if (!res.ok) { toast(data.error || 'Import failed', 'error'); return }
      setResult(data)
      toast(`✅ ${data.created} imported, ${data.skipped} skipped`, 'success')
      onSave()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">📋 Bulk Import Inboxes</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="two-col" style={{ marginBottom: 12 }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Client *</label>
              <select className="form-select" value={clientId} onChange={e => setClientId(e.target.value)}>
                <option value="">Select client...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Provider</label>
              <select className="form-select" value={provider} onChange={e => setProvider(e.target.value)}>
                <option value="demo">Demo (no real emails)</option>
                <option value="gmail">Gmail OAuth (each must be connected after)</option>
              </select>
            </div>
          </div>
          <div className="two-col" style={{ marginBottom: 14 }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Team Member (optional)</label>
              <select className="form-select" value={teamMemberId} onChange={e => setTeamMemberId(e.target.value)}>
                <option value="">Unassigned</option>
                {teamMembers.map(tm => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
              </select>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Default Mail Content (optional)</label>
              <select className="form-select" value={defaultMessageSetId} onChange={e => setDefaultMessageSetId(e.target.value)}>
                <option value="">None (assign later)</option>
                {messageSets.map(ms => <option key={ms.id} value={ms.id}>{ms.name}</option>)}
              </select>
            </div>
          </div>
          <div className="info-box" style={{ marginBottom: 16 }}>
            💡 Groups are assigned from the <strong>Groups</strong> tab after import.
          </div>
          <div className="form-group">
            <label className="form-label">
              Email Addresses *
              <span className="text-muted" style={{ fontWeight: 400, marginLeft: 8 }}>
                — one per line, or comma-separated. Max 200.
              </span>
            </label>
            <textarea
              className="form-input"
              rows={10}
              style={{ fontFamily: 'monospace', fontSize: 13, resize: 'vertical' }}
              placeholder={`sender1@gmail.com\nsender2@gmail.com\nsender3@gmail.com`}
              value={rawEmails}
              onChange={e => setRawEmails(e.target.value)}
            />
            <div className="text-muted text-sm" style={{ marginTop: 4 }}>
              {parsedEmails.length} valid email{parsedEmails.length !== 1 ? 's' : ''} detected
            </div>
          </div>
          {result && (
            <div className={`${result.errors.length > 0 ? 'warning-box' : 'info-box'}`} style={{ marginTop: 12 }}>
              <strong>Import complete:</strong> {result.created} created · {result.skipped} already existed (skipped)
              {result.errors.length > 0 && (
                <div style={{ marginTop: 8, color: 'var(--danger)' }}>
                  Errors: {result.errors.join(', ')}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
          <button
            className="btn btn-primary"
            onClick={handleImport}
            disabled={saving || parsedEmails.length === 0 || !clientId}
          >
            {saving ? <><span className="spinner" /> Importing...</> : `Import ${parsedEmails.length} Inbox${parsedEmails.length !== 1 ? 'es' : ''}`}
          </button>
        </div>
      </div>
    </div>
  )
}

function InboxModal({ inbox, clients, teamMembers, messageSets, onClose, onSave }: {
  inbox: Partial<Inbox> | null
  clients: Client[]
  teamMembers: TeamMember[]
  messageSets: MessageSet[]
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const isLinkedWriteSet = Boolean(
    inbox?.email && inbox?.defaultMessageSet?.name === `${inbox.email} — Content`
  )
  const initialMode: 'write' | 'library' =
    inbox?.defaultMessageSetId && !isLinkedWriteSet ? 'library' : 'write'

  const [form, setForm] = useState({
    email: inbox?.email || '',
    clientId: inbox?.clientId || '',
    teamMemberId: inbox?.teamMemberId || '',
    provider: inbox?.provider || 'demo',
    isDemo: inbox?.isDemo ?? true,
    signature: inbox?.signature || '',
  })
  const [contentMode, setContentMode] = useState<'write' | 'library'>(initialMode)
  const [defaultMessageSetId, setDefaultMessageSetId] = useState(inbox?.defaultMessageSetId || '')
  const [contentSubject, setContentSubject] = useState(
    isLinkedWriteSet ? (inbox?.defaultMessageSet?.subject || '') : ''
  )
  const [contentReplyTo, setContentReplyTo] = useState(
    isLinkedWriteSet ? (inbox?.defaultMessageSet?.replyTo || '') : ''
  )
  const [contentMessage, setContentMessage] = useState(
    isLinkedWriteSet ? (inbox?.defaultMessageSet?.message || '') : ''
  )
  const [saving, setSaving] = useState(false)
  const [sigPreview, setSigPreview] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (contentMode === 'write' && ((contentSubject.trim() && !contentMessage.trim()) || (!contentSubject.trim() && contentMessage.trim()))) {
      toast('Provide both Subject and Message Body when writing inbox content (or clear both)', 'error')
      return
    }
    setSaving(true)
    try {
      const payload = {
        ...form,
        teamMemberId: form.teamMemberId || null,
        contentMode,
        defaultMessageSetId: contentMode === 'library' ? (defaultMessageSetId || null) : undefined,
        contentSubject: contentMode === 'write' ? contentSubject : undefined,
        contentReplyTo: contentMode === 'write' ? contentReplyTo : undefined,
        contentMessage: contentMode === 'write' ? contentMessage : undefined,
      }
      const res = await fetch(inbox?.id ? `/api/inboxes/${inbox.id}` : '/api/inboxes', {
        method: inbox?.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Save failed', 'error'); return }
      if (!inbox?.id && form.provider === 'gmail') {
        const data = await res.json()
        toast('Redirecting to Google for authorization...', 'success')
        window.location.href = `/api/auth/gmail?inboxId=${data.id}`
        return
      }
      toast(inbox?.id ? 'Inbox updated' : 'Inbox added', 'success')
      onSave(); onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{inbox?.id ? 'Edit Inbox' : 'Add Inbox'}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Email Address *</label>
                <input className="form-input" required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="sender@gmail.com" disabled={!!inbox?.id} />
              </div>
              <div className="form-group">
                <label className="form-label">Client *</label>
                <select className="form-select" required value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value })}>
                  <option value="">Select client...</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Team Member (Owner)</label>
              <select className="form-select" value={form.teamMemberId} onChange={e => setForm({ ...form, teamMemberId: e.target.value })}>
                <option value="">Unassigned</option>
                {teamMembers.map(tm => <option key={tm.id} value={tm.id}>{tm.name}{tm.role ? ` (${tm.role})` : ''}</option>)}
              </select>
            </div>
            <div className="info-box" style={{ marginBottom: 8 }}>
              💡 Groups are assigned from the <strong>Groups</strong> tab after adding an inbox.
            </div>
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Provider</label>
                <select className="form-select" value={form.provider} onChange={e => setForm({ ...form, provider: e.target.value })}>
                  <option value="demo">Demo</option>
                  <option value="gmail">Gmail OAuth</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Mode</label>
                <select className="form-select" value={form.isDemo ? 'demo' : 'real'} onChange={e => setForm({ ...form, isDemo: e.target.value === 'demo' })}>
                  <option value="demo">Demo Mode</option>
                  <option value="real">Real Mode</option>
                </select>
              </div>
            </div>
            {form.provider === 'demo' && <div className="info-box">Demo inboxes are automatically marked as connected. No credentials needed.</div>}
            {form.provider === 'gmail' && !inbox?.id && (
              <div className="info-box" style={{ borderColor: '#3b82f6', background: 'rgba(59,130,246,0.08)' }}>
                🔐 After saving, you&apos;ll be redirected to Google to authorize this inbox instantly.
              </div>
            )}

            {/* Inbox Mail Content (optional) */}
            <div style={{ marginTop: 14, padding: 14, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-secondary, rgba(99,102,241,0.03))' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Inbox Mail Content (optional)</label>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${contentMode === 'write' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setContentMode('write')}
                  >
                    ✏ Write Content
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${contentMode === 'library' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setContentMode('library')}
                  >
                    📚 Pick from Library
                  </button>
                </div>
              </div>

              {contentMode === 'write' ? (
                <>
                  <div className="two-col" style={{ marginBottom: 10 }}>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Subject</label>
                      <input
                        className="form-input"
                        value={contentSubject}
                        onChange={e => setContentSubject(e.target.value)}
                        placeholder="Email subject (supports {{name}})"
                      />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label">Reply-To (optional)</label>
                      <input
                        className="form-input"
                        type="email"
                        value={contentReplyTo}
                        onChange={e => setContentReplyTo(e.target.value)}
                        placeholder="reply@example.com"
                      />
                    </div>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label">Message Body</label>
                    <RichTextEditor
                      value={contentMessage}
                      onChange={setContentMessage}
                      placeholder="Write the email body for this inbox (supports {{name}} and {{email}})..."
                      minHeight={170}
                    />
                  </div>
                </>
              ) : (
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Content Library Set</label>
                  <select
                    className="form-select"
                    value={defaultMessageSetId}
                    onChange={e => setDefaultMessageSetId(e.target.value)}
                  >
                    <option value="">(None — no assigned content)</option>
                    {messageSets.map(ms => (
                      <option key={ms.id} value={ms.id}>
                        {ms.name} — {ms.subject}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="form-group" style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Email Signature (HTML)</label>
                <button type="button" onClick={() => setSigPreview(p => !p)}
                  style={{ fontSize: 11, background: 'none', border: '1px solid var(--border)', borderRadius: 4, padding: '2px 8px', cursor: 'pointer', color: 'var(--text-muted)' }}>
                  {sigPreview ? 'Edit' : 'Preview'}
                </button>
              </div>
              {sigPreview ? (
                <div style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '10px 14px', minHeight: 72, background: 'var(--surface)', fontSize: 13, lineHeight: 1.6 }}
                  dangerouslySetInnerHTML={{ __html: form.signature || '<span style="color:#9ca3af">No signature set</span>' }} />
              ) : (
                <textarea className="form-textarea" rows={4} value={form.signature}
                  onChange={e => setForm({ ...form, signature: e.target.value })}
                  placeholder={`ASHISH\nCo-founder, Cube | <a href="https://linkedin.com/in/ashish">LinkedIn</a>`}
                  style={{ fontFamily: 'monospace', fontSize: 12, resize: 'vertical' }} />
              )}
              <p className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>
                💡 HTML supported. LinkedIn: <code style={{ fontSize: 10 }}>&lt;a href=&quot;https://linkedin.com/in/you&quot;&gt;LinkedIn&lt;/a&gt;</code>
              </p>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Inbox'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function statusClass(s: string) {
  if (s === 'connected' || s === 'demo_connected') return 'badge-success'
  if (s === 'disconnected') return 'badge-danger'
  return 'badge-muted'
}
function statusLabel(s: string) {
  if (s === 'demo_connected') return 'Demo Connected'
  return s.charAt(0).toUpperCase() + s.slice(1)
}

// ── Inbox Box Card ────────────────────────────────────────────────────────────
function InboxBoxCard({ ix, clients, onEdit, onDemoConnect, onDisconnect, onDelete }: {
  ix: Inbox
  clients: Client[]
  onEdit: () => void
  onDemoConnect: () => void
  onDisconnect: () => void
  onDelete: () => void
}) {
  const client = clients.find(c => c.id === ix.clientId)
  const isConnected = ix.connectionStatus === 'connected' || ix.connectionStatus === 'demo_connected'
  return (
    <div style={{
      background: 'var(--bg-card)',
      border: `1.5px solid ${isConnected ? 'rgba(34,197,94,0.3)' : 'var(--border)'}`,
      borderRadius: 14,
      padding: '18px 18px 14px',
      display: 'flex', flexDirection: 'column', gap: 12,
      transition: 'box-shadow 0.2s, border-color 0.2s',
    }}
      onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.boxShadow = '0 4px 20px rgba(0,0,0,0.18)' }}
      onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.boxShadow = 'none' }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 42, height: 42, borderRadius: 12,
          background: isConnected
            ? 'linear-gradient(135deg, rgba(34,197,94,0.2), rgba(34,197,94,0.1))'
            : 'rgba(100,100,120,0.15)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flexShrink: 0,
          border: `1.5px solid ${isConnected ? 'rgba(34,197,94,0.3)' : 'var(--border)'}`,
        }}>
          {ix.provider === 'gmail' ? '📧' : '🧪'}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{
            fontFamily: 'monospace', fontSize: 13, fontWeight: 600,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}>{ix.email}</div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
            {client?.name || '—'}{ix.group?.name ? ` · ${ix.group.name}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-end', flexShrink: 0 }}>
          <span className={`badge ${statusClass(ix.connectionStatus)}`} style={{ fontSize: 10 }}>
            {statusLabel(ix.connectionStatus)}
          </span>
          <span className={`badge ${ix.status === 'active' ? 'badge-success' : 'badge-muted'}`} style={{ fontSize: 10 }}>
            {ix.status}
          </span>
        </div>
      </div>

      {/* Tags */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <span style={{
          fontSize: 10, padding: '2px 8px', borderRadius: 10,
          background: ix.provider === 'gmail' ? 'rgba(59,130,246,0.1)' : 'rgba(245,158,11,0.1)',
          color: ix.provider === 'gmail' ? 'var(--info)' : 'var(--warning)',
          border: `1px solid ${ix.provider === 'gmail' ? 'rgba(59,130,246,0.25)' : 'rgba(245,158,11,0.25)'}`,
          fontWeight: 600,
        }}>{ix.provider === 'gmail' ? 'Gmail' : 'Demo'}</span>
        {ix.teamMember && (
          <span className="badge badge-muted" style={{ fontSize: 10 }}>👤 {ix.teamMember.name}</span>
        )}
        {ix.defaultMessageSet && (
          <span className="badge badge-accent" style={{ fontSize: 10 }} title={ix.defaultMessageSet.subject}>✉ {ix.defaultMessageSet.name}</span>
        )}
        {ix.isDemo && <span className="badge badge-warning" style={{ fontSize: 10 }}>DEMO</span>}
        {isConnected && (ix.connectedAt || ix.lastChecked || ix.createdAt) && (
          <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
            Connected: {formatDateDDMMYY(ix.connectedAt || ix.lastChecked || ix.createdAt)}
          </span>
        )}
        {ix.lastChecked && (
          <span style={{ fontSize: 10, color: 'var(--text-secondary)' }}>
            Checked: {formatDateDDMMYY(ix.lastChecked)}
          </span>
        )}
      </div>

      {/* Actions */}
      <div style={{
        display: 'flex', gap: 6, flexWrap: 'wrap',
        paddingTop: 10, borderTop: '1px solid var(--border)',
      }}>
        <button className="btn btn-ghost btn-sm" onClick={onEdit} style={{ fontSize: 11 }}>Edit</button>
        {ix.connectionStatus === 'disconnected' && ix.provider === 'demo' && (
          <button className="btn btn-success btn-sm" onClick={onDemoConnect} style={{ fontSize: 11 }}>Demo Connect</button>
        )}
        {ix.connectionStatus === 'disconnected' && ix.provider === 'gmail' && (
          <a href={`/api/auth/gmail?inboxId=${ix.id}`} className="btn btn-sm"
            style={{ background: '#f97316', color: '#fff', border: 'none', fontSize: 11 }}>
            {ix.oauthTokenJson ? '⚠ Reconnect Gmail' : '🔗 Connect Gmail'}
          </a>
        )}
        {ix.connectionStatus === 'connected' && ix.provider === 'gmail' && (
          <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444', fontSize: 11 }} onClick={onDisconnect}>Disconnect</button>
        )}
        <div style={{ flex: 1 }} />
        <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444', fontSize: 11 }} onClick={onDelete}>🗑</button>
      </div>
    </div>
  )
}

function InboxesContent() {
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const [inboxes, setInboxes] = useState<Inbox[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([])
  const [messageSets, setMessageSets] = useState<MessageSet[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<Partial<Inbox> | null | false>(false)
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [filterClient, setFilterClient] = useState('')
  const [filterGroup, setFilterGroup] = useState('')
  const [filterTeamMember, setFilterTeamMember] = useState('')
  const [viewMode, setViewMode] = useState<'list' | 'group' | 'client'>('list')
  const fitTableRef = useFitToPage<HTMLDivElement>()
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<{ checked: number; connected: number; disconnected: number; details: { email: string; status: string; reason?: string }[] } | null>(null)

  useEffect(() => {
    const success = searchParams.get('success')
    const error = searchParams.get('error')
    if (success) toast(success, 'success')
    if (error) toast(error, 'error')
  }, [searchParams, toast])

  const fetchAll = useCallback(async () => {
    const [ix, cl, gr, tm, ms] = await Promise.all([
      fetch('/api/inboxes').then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
      fetch('/api/groups').then(r => r.json()),
      fetch('/api/teams').then(r => r.json()),
      fetch('/api/message-sets').then(r => r.json()),
    ])
    setInboxes(Array.isArray(ix) ? ix : [])
    setClients(Array.isArray(cl) ? cl : [])
    setGroups(Array.isArray(gr) ? gr : [])
    setTeamMembers(Array.isArray(tm) ? tm : [])
    setMessageSets(Array.isArray(ms) ? ms : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const demoConnect = async (inbox: Inbox) => {
    await fetch(`/api/inboxes/${inbox.id}/connect`, { method: 'POST' })
    toast('Demo connected', 'success')
    fetchAll()
  }

  const disconnectInbox = async (inbox: Inbox) => {
    if (!confirm(`Disconnect Gmail for ${inbox.email}?`)) return
    await fetch(`/api/inboxes/${inbox.id}/disconnect`, { method: 'POST' })
    toast('Gmail disconnected', 'success')
    fetchAll()
  }

  const deleteInbox = async (inbox: Inbox) => {
    if (!confirm(`Delete inbox "${inbox.email}"?\n\nThis will also remove all associated email records from the queue.`)) return
    const res = await fetch(`/api/inboxes/${inbox.id}`, { method: 'DELETE' })
    const data = await res.json()
    if (res.status === 409) {
      const confirmForce = confirm(
        `⚠️ Warning: ${data.activeCount} email(s) are still Scheduled or Processing.\n` +
        `Force delete will remove this inbox AND all ${data.totalCount} email records.\n\nContinue?`
      )
      if (!confirmForce) return
      const forceRes = await fetch(`/api/inboxes/${inbox.id}?force=true`, { method: 'DELETE' })
      if (!forceRes.ok) { const err = await forceRes.json(); toast(err.error || 'Delete failed', 'error'); return }
      toast(`Inbox and ${data.totalCount} record(s) deleted`, 'success')
      fetchAll(); return
    }
    if (!res.ok) { toast(data.error || 'Delete failed', 'error'); return }
    toast(data.deletedEmails > 0 ? `Inbox deleted (${data.deletedEmails} record(s) removed)` : 'Inbox deleted', 'success')
    fetchAll()
  }

  const verifyConnections = async () => {
    setVerifying(true)
    setVerifyResult(null)
    try {
      const res = await fetch('/api/inboxes/verify', { method: 'POST' })
      const data = await res.json()
      if (!res.ok) { toast(data.error || 'Verify failed', 'error'); return }
      setVerifyResult(data)
      if (data.disconnected > 0) {
        toast(`⚠ ${data.disconnected} inbox${data.disconnected !== 1 ? 'es' : ''} need reconnecting`, 'error')
      } else if (data.checked === 0) {
        toast('No Gmail inboxes to check', 'info' as 'success')
      } else {
        toast(`✅ All ${data.connected} Gmail inbox${data.connected !== 1 ? 'es' : ''} are connected`, 'success')
      }
      await fetchAll()
    } catch { toast('Network error during verify', 'error') }
    finally { setVerifying(false) }
  }

  const filterableGroups = filterClient ? groups.filter(g => g.clientId === filterClient) : groups
  const filtered = inboxes.filter(i => {
    if (filterClient && i.clientId !== filterClient) return false
    if (filterGroup && i.groupId !== filterGroup) return false
    if (filterTeamMember === '__unassigned__' && i.teamMemberId) return false
    if (filterTeamMember && filterTeamMember !== '__unassigned__' && i.teamMemberId !== filterTeamMember) return false
    return true
  })

  // Grouped by client
  const byClient = useMemo(() => {
    const map: Record<string, { client: Client; inboxes: Inbox[] }> = {}
    for (const ix of filtered) {
      const c = clients.find(c => c.id === ix.clientId)
      if (!c) continue
      if (!map[ix.clientId]) map[ix.clientId] = { client: c, inboxes: [] }
      map[ix.clientId].inboxes.push(ix)
    }
    return Object.values(map)
  }, [filtered, clients])

  // Grouped by group
  const byGroup = useMemo(() => {
    const map: Record<string, { label: string; inboxes: Inbox[] }> = {}
    for (const ix of filtered) {
      const key = ix.groupId || '__none__'
      const label = ix.group?.name || '(No Group)'
      if (!map[key]) map[key] = { label, inboxes: [] }
      map[key].inboxes.push(ix)
    }
    return Object.values(map).sort((a, b) => a.label.localeCompare(b.label))
  }, [filtered])

  const toggleSection = (key: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key); else next.add(key)
      return next
    })
  }

  const viewBtns = [
    { key: 'list', label: '☰ List' },
    { key: 'client', label: '👤 By Client' },
    { key: 'group', label: '📦 By Group' },
  ] as const

  const inboxActions = (ix: Inbox) => ({
    onEdit: () => setModal(ix),
    onDemoConnect: () => demoConnect(ix),
    onDisconnect: () => disconnectInbox(ix),
    onDelete: () => deleteInbox(ix),
  })

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Inboxes</h1>
        <p className="page-subtitle">Manage sender Gmail accounts and demo inboxes</p>
      </div>
      <div className="page-body">
        <div className="filters-bar" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginBottom: 20 }}>
          <select className="form-select" style={{ maxWidth: 180 }} value={filterClient} onChange={e => { setFilterClient(e.target.value); setFilterGroup('') }}>
            <option value="">All clients</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="form-select" style={{ maxWidth: 180 }} value={filterGroup} onChange={e => setFilterGroup(e.target.value)} disabled={filterableGroups.length === 0}>
            <option value="">All groups</option>
            {filterableGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
          <select className="form-select" style={{ maxWidth: 180 }} value={filterTeamMember} onChange={e => setFilterTeamMember(e.target.value)}>
            <option value="">All team members</option>
            <option value="__unassigned__">Unassigned</option>
            {teamMembers.map(tm => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
          </select>
          {(filterClient || filterGroup || filterTeamMember) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setFilterClient(''); setFilterGroup(''); setFilterTeamMember('') }}>Clear</button>
          )}
          <span className="text-muted text-sm" style={{ marginLeft: 4 }}>
            {filtered.length} inbox{filtered.length !== 1 ? 'es' : ''}
          </span>

          <div style={{ flex: 1 }} />

          {/* View toggle */}
          <div style={{ display: 'flex', gap: 2, background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, padding: 3 }}>
            {viewBtns.map(v => (
              <button key={v.key}
                onClick={() => setViewMode(v.key)}
                style={{
                  padding: '5px 14px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  background: viewMode === v.key ? 'var(--accent)' : 'transparent',
                  color: viewMode === v.key ? '#fff' : 'var(--text-secondary)',
                  transition: 'all 0.15s',
                }}>
                {v.label}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <button className="btn btn-secondary" onClick={verifyConnections} disabled={verifying}
              title="Check all Gmail inboxes for expired/revoked tokens and mark them disconnected">
              {verifying ? <><span className="spinner" /> Verifying...</> : '🔍 Verify Connections'}
            </button>
            <button className="btn btn-secondary" onClick={() => setShowBulkModal(true)}>📋 Bulk Import</button>
            <button className="btn btn-primary" onClick={() => setModal({})}>+ Add Inbox</button>
          </div>
        </div>

        {/* Verify result banner */}
        {verifyResult && (
          <div style={{
            marginBottom: 16, padding: '12px 16px', borderRadius: 8, fontSize: 13,
            display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap',
            background: verifyResult.disconnected > 0 ? 'rgba(239,68,68,0.06)' : 'rgba(16,185,129,0.06)',
            border: `1px solid ${verifyResult.disconnected > 0 ? 'rgba(239,68,68,0.25)' : 'rgba(16,185,129,0.25)'}`,
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, marginBottom: 4, color: verifyResult.disconnected > 0 ? '#dc2626' : '#065f46' }}>
                {verifyResult.disconnected > 0
                  ? `⚠ ${verifyResult.disconnected} inbox${verifyResult.disconnected !== 1 ? 'es' : ''} need reconnecting`
                  : `✅ All ${verifyResult.connected} Gmail inbox${verifyResult.connected !== 1 ? 'es' : ''} verified OK`}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {verifyResult.details.map(d => (
                  <span key={d.email} style={{
                    fontSize: 11, padding: '2px 10px', borderRadius: 20, fontFamily: 'monospace',
                    background: d.status === 'disconnected' ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)',
                    border: `1px solid ${d.status === 'disconnected' ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
                    color: d.status === 'disconnected' ? '#dc2626' : '#065f46',
                  }} title={d.reason}>
                    {d.status === 'disconnected' ? '🔴' : '🟢'} {d.email}
                    {d.reason && <span style={{ opacity: 0.7 }}> — {d.reason}</span>}
                  </span>
                ))}
              </div>
              {verifyResult.disconnected > 0 && (
                <div style={{ marginTop: 6, fontSize: 12, color: '#6b7280' }}>
                  Click the <strong>🔗 Reconnect Gmail</strong> button on each red inbox below to re-authorize.
                </div>
              )}
            </div>
            <button onClick={() => setVerifyResult(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: '#9ca3af', lineHeight: 1 }}>✕</button>
          </div>
        )}

        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          <>
            {/* ── LIST VIEW ────────────────────────────────────────────────── */}
            {viewMode === 'list' && (
              <div className="table-wrapper table-fit-screen" ref={fitTableRef}>
                <table>
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Client</th>
                      <th>Group</th>
                      <th>Team</th>
                      <th>Content</th>
                      <th>Provider</th>
                      <th>Connection</th>
                      <th>Connected</th>
                      <th>Status</th>
                      <th>Last Checked</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 ? (
                      <tr><td colSpan={11} className="text-center text-muted" style={{ padding: 32 }}>No inboxes found</td></tr>
                    ) : filtered.map(ix => {
                      const client = clients.find(c => c.id === ix.clientId)
                      const isConnected = ix.connectionStatus === 'connected' || ix.connectionStatus === 'demo_connected'
                      const connectedDate = isConnected ? formatDateDDMMYY(ix.connectedAt || ix.lastChecked || ix.createdAt) : null
                      return (
                        <tr key={ix.id}>
                          <td>
                            <span className="font-mono">{ix.email}</span>
                            {ix.isDemo && <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: 10 }}>DEMO</span>}
                          </td>
                          <td className="td-muted">{client?.name || '—'}</td>
                          <td className="td-muted">{ix.group?.name || '—'}</td>
                          <td className="td-muted">{ix.teamMember?.name || '—'}</td>
                          <td className="td-muted text-sm">
                            {ix.defaultMessageSet ? (
                              <span title={ix.defaultMessageSet.subject}>{ix.defaultMessageSet.name}</span>
                            ) : '—'}
                          </td>
                          <td className="td-muted" style={{ textTransform: 'capitalize' }}>{ix.provider}</td>
                          <td><span className={`badge ${statusClass(ix.connectionStatus)}`}>{statusLabel(ix.connectionStatus)}</span></td>
                          <td className="td-muted text-sm">{connectedDate || '—'}</td>
                          <td><span className={`badge ${ix.status === 'active' ? 'badge-success' : 'badge-muted'}`}>{ix.status}</span></td>
                          <td className="td-muted text-sm">{formatDateDDMMYY(ix.lastChecked) || 'Never'}</td>
                          <td>
                            <div className="flex gap-2">
                              <button className="btn btn-ghost btn-sm" onClick={() => setModal(ix)}>Edit</button>
                              {ix.connectionStatus === 'disconnected' && ix.provider === 'demo' && (
                                <button className="btn btn-success btn-sm" onClick={() => demoConnect(ix)}>Demo Connect</button>
                              )}
                              {ix.connectionStatus === 'disconnected' && ix.provider === 'gmail' && (
                                <a href={`/api/auth/gmail?inboxId=${ix.id}`} className="btn btn-sm"
                                  style={{ background: '#f97316', color: '#fff', border: 'none' }}>
                                  {ix.oauthTokenJson ? '⚠ Reconnect Gmail' : '🔗 Connect Gmail'}
                                </a>
                              )}
                              {ix.connectionStatus === 'connected' && ix.provider === 'gmail' && (
                                <>
                                  <span className="text-success text-sm">✓ Connected</span>
                                  <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444', fontSize: 12 }} onClick={() => disconnectInbox(ix)}>Disconnect</button>
                                </>
                              )}
                              {ix.connectionStatus === 'demo_connected' && (
                                <span className="text-success text-sm">✓ Demo Active</span>
                              )}
                              <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444', fontSize: 11 }} onClick={() => deleteInbox(ix)}>🗑 Delete</button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── CLIENT VIEW ───────────────────────────────────────────────── */}
            {viewMode === 'client' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {byClient.length === 0 && (
                  <div className="empty-state"><p>No inboxes found</p></div>
                )}
                {byClient.map(({ client, inboxes: cInboxes }) => {
                  const key = `client-${client.id}`
                  const isOpen = expandedSections.has(key)
                  const connected = cInboxes.filter(i => i.connectionStatus === 'connected' || i.connectionStatus === 'demo_connected').length
                  return (
                    <div key={key} style={{ border: '1.5px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                      <div
                        style={{
                          display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px',
                          background: isOpen ? 'linear-gradient(90deg, rgba(99,102,241,0.1), transparent)' : 'var(--bg-card)',
                          cursor: 'pointer', transition: 'background 0.2s',
                        }}
                        onClick={() => toggleSection(key)}
                      >
                        <div style={{
                          width: 44, height: 44, borderRadius: 12,
                          background: 'linear-gradient(135deg, var(--accent), #8b5cf6)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          color: '#fff', fontWeight: 800, fontSize: 18,
                        }}>
                          {client.name[0].toUpperCase()}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>{client.name}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {cInboxes.length} inbox{cInboxes.length !== 1 ? 'es' : ''} · {connected} connected
                          </div>
                        </div>
                        {/* Mini progress bar */}
                        <div style={{ width: 80, height: 5, borderRadius: 5, background: 'rgba(100,100,120,0.2)', overflow: 'hidden' }}>
                          <div style={{
                            width: `${cInboxes.length > 0 ? (connected / cInboxes.length) * 100 : 0}%`,
                            height: '100%', background: 'var(--success)', borderRadius: 5, transition: 'width 0.4s',
                          }} />
                        </div>
                        <span style={{ fontSize: 18, color: 'var(--text-secondary)', marginLeft: 8 }}>{isOpen ? '▲' : '▼'}</span>
                      </div>
                      {isOpen && (
                        <div style={{
                          padding: 16,
                          borderTop: '1px solid var(--border)',
                          background: 'rgba(0,0,0,0.03)',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                          gap: 12,
                        }}>
                          {cInboxes.map(ix => (
                            <InboxBoxCard key={ix.id} ix={ix} clients={clients} {...inboxActions(ix)} />
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {/* ── GROUP VIEW ────────────────────────────────────────────────── */}
            {viewMode === 'group' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {byGroup.length === 0 && (
                  <div className="empty-state"><p>No inboxes found</p></div>
                )}
                {byGroup.map(({ label, inboxes: gInboxes }) => {
                  const key = `group-${label}`
                  const isOpen = expandedSections.has(key)
                  const connected = gInboxes.filter(i => i.connectionStatus === 'connected' || i.connectionStatus === 'demo_connected').length
                  return (
                    <div key={key} style={{ border: '1.5px solid var(--border)', borderRadius: 14, overflow: 'hidden' }}>
                      <div
                        style={{
                          display: 'flex', alignItems: 'center', gap: 16, padding: '16px 20px',
                          background: isOpen ? 'rgba(139,92,246,0.08)' : 'var(--bg-card)',
                          cursor: 'pointer', transition: 'background 0.2s',
                        }}
                        onClick={() => toggleSection(key)}
                      >
                        <div style={{
                          width: 44, height: 44, borderRadius: 12,
                          background: 'linear-gradient(135deg, #8b5cf6, #6366f1)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 20,
                        }}>📦</div>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>{label}</div>
                          <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                            {gInboxes.length} inbox{gInboxes.length !== 1 ? 'es' : ''} · {connected} connected
                          </div>
                        </div>
                        <div style={{ width: 80, height: 5, borderRadius: 5, background: 'rgba(100,100,120,0.2)', overflow: 'hidden' }}>
                          <div style={{
                            width: `${gInboxes.length > 0 ? (connected / gInboxes.length) * 100 : 0}%`,
                            height: '100%', background: 'var(--success)', borderRadius: 5, transition: 'width 0.4s',
                          }} />
                        </div>
                        <span style={{ fontSize: 18, color: 'var(--text-secondary)', marginLeft: 8 }}>{isOpen ? '▲' : '▼'}</span>
                      </div>
                      {isOpen && (
                        <div style={{
                          padding: 16,
                          borderTop: '1px solid var(--border)',
                          background: 'rgba(0,0,0,0.03)',
                          display: 'grid',
                          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                          gap: 12,
                        }}>
                          {gInboxes.map(ix => (
                            <InboxBoxCard key={ix.id} ix={ix} clients={clients} {...inboxActions(ix)} />
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}

        <div className="info-box mt-4" style={{ marginTop: 16 }}>
          <strong>Demo Mode:</strong> Inboxes marked as &quot;Demo&quot; use the Demo Email Provider. No Gmail credentials are required.
          To connect a real Gmail account, set the inbox provider to &quot;Gmail OAuth&quot; and configure Google credentials in Settings.
        </div>
      </div>

      {modal !== false && (
        <InboxModal
          inbox={modal}
          clients={clients}
          teamMembers={teamMembers}
          messageSets={messageSets}
          onClose={() => setModal(false)}
          onSave={fetchAll}
        />
      )}
      {showBulkModal && (
        <BulkImportModal
          clients={clients}
          teamMembers={teamMembers}
          messageSets={messageSets}
          onClose={() => setShowBulkModal(false)}
          onSave={fetchAll}
        />
      )}
    </>
  )
}

export default function InboxesPage() {
  return (
    <Suspense fallback={<div className="page-header"><div className="page-title">Loading...</div></div>}>
      <InboxesContent />
    </Suspense>
  )
}
