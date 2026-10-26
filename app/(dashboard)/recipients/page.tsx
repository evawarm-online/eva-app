'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }
interface Recipient {
  id: string; email: string; name?: string; clientId?: string; groupLabel?: string
  status: string; lastReceived?: string; isDemo: boolean
  client?: { name: string }
}

// ─── Bulk Add Modal ────────────────────────────────────────────────────────────
function BulkAddModal({ clients, onClose, onSave }: { clients: Client[]; onClose: () => void; onSave: () => void }) {
  const { toast } = useToast()
  const [raw, setRaw] = useState('')
  const [clientId, setClientId] = useState('')
  const [groupLabel, setGroupLabel] = useState('')
  const [saving, setSaving] = useState(false)
  const [format, setFormat] = useState<'email' | 'csv'>('email')

  const parsed = useMemo(() => {
    return raw.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const parts = line.split(',').map(p => p.trim())
      return { email: parts[0] || '', name: parts[1] || '' }
    })
  }, [raw])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!parsed.length) { toast('No entries entered', 'error'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/recipients/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: parsed,
          clientId: clientId || null,
          groupLabel: groupLabel || null,
        }),
      })
      const data = await res.json()
      toast(`Created: ${data.created}, Skipped: ${data.skipped}, Invalid: ${data.invalid?.length || 0}`, 'success')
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
      <div className="modal" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Bulk Add Recipients</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">

            {/* Format selector */}
            <div className="form-group">
              <label className="form-label">Input Format</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button"
                  className={`btn btn-sm ${format === 'email' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFormat('email')}>Email only</button>
                <button type="button"
                  className={`btn btn-sm ${format === 'csv' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFormat('csv')}>Email, Name (CSV)</button>
              </div>
            </div>

            {/* Textarea */}
            <div className="form-group">
              <label className="form-label">
                {format === 'csv'
                  ? 'One entry per line: email, name'
                  : 'Email Addresses (one per line) *'}
              </label>
              <textarea
                className="form-textarea" required rows={8}
                value={raw} onChange={e => setRaw(e.target.value)}
                placeholder={format === 'csv'
                  ? 'test01@example.com, John Smith\ntest02@example.com, Jane Doe'
                  : 'test01@example.com\ntest02@example.com\ntest03@example.com'}
              />
              <p className="text-muted text-sm mt-2">
                {parsed.length} entr{parsed.length !== 1 ? 'ies' : 'y'} entered
                {format === 'csv' && parsed.some(p => p.name) && (
                  <> · <span style={{ color: 'var(--color-success)' }}>
                    {parsed.filter(p => p.name).length} with names
                  </span></>
                )}
              </p>
            </div>

            {/* Preview */}
            {parsed.length > 0 && format === 'csv' && (
              <div style={{
                background: 'var(--color-surface-alt, var(--color-surface))',
                borderRadius: 8, padding: '10px 14px', marginBottom: 8,
                fontSize: 12, maxHeight: 120, overflowY: 'auto',
                border: '1px solid var(--color-border)',
              }}>
                <div style={{ fontWeight: 600, marginBottom: 4, color: 'var(--color-muted)' }}>Preview</div>
                {parsed.slice(0, 6).map((p, i) => (
                  <div key={i} style={{ display: 'flex', gap: 12, padding: '2px 0' }}>
                    <span style={{ fontFamily: 'monospace', minWidth: 180 }}>{p.email || '—'}</span>
                    <span style={{ color: 'var(--color-muted)' }}>{p.name || <em>no name</em>}</span>
                  </div>
                ))}
                {parsed.length > 6 && <div style={{ color: 'var(--color-muted)', marginTop: 4 }}>…and {parsed.length - 6} more</div>}
              </div>
            )}

            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Assign to Client (optional)</label>
                <select className="form-select" value={clientId} onChange={e => setClientId(e.target.value)}>
                  <option value="">No client</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Group Label (optional)</label>
                <input className="form-input" value={groupLabel} onChange={e => setGroupLabel(e.target.value)} placeholder="Group A" />
              </div>
            </div>

            <div style={{
              background: 'var(--color-info-bg, rgba(59,130,246,0.08))',
              border: '1px solid var(--color-info-border, rgba(59,130,246,0.2))',
              borderRadius: 8, padding: '10px 14px', fontSize: 12, color: 'var(--color-muted)',
            }}>
              💡 <strong>Tip:</strong> Use <code>{'{{name}}'}</code> in your message templates and it will be replaced with each recipient&apos;s name when sending.
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Adding...' : `Add ${parsed.length || ''} Recipient${parsed.length !== 1 ? 's' : ''}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Add Single Recipient Modal ────────────────────────────────────────────────
function AddRecipientModal({ clients, onClose, onSave }: { clients: Client[]; onClose: () => void; onSave: () => void }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ email: '', name: '', clientId: '', groupLabel: '' })
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch('/api/recipients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, clientId: form.clientId || null }),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error, 'error'); return }
      toast('Recipient added', 'success')
      onSave(); onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Add Recipient</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Email *</label>
              <input className="form-input" required type="email" value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })} placeholder="test@example.com" />
            </div>
            <div className="form-group">
              <label className="form-label">Name</label>
              <input className="form-input" value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Test Inbox 01" />
              <p className="text-muted text-sm mt-2">
                Used as <code>{'{{name}}'}</code> variable in message templates
              </p>
            </div>
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Client</label>
                <select className="form-select" value={form.clientId}
                  onChange={e => setForm({ ...form, clientId: e.target.value })}>
                  <option value="">No client</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Group Label</label>
                <input className="form-input" value={form.groupLabel}
                  onChange={e => setForm({ ...form, groupLabel: e.target.value })} placeholder="Group 1" />
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Add Recipient'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─── Recipient Card (Box View) ─────────────────────────────────────────────────
function RecipientCard({ r, onToggle, onDelete }: {
  r: Recipient; onToggle: () => void; onDelete: () => void
}) {
  const initials = r.name
    ? r.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
    : r.email.slice(0, 2).toUpperCase()

  return (
    <div style={{
      background: 'var(--color-surface)',
      border: '1px solid var(--color-border)',
      borderRadius: 12,
      padding: '18px 18px 14px',
      display: 'flex',
      flexDirection: 'column',
      gap: 10,
      transition: 'box-shadow 0.2s, border-color 0.2s',
      cursor: 'default',
    }}
      onMouseEnter={e => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = '0 4px 16px rgba(0,0,0,0.12)'
        ;(e.currentTarget as HTMLDivElement).style.borderColor = 'var(--color-primary)'
      }}
      onMouseLeave={e => {
        (e.currentTarget as HTMLDivElement).style.boxShadow = 'none'
        ;(e.currentTarget as HTMLDivElement).style.borderColor = 'var(--color-border)'
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div style={{
          width: 40, height: 40, borderRadius: '50%',
          background: 'linear-gradient(135deg, var(--color-primary), var(--color-accent, #8b5cf6))',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#fff', fontWeight: 700, fontSize: 14, flexShrink: 0,
        }}>
          {initials}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {r.name || <span style={{ color: 'var(--color-muted)', fontWeight: 400 }}>No name</span>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--color-muted)', fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {r.email}
          </div>
        </div>
        <span className={`badge ${r.status === 'active' ? 'badge-success' : 'badge-muted'}`} style={{ flexShrink: 0 }}>
          {r.status}
        </span>
      </div>

      {/* Tags row */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {r.client?.name && (
          <span style={{
            fontSize: 11, padding: '2px 8px', borderRadius: 20,
            background: 'var(--color-primary-subtle, rgba(99,102,241,0.1))',
            color: 'var(--color-primary)',
          }}>👤 {r.client.name}</span>
        )}
        {r.groupLabel && (
          <span style={{
            fontSize: 11, padding: '2px 8px', borderRadius: 20,
            background: 'var(--color-accent-subtle, rgba(139,92,246,0.1))',
            color: 'var(--color-accent, #8b5cf6)',
          }}>🏷 {r.groupLabel}</span>
        )}
        {r.isDemo && <span className="badge badge-warning" style={{ fontSize: 10 }}>DEMO</span>}
      </div>

      {/* Footer */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4, borderTop: '1px solid var(--color-border)' }}>
        <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
          {r.lastReceived ? `Last: ${new Date(r.lastReceived).toLocaleDateString()}` : 'Never received'}
        </span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn btn-ghost btn-sm" onClick={onToggle} style={{ fontSize: 11 }}>
            {r.status === 'active' ? 'Deactivate' : 'Activate'}
          </button>
          <button className="btn btn-danger btn-sm" onClick={onDelete} style={{ fontSize: 11 }}>Delete</button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Page ─────────────────────────────────────────────────────────────────
export default function RecipientsPage() {
  const { toast } = useToast()
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'add' | 'bulk' | false>(false)
  const [viewMode, setViewMode] = useState<'list' | 'card' | 'group'>('list')
  const [search, setSearch] = useState('')
  const [filterGroup, setFilterGroup] = useState('')
  const [filterStatus, setFilterStatus] = useState('')

  const fetchAll = useCallback(async () => {
    const [r, c] = await Promise.all([
      fetch('/api/recipients').then(x => x.json()),
      fetch('/api/clients').then(x => x.json()),
    ])
    setRecipients(Array.isArray(r) ? r : [])
    setClients(Array.isArray(c) ? c : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const toggleStatus = async (r: Recipient) => {
    const newStatus = r.status === 'active' ? 'inactive' : 'active'
    await fetch(`/api/recipients/${r.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
    toast(`Recipient ${newStatus}`, 'success')
    fetchAll()
  }

  const deleteRecipient = async (r: Recipient) => {
    if (!confirm(`Delete ${r.email}? All scheduled emails for this recipient will also be deleted.`)) return
    try {
      const res = await fetch(`/api/recipients/${r.id}`, { method: 'DELETE' })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Delete failed', 'error'); return }
      toast(`${r.email} deleted`, 'success')
      fetchAll()
    } catch { toast('Network error — could not delete', 'error') }
  }

  // All unique group labels for filter dropdown
  const allGroups = useMemo(() =>
    [...new Set(recipients.map(r => r.groupLabel).filter(Boolean))] as string[]
  , [recipients])

  // Filtered recipients
  const filtered = useMemo(() => {
    let list = recipients
    if (search) {
      const q = search.toLowerCase()
      list = list.filter(r =>
        r.email.toLowerCase().includes(q) ||
        (r.name || '').toLowerCase().includes(q) ||
        (r.groupLabel || '').toLowerCase().includes(q)
      )
    }
    if (filterGroup) list = list.filter(r => r.groupLabel === filterGroup)
    if (filterStatus) list = list.filter(r => r.status === filterStatus)
    return list
  }, [recipients, search, filterGroup, filterStatus])

  // Grouped map (for group view)
  const grouped = useMemo(() => {
    const map: Record<string, Recipient[]> = {}
    for (const r of filtered) {
      const key = r.groupLabel || '(No Group)'
      if (!map[key]) map[key] = []
      map[key].push(r)
    }
    return map
  }, [filtered])

  const viewBtns = [
    { key: 'list', label: '☰ List' },
    { key: 'card', label: '⊞ Cards' },
    { key: 'group', label: '🗂 Groups' },
  ] as const

  return (
    <>
      {/* Page header */}
      <div className="page-header">
        <h1 className="page-title">Recipients</h1>
        <p className="page-subtitle">
          Manage recipient email addresses · Use <code>{'{{name}}'}</code> and <code>{'{{email}}'}</code> in message templates
        </p>
      </div>

      <div className="page-body">
        {/* Toolbar */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          {/* Search */}
          <input
            className="form-input"
            style={{ maxWidth: 220, marginBottom: 0 }}
            placeholder="Search email or name…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          {/* Group filter */}
          <select className="form-select" style={{ maxWidth: 160, marginBottom: 0 }}
            value={filterGroup} onChange={e => setFilterGroup(e.target.value)}>
            <option value="">All groups</option>
            {allGroups.map(g => <option key={g} value={g}>{g}</option>)}
          </select>

          {/* Status filter */}
          <select className="form-select" style={{ maxWidth: 140, marginBottom: 0 }}
            value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>

          {/* Spacer */}
          <div style={{ flex: 1 }} />

          {/* View mode toggle */}
          <div style={{ display: 'flex', gap: 2, background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 8, padding: 3 }}>
            {viewBtns.map(v => (
              <button key={v.key}
                onClick={() => setViewMode(v.key)}
                style={{
                  padding: '5px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                  background: viewMode === v.key ? 'var(--color-primary)' : 'transparent',
                  color: viewMode === v.key ? '#fff' : 'var(--color-muted)',
                  transition: 'all 0.15s',
                }}>
                {v.label}
              </button>
            ))}
          </div>

          {/* Add buttons */}
          <button className="btn btn-secondary" onClick={() => setModal('bulk')}>⬆ Bulk Add</button>
          <button className="btn btn-primary" onClick={() => setModal('add')}>+ Add Recipient</button>
        </div>

        {/* Count row */}
        <div style={{ marginBottom: 12, fontSize: 13, color: 'var(--color-muted)' }}>
          Showing <strong>{filtered.length}</strong> of <strong>{recipients.length}</strong> recipient{recipients.length !== 1 ? 's' : ''}
        </div>

        {loading ? (
          <div className="empty-state"><div className="spinner" /></div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <p>No recipients found{search || filterGroup || filterStatus ? ' — try clearing filters' : ''}</p>
          </div>
        ) : (
          <>
            {/* ── LIST VIEW ───────────────────────────────────────────────── */}
            {viewMode === 'list' && (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Name</th>
                      <th>Client</th>
                      <th>Group</th>
                      <th>Status</th>
                      <th>Last Received</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(r => (
                      <tr key={r.id}>
                        <td>
                          <span className="font-mono">{r.email}</span>
                          {r.isDemo && <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: 10 }}>DEMO</span>}
                        </td>
                        <td className="td-muted">{r.name || '—'}</td>
                        <td className="td-muted">{r.client?.name || '—'}</td>
                        <td className="td-muted">{r.groupLabel || '—'}</td>
                        <td><span className={`badge ${r.status === 'active' ? 'badge-success' : 'badge-muted'}`}>{r.status}</span></td>
                        <td className="td-muted text-sm">{r.lastReceived ? new Date(r.lastReceived).toLocaleDateString() : 'Never'}</td>
                        <td>
                          <div className="flex gap-2">
                            <button className="btn btn-ghost btn-sm" onClick={() => toggleStatus(r)}>
                              {r.status === 'active' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => deleteRecipient(r)}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── CARD VIEW ───────────────────────────────────────────────── */}
            {viewMode === 'card' && (
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                gap: 16,
              }}>
                {filtered.map(r => (
                  <RecipientCard key={r.id} r={r}
                    onToggle={() => toggleStatus(r)}
                    onDelete={() => deleteRecipient(r)}
                  />
                ))}
              </div>
            )}

            {/* ── GROUP VIEW ──────────────────────────────────────────────── */}
            {viewMode === 'group' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                {Object.entries(grouped).sort(([a], [b]) => a.localeCompare(b)).map(([group, members]) => (
                  <div key={group}>
                    {/* Group header */}
                    <div style={{
                      display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12,
                      paddingBottom: 8, borderBottom: '2px solid var(--color-primary)',
                    }}>
                      <span style={{ fontSize: 15, fontWeight: 700 }}>🏷 {group}</span>
                      <span style={{
                        fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20,
                        background: 'var(--color-primary)', color: '#fff',
                      }}>{members.length} recipient{members.length !== 1 ? 's' : ''}</span>
                      <span style={{ fontSize: 12, color: 'var(--color-muted)' }}>
                        · {members.filter(m => m.status === 'active').length} active
                      </span>
                    </div>

                    {/* Cards for this group */}
                    <div style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
                      gap: 12,
                    }}>
                      {members.map(r => (
                        <RecipientCard key={r.id} r={r}
                          onToggle={() => toggleStatus(r)}
                          onDelete={() => deleteRecipient(r)}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {modal === 'add' && <AddRecipientModal clients={clients} onClose={() => setModal(false)} onSave={fetchAll} />}
      {modal === 'bulk' && <BulkAddModal clients={clients} onClose={() => setModal(false)} onSave={fetchAll} />}
    </>
  )
}
