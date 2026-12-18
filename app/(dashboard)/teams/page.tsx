'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }

interface SanitizedInbox {
  id: string
  email: string
  clientId: string
  groupId?: string | null
  teamMemberId?: string | null
  provider: string
  connectionStatus: string
  status: string
  isDemo: boolean
  hasOauthToken: boolean
  group?: { name: string } | null
}

interface TeamMember {
  id: string
  name: string
  email?: string | null
  role?: string | null
  status: string
  createdAt: string
  inboxes: SanitizedInbox[]
}

function TeamMemberModal({
  existing,
  allInboxes,
  clients,
  onClose,
  onSave,
}: {
  existing?: TeamMember | null
  allInboxes: SanitizedInbox[]
  clients: Client[]
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const [name, setName] = useState(existing?.name || '')
  const [email, setEmail] = useState(existing?.email || '')
  const [role, setRole] = useState(existing?.role || '')
  const [status, setStatus] = useState(existing?.status || 'active')
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>(
    () => (existing ? existing.inboxes.map(i => i.id) : [])
  )
  const [inboxSearch, setInboxSearch] = useState('')
  const [clientFilter, setClientFilter] = useState('')
  const [saving, setSaving] = useState(false)

  const clientMap = useMemo(
    () => Object.fromEntries(clients.map(c => [c.id, c.name])),
    [clients]
  )

  const visibleInboxes = useMemo(() => {
    const q = inboxSearch.trim().toLowerCase()
    return allInboxes.filter(ix => {
      if (clientFilter && ix.clientId !== clientFilter) return false
      if (q && !ix.email.toLowerCase().includes(q) && !(ix.group?.name || '').toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [allInboxes, inboxSearch, clientFilter])

  const selectedSet = useMemo(() => new Set(selectedInboxIds), [selectedInboxIds])
  const allVisibleSelected = visibleInboxes.length > 0 && visibleInboxes.every(ix => selectedSet.has(ix.id))

  const toggleSelectAllVisible = () => {
    const visibleIds = visibleInboxes.map(ix => ix.id)
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds)
      setSelectedInboxIds(prev => prev.filter(id => !visibleSet.has(id)))
    } else {
      setSelectedInboxIds(prev => Array.from(new Set([...prev, ...visibleIds])))
    }
  }

  const toggleInbox = (id: string) => {
    setSelectedInboxIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { toast('Name is required', 'error'); return }
    setSaving(true)
    try {
      const res = await fetch(existing ? `/api/teams/${existing.id}` : '/api/teams', {
        method: existing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim() || null,
          role: role.trim() || null,
          status,
          inboxIds: selectedInboxIds,
        }),
      })
      const data = await res.json()
      if (!res.ok) { toast(data.error || 'Failed to save', 'error'); return }
      toast(existing ? 'Team member updated' : 'Team member created', 'success')
      onSave()
      onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{existing ? 'Edit Team Member' : 'Add Team Member'}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Name *</label>
                <input
                  className="form-input"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="e.g. Priya Sharma"
                  autoFocus
                />
              </div>
              <div className="form-group">
                <label className="form-label">Email (optional)</label>
                <input
                  className="form-input"
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="priya@company.com"
                />
              </div>
            </div>

            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Role (optional)</label>
                <input
                  className="form-input"
                  value={role}
                  onChange={e => setRole(e.target.value)}
                  placeholder="e.g. Inbox Manager"
                />
              </div>
              <div className="form-group">
                <label className="form-label">Status</label>
                <select className="form-select" value={status} onChange={e => setStatus(e.target.value)}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            {/* Inbox Assignment Section */}
            <div className="form-group" style={{ marginTop: 8, marginBottom: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <label className="form-label" style={{ marginBottom: 0 }}>
                  Assign Inboxes ({selectedInboxIds.length} selected)
                </label>
              </div>

              <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <input
                  className="form-input"
                  style={{ flex: 1, minWidth: 160, marginBottom: 0, fontSize: 12.5 }}
                  placeholder="Search inboxes..."
                  value={inboxSearch}
                  onChange={e => setInboxSearch(e.target.value)}
                />
                <select
                  className="form-select"
                  style={{ maxWidth: 180, fontSize: 12.5 }}
                  value={clientFilter}
                  onChange={e => setClientFilter(e.target.value)}
                >
                  <option value="">All clients</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              {/* Select All / Deselect All bar */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '7px 12px', borderRadius: '8px 8px 0 0',
                background: 'var(--surface, var(--bg-secondary))',
                border: '1px solid var(--border)', borderBottom: 'none',
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    disabled={visibleInboxes.length === 0}
                    style={{ cursor: 'pointer' }}
                  />
                  <span>
                    {allVisibleSelected
                      ? `Deselect All (${visibleInboxes.length})`
                      : `☑ Select All (${visibleInboxes.length})`}
                  </span>
                </label>
                <span className="text-muted" style={{ fontSize: 11 }}>
                  Showing {visibleInboxes.length} of {allInboxes.length}
                </span>
              </div>

              <div style={{
                maxHeight: 220, overflowY: 'auto',
                border: '1px solid var(--border)', borderRadius: '0 0 8px 8px',
              }}>
                {visibleInboxes.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                    No inboxes match the current filter.
                  </div>
                ) : visibleInboxes.map(ix => {
                  const checked = selectedSet.has(ix.id)
                  const assignedElsewhere = ix.teamMemberId && ix.teamMemberId !== existing?.id
                  return (
                    <label
                      key={ix.id}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '8px 12px', cursor: 'pointer',
                        borderBottom: '1px solid var(--border)',
                        background: checked ? 'rgba(99,102,241,0.06)' : 'transparent',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleInbox(ix.id)}
                        style={{ cursor: 'pointer', flexShrink: 0 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: 'monospace', fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {ix.email}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {clientMap[ix.clientId] || '—'}{ix.group?.name ? ` · ${ix.group.name}` : ''}
                          {assignedElsewhere ? ' · (currently assigned to another member)' : ''}
                        </div>
                      </div>
                      <span
                        className={`badge ${['connected', 'demo_connected'].includes(ix.connectionStatus) ? 'badge-success' : 'badge-danger'}`}
                        style={{ fontSize: 10 }}
                      >
                        {ix.connectionStatus === 'demo_connected' ? 'Demo' : ix.connectionStatus}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : existing ? 'Save Changes' : 'Create Team Member'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function TeamsPage() {
  const router = useRouter()
  const { toast } = useToast()
  const [members, setMembers] = useState<TeamMember[]>([])
  const [inboxes, setInboxes] = useState<SanitizedInbox[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [modalMember, setModalMember] = useState<TeamMember | null | false>(false)

  const fetchAll = useCallback(async () => {
    const [tmRes, ixRes, clRes] = await Promise.all([
      fetch('/api/teams').then(r => r.json()),
      fetch('/api/inboxes').then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
    ])
    setMembers(Array.isArray(tmRes) ? tmRes : [])
    setInboxes(Array.isArray(ixRes) ? ixRes.map((i: SanitizedInbox & { oauthTokenJson?: string | null }) => ({
      ...i,
      hasOauthToken: Boolean(i.oauthTokenJson ?? i.hasOauthToken),
    })) : [])
    setClients(Array.isArray(clRes) ? clRes : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchAll() }, [fetchAll])

  const deleteMember = async (e: React.MouseEvent, member: TeamMember) => {
    e.stopPropagation()
    if (!confirm(`Delete team member "${member.name}"? Assigned inboxes will simply become unassigned.`)) return
    const res = await fetch(`/api/teams/${member.id}`, { method: 'DELETE' })
    if (!res.ok) { const err = await res.json(); toast(err.error || 'Delete failed', 'error'); return }
    toast(`Team member "${member.name}" deleted`, 'success')
    fetchAll()
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return members.filter(m => {
      if (statusFilter && m.status !== statusFilter) return false
      if (q && !m.name.toLowerCase().includes(q) && !(m.role || '').toLowerCase().includes(q) && !(m.email || '').toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [members, search, statusFilter])

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">Teams</h1>
          <p className="page-subtitle">Manage team members and inbox ownership</p>
        </div>
        <button className="btn btn-primary" onClick={() => setModalMember(null)}>+ Add Team Member</button>
      </div>

      <div className="page-body">
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
          <input
            className="form-input"
            style={{ maxWidth: 260, marginBottom: 0 }}
            placeholder="Search name, role, or email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <select
            className="form-select"
            style={{ maxWidth: 160 }}
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          {(search || statusFilter) && (
            <button className="btn btn-ghost btn-sm" onClick={() => { setSearch(''); setStatusFilter('') }}>Clear</button>
          )}
          <span className="text-muted text-sm" style={{ marginLeft: 'auto' }}>
            {filtered.length} member{filtered.length !== 1 ? 's' : ''}
          </span>
        </div>

        {loading ? (
          <div className="empty-state"><div className="spinner" /></div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <div style={{ fontSize: 48, marginBottom: 12 }}>👥</div>
            <div className="empty-title">{search || statusFilter ? 'No matching team members' : 'No team members yet'}</div>
            <div className="empty-subtitle">Add team members and assign sender inboxes to track ownership and connection health.</div>
            {!search && !statusFilter && (
              <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setModalMember(null)}>
                + Add First Member
              </button>
            )}
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: 16,
          }}>
            {filtered.map(member => {
              const total = member.inboxes.length
              const connected = member.inboxes.filter(i => i.connectionStatus === 'connected' || i.connectionStatus === 'demo_connected').length
              const disconnected = total - connected
              const healthPct = total > 0 ? Math.round((connected / total) * 100) : 0
              const barColor = total === 0 ? 'var(--text-muted)' : healthPct >= 80 ? '#10b981' : healthPct >= 50 ? '#f59e0b' : '#ef4444'

              return (
                <div
                  key={member.id}
                  onClick={() => router.push(`/teams/${member.id}`)}
                  style={{
                    background: 'var(--bg-card, var(--surface))',
                    border: '1.5px solid var(--border)',
                    borderRadius: 14,
                    padding: 20,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 14,
                    cursor: 'pointer',
                    transition: 'border-color 0.2s, box-shadow 0.2s',
                  }}
                  onMouseEnter={e => {
                    const el = e.currentTarget as HTMLDivElement
                    el.style.borderColor = 'var(--accent)'
                    el.style.boxShadow = '0 4px 18px rgba(99,102,241,0.14)'
                  }}
                  onMouseLeave={e => {
                    const el = e.currentTarget as HTMLDivElement
                    el.style.borderColor = 'var(--border)'
                    el.style.boxShadow = 'none'
                  }}
                >
                  {/* Header */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{
                      width: 44, height: 44, borderRadius: 12,
                      background: 'linear-gradient(135deg, var(--accent), #8b5cf6)',
                      color: '#fff', fontWeight: 800, fontSize: 18,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    }}>
                      {member.name[0]?.toUpperCase() || '?'}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {member.name}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {member.role || 'Team Member'}{member.email ? ` · ${member.email}` : ''}
                      </div>
                    </div>
                    <span className={`badge ${member.status === 'active' ? 'badge-success' : 'badge-muted'}`} style={{ fontSize: 10 }}>
                      {member.status}
                    </span>
                  </div>

                  {/* Inbox counts */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                    <div style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(99,102,241,0.07)', textAlign: 'center' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--accent)' }}>{total}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Inboxes</div>
                    </div>
                    <div style={{ padding: '8px 10px', borderRadius: 8, background: 'rgba(16,185,129,0.08)', textAlign: 'center' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, color: '#10b981' }}>{connected}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Connected</div>
                    </div>
                    <div style={{ padding: '8px 10px', borderRadius: 8, background: disconnected > 0 ? 'rgba(239,68,68,0.08)' : 'var(--bg-secondary)', textAlign: 'center' }}>
                      <div style={{ fontSize: 18, fontWeight: 800, color: disconnected > 0 ? '#ef4444' : 'var(--text-muted)' }}>{disconnected}</div>
                      <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>Disconnected</div>
                    </div>
                  </div>

                  {/* Health bar */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--text-muted)', marginBottom: 5 }}>
                      <span>Connection health</span>
                      <span style={{ fontWeight: 700, color: barColor }}>{total === 0 ? '—' : `${healthPct}%`}</span>
                    </div>
                    <div style={{ height: 6, borderRadius: 4, background: 'var(--border)', overflow: 'hidden' }}>
                      <div style={{ width: `${healthPct}%`, height: '100%', background: barColor, borderRadius: 4, transition: 'width 0.3s' }} />
                    </div>
                  </div>

                  {/* Footer */}
                  <div style={{ display: 'flex', gap: 8, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600, alignSelf: 'center', flex: 1 }}>
                      View Inboxes →
                    </span>
                    <button
                      className="btn btn-ghost btn-sm"
                      onClick={e => { e.stopPropagation(); setModalMember(member) }}
                    >
                      ✏ Edit
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: '#ef4444' }}
                      onClick={e => deleteMember(e, member)}
                    >
                      🗑
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {modalMember !== false && (
        <TeamMemberModal
          existing={modalMember}
          allInboxes={inboxes}
          clients={clients}
          onClose={() => setModalMember(false)}
          onSave={fetchAll}
        />
      )}
    </>
  )
}
