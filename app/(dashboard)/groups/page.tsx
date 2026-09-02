'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }
interface Group { id: string; name: string; clientId: string; client: { name: string }; _count: { inboxes: number } }

function CreateGroupModal({ clients, onClose, onSave }: { clients: Client[]; onClose: () => void; onSave: () => void }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ name: '', clientId: '' })
  const [saving, setSaving] = useState(false)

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
      toast('Group created', 'success')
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
              <select className="form-select" required value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value })}>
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
            <div className="info-box">
              After creating a group, go to <strong>Inboxes</strong> to assign sender inboxes to this group.
            </div>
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

export default function GroupsPage() {
  const { toast } = useToast()
  const [groups, setGroups] = useState<Group[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [showModal, setShowModal] = useState(false)
  const [filterClient, setFilterClient] = useState('')

  const fetchAll = useCallback(async () => {
    const [gr, cl] = await Promise.all([
      fetch('/api/groups').then(r => r.json()),
      fetch('/api/clients').then(r => r.json()),
    ])
    setGroups(Array.isArray(gr) ? gr : [])
    setClients(Array.isArray(cl) ? cl : [])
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

  const filtered = filterClient ? groups.filter(g => g.clientId === filterClient) : groups

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Groups</h1>
        <p className="page-subtitle">Organize inboxes into groups per client for campaign targeting</p>
      </div>
      <div className="page-body">
        <div className="filters-bar">
          <select className="form-select" value={filterClient} onChange={e => setFilterClient(e.target.value)}>
            <option value="">All clients</option>
            {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn btn-primary" onClick={() => setShowModal(true)}>+ Create Group</button>
        </div>

        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          filtered.length === 0 ? (
            <div className="empty-state">
              <div style={{ fontSize: 48, marginBottom: 12 }}>◈</div>
              <div className="empty-title">No groups yet</div>
              <div className="empty-subtitle">Create a group to organize inboxes for a client campaign</div>
              <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setShowModal(true)}>+ Create First Group</button>
            </div>
          ) : (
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
                        <button className="btn btn-danger btn-sm" onClick={() => deleteGroup(g)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        <div className="info-box mt-4" style={{ marginTop: 16 }}>
          <strong>How groups work:</strong> Create a group here, then go to <strong>Inboxes</strong> and assign sender inboxes to a group.
          When scheduling campaigns, you can target a specific group of inboxes.
        </div>
      </div>

      {showModal && (
        <CreateGroupModal clients={clients} onClose={() => setShowModal(false)} onSave={fetchAll} />
      )}
    </>
  )
}
