'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

interface Client { id: string; name: string }
interface Group { id: string; name: string; clientId: string; client: { name: string }; _count: { inboxes: number } }
interface Inbox { id: string; email: string; clientId: string; groupId?: string; provider: string; connectionStatus: string; status: string; isDemo: boolean; lastChecked?: string; oauthTokenJson?: string | null; group?: { name: string } }

function InboxModal({ inbox, clients, groups, onClose, onSave }: {
  inbox: Partial<Inbox> | null
  clients: Client[]
  groups: Group[]
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const [form, setForm] = useState({
    email: inbox?.email || '',
    clientId: inbox?.clientId || '',
    groupId: inbox?.groupId || '',
    provider: inbox?.provider || 'demo',
    isDemo: inbox?.isDemo ?? true,
  })
  const [saving, setSaving] = useState(false)

  const filteredGroups = groups.filter(g => g.clientId === form.clientId)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(inbox?.id ? `/api/inboxes/${inbox.id}` : '/api/inboxes', {
        method: inbox?.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, groupId: form.groupId || null }),
      })
      if (!res.ok) {
        const err = await res.json()
        toast(err.error || 'Save failed', 'error')
        return
      }
      // For new Gmail inboxes, immediately redirect to OAuth — no extra click needed
      if (!inbox?.id && form.provider === 'gmail') {
        const data = await res.json()
        toast('Redirecting to Google for authorization...', 'success')
        window.location.href = `/api/auth/gmail?inboxId=${data.id}`
        return
      }
      toast(inbox?.id ? 'Inbox updated' : 'Inbox added', 'success')
      onSave()
      onClose()
    } catch {
      toast('Network error', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{inbox?.id ? 'Edit Inbox' : 'Add Inbox'}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input className="form-input" required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="sender@gmail.com" disabled={!!inbox?.id} />
            </div>
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Client *</label>
                <select className="form-select" required value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value, groupId: '' })}>
                  <option value="">Select client...</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Group</label>
                <select className="form-select" value={form.groupId} onChange={e => setForm({ ...form, groupId: e.target.value })}>
                  <option value="">No group</option>
                  {filteredGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </div>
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
            {form.provider === 'demo' && (
              <div className="info-box">Demo inboxes are automatically marked as connected. No credentials needed.</div>
            )}
            {form.provider === 'gmail' && !inbox?.id && (
              <div className="info-box" style={{ borderColor: '#3b82f6', background: 'rgba(59,130,246,0.08)' }}>
                🔐 After saving, you&apos;ll be redirected to Google to authorize this inbox instantly.
              </div>
            )}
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

function InboxesContent() {
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const [inboxes, setInboxes] = useState<Inbox[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<Partial<Inbox> | null | false>(false)
  const [filterClient, setFilterClient] = useState('')

  useEffect(() => {
    const success = searchParams.get('success')
    const error = searchParams.get('error')
    if (success) toast(success, 'success')
    if (error) toast(error, 'error')
  }, [searchParams, toast])

  const fetchAll = useCallback(async () => {
    const [ix, cl, gr] = await Promise.all([
      fetch('/api/inboxes').then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
      fetch('/api/groups').then(r => r.json()),
    ])
    setInboxes(Array.isArray(ix) ? ix : [])
    setClients(Array.isArray(cl) ? cl : [])
    setGroups(Array.isArray(gr) ? gr : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const demoConnect = async (inbox: Inbox) => {
    await fetch(`/api/inboxes/${inbox.id}/connect`, { method: 'POST' })
    toast('Demo connected', 'success')
    fetchAll()
  }

  const disconnectInbox = async (inbox: Inbox) => {
    if (!confirm(`Disconnect Gmail for ${inbox.email}? You will need to reconnect to send emails.`)) return
    await fetch(`/api/inboxes/${inbox.id}/disconnect`, { method: 'POST' })
    toast('Gmail disconnected', 'success')
    fetchAll()
  }

  const filtered = filterClient ? inboxes.filter(i => i.clientId === filterClient) : inboxes

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Inboxes</h1>
        <p className="page-subtitle">Manage sender Gmail accounts and demo inboxes</p>
      </div>
      <div className="page-body">
        <div className="filters-bar">
          <select className="form-select" value={filterClient} onChange={e => setFilterClient(e.target.value)}>
            <option value="">All clients</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn btn-primary" onClick={() => setModal({})}>+ Add Inbox</button>
        </div>

        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Client</th>
                  <th>Group</th>
                  <th>Provider</th>
                  <th>Connection</th>
                  <th>Status</th>
                  <th>Last Checked</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={8} className="text-center text-muted" style={{ padding: 32 }}>No inboxes found</td></tr>
                ) : filtered.map(ix => {
                  const client = clients.find(c => c.id === ix.clientId)
                  return (
                    <tr key={ix.id}>
                      <td>
                        <span className="font-mono">{ix.email}</span>
                        {ix.isDemo && <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: 10 }}>DEMO</span>}
                      </td>
                      <td className="td-muted">{client?.name || '—'}</td>
                      <td className="td-muted">{ix.group?.name || '—'}</td>
                      <td className="td-muted" style={{ textTransform: 'capitalize' }}>{ix.provider}</td>
                      <td><span className={`badge ${statusClass(ix.connectionStatus)}`}>{statusLabel(ix.connectionStatus)}</span></td>
                      <td><span className={`badge ${ix.status === 'active' ? 'badge-success' : 'badge-muted'}`}>{ix.status}</span></td>
                      <td className="td-muted text-sm">{ix.lastChecked ? new Date(ix.lastChecked).toLocaleDateString() : 'Never'}</td>
                      <td>
                        <div className="flex gap-2">
                          <button className="btn btn-ghost btn-sm" onClick={() => setModal(ix)}>Edit</button>
                          {ix.connectionStatus === 'disconnected' && ix.provider === 'demo' && (
                            <button className="btn btn-success btn-sm" onClick={() => demoConnect(ix)}>Demo Connect</button>
                          )}
                          {ix.connectionStatus === 'disconnected' && ix.provider === 'gmail' && (
                            <a
                              href={`/api/auth/gmail?inboxId=${ix.id}`}
                              className="btn btn-sm"
                              style={{ background: '#f97316', color: '#fff', border: 'none' }}
                            >
                              {ix.oauthTokenJson === null && ix.lastChecked ? '⚠ Reconnect Gmail' : '🔗 Connect Gmail'}
                            </a>
                          )}
                          {ix.connectionStatus === 'connected' && ix.provider === 'gmail' && (
                            <>
                              <span className="text-success text-sm">✓ Connected</span>
                              <button
                                className="btn btn-ghost btn-sm"
                                style={{ color: '#ef4444', fontSize: 12 }}
                                onClick={() => disconnectInbox(ix)}
                              >
                                Disconnect
                              </button>
                            </>
                          )}
                          {ix.connectionStatus === 'demo_connected' && (
                            <span className="text-success text-sm">✓ Demo Active</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="info-box mt-4" style={{ marginTop: 16 }}>
          <strong>Demo Mode:</strong> Inboxes marked as &quot;Demo&quot; use the Demo Email Provider. No Gmail credentials are required.
          To connect a real Gmail account, set the inbox provider to &quot;Gmail OAuth&quot; and configure Google credentials in Settings.
        </div>
      </div>
      {modal !== false && (
        <InboxModal inbox={modal} clients={clients} groups={groups} onClose={() => setModal(false)} onSave={fetchAll} />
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
