'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }
interface InboxOption { id: string; email: string; clientId: string; connectionStatus: string }
interface Group {
  id: string; name: string; clientId: string
  client: { name: string }
  _count: { inboxes: number }
  inboxes?: { id: string; email: string; status: string; connectionStatus: string; isDemo: boolean }[]
}

function CreateGroupModal({ clients, inboxes, onClose, onSave }: { clients: Client[]; inboxes: InboxOption[]; onClose: () => void; onSave: () => void }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ name: '', clientId: '' })
  const [saving, setSaving] = useState(false)
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>([])
  const [inboxSearch, setInboxSearch] = useState('')

  const clientInboxes = inboxes.filter(i => i.clientId === form.clientId)
  const filteredClientInboxes = inboxSearch
    ? clientInboxes.filter(i => i.email.toLowerCase().includes(inboxSearch.toLowerCase()))
    : clientInboxes

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.clientId) { toast('Name and client are required', 'error'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Failed to create group', 'error'); return }
      const group = await res.json()
      // Assign selected inboxes to this group
      if (selectedInboxIds.length > 0) {
        await Promise.all(selectedInboxIds.map(inboxId =>
          fetch(`/api/inboxes/${inboxId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ groupId: group.id }),
          })
        ))
      }
      toast(`Group created${selectedInboxIds.length > 0 ? ` with ${selectedInboxIds.length} inbox${selectedInboxIds.length !== 1 ? 'es' : ''}` : ''}`, 'success')
      onSave()
      onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Create Group</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Client *</label>
              <select className="form-select" required value={form.clientId}
                onChange={e => { setForm({ ...form, clientId: e.target.value }); setSelectedInboxIds([]); setInboxSearch('') }}>
                <option value="">Select client...</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Group Name *</label>
              <input
                className="form-input"
                required
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Batch A, Wave 1, Group B..."
              />
            </div>
            {form.clientId && (
              <div className="form-group">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                  <label className="form-label" style={{ marginBottom: 0 }}>Assign Inboxes (optional)</label>
                  {clientInboxes.length > 0 && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() =>
                      setSelectedInboxIds(selectedInboxIds.length === filteredClientInboxes.length ? [] : filteredClientInboxes.map(i => i.id))}>
                      {selectedInboxIds.length === filteredClientInboxes.length ? 'Deselect All' : 'Select All'}
                    </button>
                  )}
                </div>
                {clientInboxes.length === 0 ? (
                  <div className="info-box">No inboxes found for this client. Add inboxes first.</div>
                ) : (
                  <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                    <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--bg-card, #fff)', zIndex: 1 }}>
                      <input
                        className="form-input"
                        style={{ marginBottom: 0, fontSize: 12, padding: '5px 10px' }}
                        placeholder="Search inboxes..."
                        value={inboxSearch}
                        onChange={e => setInboxSearch(e.target.value)}
                      />
                    </div>
                    {filteredClientInboxes.length === 0 ? (
                      <div style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)' }}>No inboxes match your search.</div>
                    ) : filteredClientInboxes.map(ix => (
                      <label key={ix.id} style={{
                        display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px',
                        borderBottom: '1px solid var(--border)', cursor: 'pointer',
                        background: selectedInboxIds.includes(ix.id) ? 'rgba(99,102,241,0.05)' : 'transparent',
                      }}>
                        <input type="checkbox" checked={selectedInboxIds.includes(ix.id)}
                          onChange={() => setSelectedInboxIds(prev =>
                            prev.includes(ix.id) ? prev.filter(x => x !== ix.id) : [...prev, ix.id]
                          )} />
                        <span style={{ flex: 1, fontSize: 13, fontFamily: 'monospace' }}>{ix.email}</span>
                        <span className={`badge badge-sm ${['connected','demo_connected'].includes(ix.connectionStatus) ? 'badge-success' : 'badge-muted'}`} style={{ fontSize: 10 }}>
                          {ix.connectionStatus === 'demo_connected' ? 'Demo' : ix.connectionStatus}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                {selectedInboxIds.length > 0 && (
                  <p className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>{selectedInboxIds.length} inbox{selectedInboxIds.length !== 1 ? 'es' : ''} will be assigned to this group</p>
                )}
              </div>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create Group'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Edit Group Modal ────────────────────────────────────────────────────────────
function EditGroupModal({ group, inboxes, onClose, onSave }: { group: Group; inboxes: InboxOption[]; onClose: () => void; onSave: () => void }) {
  const { toast } = useToast()
  const [name, setName] = useState(group.name)
  const [saving, setSaving] = useState(false)
  const [inboxSearch, setInboxSearch] = useState('')
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>(
    inboxes.filter(i => i.clientId === group.clientId && (group.inboxes || []).some(gi => gi.id === i.id)).map(i => i.id)
  )

  const clientInboxes = inboxes.filter(i => i.clientId === group.clientId)
  const filteredClientInboxes = inboxSearch
    ? clientInboxes.filter(i => i.email.toLowerCase().includes(inboxSearch.toLowerCase()))
    : clientInboxes

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { toast('Group name is required', 'error'); return }
    setSaving(true)
    try {
      // 1. Update group name
      const res = await fetch(`/api/groups/${group.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() }),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Save failed', 'error'); return }

      // 2. Remove inboxes that were deselected (set groupId = null)
      const prevIds = (group.inboxes || []).map(i => i.id)
      const toRemove = prevIds.filter(id => !selectedInboxIds.includes(id))
      const toAdd = selectedInboxIds.filter(id => !prevIds.includes(id))

      await Promise.all([
        ...toRemove.map(id => fetch(`/api/inboxes/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupId: null }) })),
        ...toAdd.map(id => fetch(`/api/inboxes/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupId: group.id }) })),
      ])

      toast('Group updated', 'success')
      onSave()
      onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">✏️ Edit Group</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Client</label>
              <div className="form-input" style={{ background: 'var(--surface)', color: 'var(--text-muted)', cursor: 'not-allowed' }}>{group.client.name}</div>
            </div>
            <div className="form-group">
              <label className="form-label">Group Name *</label>
              <input className="form-input" required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Batch A, Wave 1..." />
            </div>
            <div className="form-group">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Assigned Inboxes</label>
                {clientInboxes.length > 0 && (
                  <button type="button" className="btn btn-ghost btn-sm"
                    onClick={() => setSelectedInboxIds(selectedInboxIds.length === filteredClientInboxes.length ? [] : filteredClientInboxes.map(i => i.id))}>
                    {selectedInboxIds.length === filteredClientInboxes.length ? 'Deselect All' : 'Select All'}
                  </button>
                )}
              </div>
              {clientInboxes.length === 0 ? (
                <div className="info-box">No inboxes found for this client.</div>
              ) : (
                <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
                  <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--bg-card, #fff)', zIndex: 1 }}>
                    <input className="form-input" style={{ marginBottom: 0, fontSize: 12, padding: '5px 10px' }}
                      placeholder="Search inboxes..." value={inboxSearch} onChange={e => setInboxSearch(e.target.value)} />
                  </div>
                  {filteredClientInboxes.length === 0 ? (
                    <div style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-muted)' }}>No inboxes match.</div>
                  ) : filteredClientInboxes.map(ix => (
                    <label key={ix.id} style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px',
                      borderBottom: '1px solid var(--border)', cursor: 'pointer',
                      background: selectedInboxIds.includes(ix.id) ? 'rgba(99,102,241,0.05)' : 'transparent',
                    }}>
                      <input type="checkbox" checked={selectedInboxIds.includes(ix.id)}
                        onChange={() => setSelectedInboxIds(prev =>
                          prev.includes(ix.id) ? prev.filter(x => x !== ix.id) : [...prev, ix.id]
                        )} />
                      <span style={{ flex: 1, fontSize: 13, fontFamily: 'monospace' }}>{ix.email}</span>
                      <span className={`badge badge-sm ${['connected','demo_connected'].includes(ix.connectionStatus) ? 'badge-success' : 'badge-muted'}`} style={{ fontSize: 10 }}>
                        {ix.connectionStatus === 'demo_connected' ? 'Demo' : ix.connectionStatus}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {selectedInboxIds.length > 0 && (
                <p className="text-muted" style={{ fontSize: 11, marginTop: 4 }}>{selectedInboxIds.length} inbox{selectedInboxIds.length !== 1 ? 'es' : ''} assigned</p>
              )}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Group Box Card ─────────────────────────────────────────────────────────────
function GroupBoxCard({ g, expanded, onToggleExpand, onEdit, onDelete }: {
  g: Group
  expanded: boolean
  onToggleExpand: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const inboxCount = g._count.inboxes
  const inboxes = g.inboxes || []
  const activeCount = inboxes.filter(i => i.connectionStatus === 'connected' || i.connectionStatus === 'demo_connected').length

  return (
    <div style={{
      background: 'var(--color-surface, var(--bg-card))',
      border: '1.5px solid var(--color-border, var(--border))',
      borderRadius: 14,
      overflow: 'hidden',
      transition: 'box-shadow 0.2s, border-color 0.2s',
      boxShadow: expanded ? '0 6px 24px rgba(99,102,241,0.15)' : '0 2px 8px rgba(0,0,0,0.08)',
      borderColor: expanded ? 'var(--accent)' : undefined,
    }}>
      {/* Card Header */}
      <div style={{
        padding: '18px 20px',
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        cursor: 'pointer',
        background: expanded ? 'rgba(99,102,241,0.06)' : 'transparent',
        transition: 'background 0.2s',
      }} onClick={onToggleExpand}>
        {/* Icon */}
        <div style={{
          width: 46, height: 46, borderRadius: 12,
          background: 'linear-gradient(135deg, var(--accent), #8b5cf6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, flexShrink: 0,
        }}>
          📦
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 3 }}>{g.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary, var(--color-muted))' }}>
            👤 {g.client.name}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
          <span style={{
            fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 20,
            background: inboxCount > 0 ? 'rgba(34,197,94,0.15)' : 'rgba(100,100,120,0.15)',
            color: inboxCount > 0 ? 'var(--success)' : 'var(--text-secondary)',
            border: `1px solid ${inboxCount > 0 ? 'rgba(34,197,94,0.3)' : 'rgba(100,100,120,0.2)'}`,
          }}>
            {inboxCount} inbox{inboxCount !== 1 ? 'es' : ''}
          </span>
          <span style={{ fontSize: 10, color: 'var(--text-secondary)', fontWeight: 500 }}>
            {expanded ? '▲ Hide inboxes' : '▼ View inboxes'}
          </span>
        </div>
      </div>

      {/* Expanded inbox list */}
      {expanded && (
        <div style={{
          borderTop: '1px solid var(--color-border, var(--border))',
          background: 'rgba(0,0,0,0.04)',
        }}>
          {inboxes.length === 0 ? (
            <div style={{ padding: '16px 20px', color: 'var(--text-secondary)', fontSize: 13, textAlign: 'center' }}>
              No inboxes assigned to this group yet
            </div>
          ) : (
            <div style={{ padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {/* Active count bar */}
              <div style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '6px 8px 10px',
                fontSize: 12, color: 'var(--text-secondary)',
              }}>
                <span>{activeCount} connected · {inboxCount - activeCount} disconnected</span>
                <div style={{
                  width: 120, height: 4, borderRadius: 4,
                  background: 'rgba(100,100,120,0.2)',
                  overflow: 'hidden',
                }}>
                  <div style={{
                    width: `${inboxCount > 0 ? (activeCount / inboxCount) * 100 : 0}%`,
                    height: '100%',
                    background: 'var(--success)',
                    borderRadius: 4,
                    transition: 'width 0.4s',
                  }} />
                </div>
              </div>
              {inboxes.map(inbox => (
                <div key={inbox.id} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 12px', borderRadius: 8,
                  background: 'var(--color-surface, var(--bg-card))',
                  border: '1px solid var(--color-border, var(--border))',
                }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
                    background: (inbox.connectionStatus === 'connected' || inbox.connectionStatus === 'demo_connected')
                      ? 'var(--success)' : 'var(--danger)',
                  }} />
                  <span style={{ fontFamily: 'monospace', fontSize: 13, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {inbox.email}
                  </span>
                  {inbox.isDemo && (
                    <span style={{
                      fontSize: 10, padding: '1px 6px', borderRadius: 10,
                      background: 'rgba(245,158,11,0.15)', color: 'var(--warning)',
                      border: '1px solid rgba(245,158,11,0.3)', fontWeight: 600,
                    }}>DEMO</span>
                  )}
                  <span style={{
                    fontSize: 10, padding: '1px 8px', borderRadius: 10, fontWeight: 600,
                    background: inbox.status === 'active' ? 'rgba(34,197,94,0.12)' : 'rgba(100,100,120,0.15)',
                    color: inbox.status === 'active' ? 'var(--success)' : 'var(--text-secondary)',
                  }}>{inbox.status}</span>
                </div>
              ))}
            </div>
          )}
          <div style={{ padding: '10px 20px 14px', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn btn-secondary btn-sm" onClick={e => { e.stopPropagation(); onEdit() }}>✏ Edit</button>
            <button className="btn btn-danger btn-sm" onClick={onDelete}>Delete Group</button>
          </div>
        </div>
      )}

      {/* Non-expanded footer */}
      {!expanded && (
        <div style={{
          padding: '10px 20px',
          borderTop: '1px solid var(--color-border, var(--border))',
          display: 'flex', justifyContent: 'flex-end', gap: 8,
        }}>
          <button className="btn btn-secondary btn-sm" onClick={e => { e.stopPropagation(); onEdit() }}>✏ Edit</button>
          <button className="btn btn-danger btn-sm" onClick={e => { e.stopPropagation(); onDelete() }}>Delete</button>
        </div>
      )}
    </div>
  )
}

export default function GroupsPage() {
  const { toast } = useToast()
  const [groups, setGroups] = useState<Group[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [inboxes, setInboxes] = useState<InboxOption[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [editGroupData, setEditGroupData] = useState<Group | null>(null)
  const [filterClient, setFilterClient] = useState('')
  const [viewMode, setViewMode] = useState<'list' | 'group' | 'box'>('box')
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [expandedClientGroups, setExpandedClientGroups] = useState<Set<string>>(new Set())

  const fetchAll = useCallback(async () => {
    const [gr, cl, ix] = await Promise.all([
      fetch('/api/groups?includeInboxes=true').then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
      fetch('/api/inboxes').then(r => r.json()),
    ])
    setGroups(Array.isArray(gr) ? gr : [])
    setClients(Array.isArray(cl) ? cl : [])
    setInboxes(Array.isArray(ix) ? ix : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const deleteGroup = async (g: Group) => {
    if (!confirm(`Delete group "${g.name}"? Any inboxes in this group will be unassigned.`)) return
    try {
      const res = await fetch(`/api/groups/${g.id}`, { method: 'DELETE' })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Delete failed', 'error'); return }
      toast(`Group "${g.name}" deleted`, 'success')
      fetchAll()
    } catch { toast('Network error', 'error') }
  }

  const toggleExpand = (id: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const filtered = filterClient ? groups.filter(g => g.clientId === filterClient) : groups

  // Group by client (for "Group View")
  const byClient = useMemo(() => {
    const map: Record<string, { client: Client; groups: Group[] }> = {}
    for (const g of filtered) {
      if (!map[g.clientId]) map[g.clientId] = { client: { id: g.clientId, name: g.client.name }, groups: [] }
      map[g.clientId].groups.push(g)
    }
    return Object.values(map)
  }, [filtered])

  const viewBtns = [
    { key: 'list', label: '☰ List' },
    { key: 'group', label: '👥 By Client' },
    { key: 'box', label: '⊞ Box View' },
  ] as const

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Sender Groups</h1>
        <p className="page-subtitle">Manage sender groups (inbox batches) per client</p>
      </div>
      <div className="page-body">
        <div className="filters-bar" style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 20, flexWrap: 'wrap' }}>
          <select className="form-select" style={{ maxWidth: 200 }} value={filterClient} onChange={e => setFilterClient(e.target.value)}>
            <option value="">All clients</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <span style={{ fontSize: 13, color: 'var(--text-secondary)', marginLeft: 4 }}>
            {filtered.length} group{filtered.length !== 1 ? 's' : ''}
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

          <button className="btn btn-primary" onClick={() => setShowModal(true)}>+ Create Group</button>
        </div>

        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          filtered.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontSize: 48, marginBottom: 12 }}>◈</div>
              <div className="empty-title">No groups yet</div>
              <div className="empty-subtitle">Create a group to organize inboxes for a client&apos;s internal sends</div>
              <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowModal(true)}>+ Create First Group</button>
            </div>
          ) : (
            <>
              {/* ── LIST VIEW ──────────────────────────────────────────────── */}
              {viewMode === 'list' && (
                <div className="table-wrapper">
                  <table>
                    <thead>
                      <tr>
                        <th>Group Name</th>
                        <th>Client</th>
                        <th>Inboxes Assigned</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map(g => (
                        <tr key={g.id}>
                          <td><span className="font-mono">{g.name}</span></td>
                          <td className="td-muted">{g.client.name}</td>
                          <td>
                            <span className={`badge ${g._count.inboxes > 0 ? 'badge-success' : 'badge-muted'}`}>
                              {g._count.inboxes} inbox{g._count.inboxes !== 1 ? 'es' : ''}
                            </span>
                          </td>
                          <td>
                            <button className="btn btn-secondary btn-sm" style={{ marginRight: 6 }} onClick={() => setEditGroupData(g)}>✏ Edit</button>
                            <button className="btn btn-danger btn-sm" onClick={() => deleteGroup(g)}>Delete</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* ── GROUP VIEW (by client) ─────────────────────────────────── */}
              {viewMode === 'group' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  {byClient.map(({ client, groups: cGroups }) => {
                    const clientExpanded = expandedClientGroups.has(client.id)
                    return (
                      <div key={client.id} style={{
                        border: '1.5px solid var(--border)',
                        borderRadius: 14,
                        overflow: 'hidden',
                      }}>
                        {/* Client header */}
                        <div
                          style={{
                            display: 'flex', alignItems: 'center', gap: 14, padding: '16px 20px',
                            background: 'linear-gradient(90deg, rgba(99,102,241,0.1), transparent)',
                            cursor: 'pointer', borderBottom: clientExpanded ? '1px solid var(--border)' : 'none',
                          }}
                          onClick={() => setExpandedClientGroups(prev => {
                            const next = new Set(prev)
                            if (next.has(client.id)) next.delete(client.id); else next.add(client.id)
                            return next
                          })}
                        >
                          <div style={{
                            width: 38, height: 38, borderRadius: 10,
                            background: 'var(--accent)', color: '#fff',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontWeight: 800, fontSize: 16,
                          }}>
                            {client.name[0].toUpperCase()}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontWeight: 700, fontSize: 15 }}>{client.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                              {cGroups.length} group{cGroups.length !== 1 ? 's' : ''} · {cGroups.reduce((a, g) => a + g._count.inboxes, 0)} inboxes total
                            </div>
                          </div>
                          <span style={{ fontSize: 18, color: 'var(--text-secondary)' }}>{clientExpanded ? '▲' : '▼'}</span>
                        </div>

                        {clientExpanded && (
                          <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                            {cGroups.map(g => (
                              <div key={g.id} style={{
                                display: 'flex', alignItems: 'center', gap: 14, padding: '12px 16px',
                                borderRadius: 10, border: '1px solid var(--border)',
                                background: 'var(--bg-card)',
                              }}>
                                <div style={{
                                  width: 34, height: 34, borderRadius: 8,
                                  background: 'rgba(99,102,241,0.12)',
                                  display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16,
                                }}>📦</div>
                                <div style={{ flex: 1 }}>
                                  <div style={{ fontWeight: 600, fontSize: 14 }}>{g.name}</div>
                                  <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 2 }}>
                                    {g._count.inboxes} inbox{g._count.inboxes !== 1 ? 'es' : ''}
                                  </div>
                                </div>
                                {/* Inline inbox list */}
                                {g.inboxes && g.inboxes.length > 0 && (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, maxWidth: 320 }}>
                                    {g.inboxes.slice(0, 4).map(ix => (
                                      <span key={ix.id} style={{
                                        fontSize: 10, padding: '2px 8px', borderRadius: 10,
                                        background: 'rgba(99,102,241,0.1)', color: 'var(--accent)',
                                        fontFamily: 'monospace',
                                        maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                      }}>{ix.email}</span>
                                    ))}
                                    {g.inboxes.length > 4 && (
                                      <span style={{ fontSize: 10, color: 'var(--text-secondary)', padding: '2px 6px' }}>+{g.inboxes.length - 4} more</span>
                                    )}
                                  </div>
                                )}
                                <button className="btn btn-secondary btn-sm" onClick={() => setEditGroupData(g)}>✏ Edit</button>
                                <button className="btn btn-danger btn-sm" onClick={() => deleteGroup(g)}>Delete</button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              {/* ── BOX VIEW ──────────────────────────────────────────────── */}
              {viewMode === 'box' && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
                  gap: 16,
                }}>
                  {filtered.map(g => (
                    <GroupBoxCard
                      key={g.id}
                      g={g}
                      expanded={expandedGroups.has(g.id)}
                      onToggleExpand={() => toggleExpand(g.id)}
                      onEdit={() => setEditGroupData(g)}
                      onDelete={() => deleteGroup(g)}
                    />
                  ))}
                </div>
              )}
            </>
          )
        )}

        <div className="info-box mt-4" style={{ marginTop: 16 }}>
          <strong>How groups work:</strong> Create a group and assign inboxes to it directly — or go to <strong>Inboxes</strong> to reassign later.
          When scheduling sends, you can target a specific group of inboxes.
        </div>
      </div>

      {showModal && (
        <CreateGroupModal clients={clients} inboxes={inboxes} onClose={() => setShowModal(false)} onSave={fetchAll} />
      )}
      {editGroupData && (
        <EditGroupModal group={editGroupData} inboxes={inboxes} onClose={() => setEditGroupData(null)} onSave={fetchAll} />
      )}
    </>
  )
}
