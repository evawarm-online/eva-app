'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client {
  id: string
  name: string
  code: string
  status: string
  isDemo: boolean
  createdAt: string
  _count?: { groups: number }
  groups?: Array<{ _count: { inboxes: number } }>
}

function ClientModal({ client, onClose, onSave }: {
  client: Partial<Client> | null
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const [form, setForm] = useState({ name: client?.name || '', code: client?.code || '', status: client?.status || 'active' })
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(client?.id ? `/api/clients/${client.id}` : '/api/clients', {
        method: client?.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) {
        const err = await res.json()
        toast(err.error || 'Save failed', 'error')
        return
      }
      toast(client?.id ? 'Client updated' : 'Client created', 'success')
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
          <h2 className="modal-title">{client?.id ? 'Edit Client' : 'Add Client'}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Client Name *</label>
              <input className="form-input" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="e.g. Client A" />
            </div>
            <div className="form-group">
              <label className="form-label">Client Code *</label>
              <input className="form-input" required value={form.code} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="e.g. CLI-006" />
            </div>
            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="form-select" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Client'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function ClientsPage() {
  const { toast } = useToast()
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<Partial<Client> | null | false>(false)

  const fetchClients = useCallback(async () => {
    const res = await fetch('/api/clients')
    const data = await res.json()
    setClients(Array.isArray(data) ? data : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchClients() }, [fetchClients])

  const toggleStatus = async (client: Client) => {
    const newStatus = client.status === 'active' ? 'inactive' : 'active'
    await fetch(`/api/clients/${client.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus }),
    })
    toast(`Client ${newStatus === 'active' ? 'activated' : 'deactivated'}`, 'success')
    fetchClients()
  }

  const deleteClient = async (client: Client) => {
    const groups = client._count?.groups || 0
    const inboxes = inboxCount(client)
    const warning = (groups > 0 || inboxes > 0)
      ? `\n\n⚠ This will also delete ${groups} sender group${groups !== 1 ? 's' : ''} and ${inboxes} inbox${inboxes !== 1 ? 'es' : ''} belonging to this client.`
      : ''
    if (!confirm(`Delete client "${client.name}"?${warning}\n\nThis cannot be undone.`)) return
    const res = await fetch(`/api/clients/${client.id}`, { method: 'DELETE' })
    if (!res.ok) { const e = await res.json(); toast(e.error || 'Delete failed', 'error'); return }
    toast(`Client "${client.name}" deleted`, 'success')
    fetchClients()
  }

  const inboxCount = (c: Client) => c.groups?.reduce((sum, g) => sum + (g._count?.inboxes || 0), 0) || 0

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Clients</h1>
        <p className="page-subtitle">Manage your agency clients</p>
      </div>
      <div className="page-body">
        <div className="section-header">
          <span className="section-title">{clients.length} Client{clients.length !== 1 ? 's' : ''}</span>
          <button className="btn btn-primary" onClick={() => setModal({})}>+ Add Client</button>
        </div>
        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Client Name</th>
                  <th>Code</th>
                  <th>Inboxes</th>
                  <th>Groups</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {clients.length === 0 ? (
                  <tr><td colSpan={6} className="text-center text-muted" style={{ padding: 32 }}>No clients yet. Add your first client.</td></tr>
                ) : clients.map(c => (
                  <tr key={c.id}>
                    <td>
                      <span style={{ fontWeight: 600 }}>{c.name}</span>
                      {c.isDemo && <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: 10 }}>DEMO</span>}
                    </td>
                    <td className="font-mono td-muted">{c.code}</td>
                    <td className="td-muted">{inboxCount(c)}</td>
                    <td className="td-muted">{c._count?.groups || 0}</td>
                    <td>
                      <span className={`badge ${c.status === 'active' ? 'badge-success' : 'badge-muted'}`}>{c.status}</span>
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn btn-ghost btn-sm" onClick={() => setModal(c)}>Edit</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => toggleStatus(c)}>
                          {c.status === 'active' ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          className="btn btn-sm"
                          style={{ color: '#ef4444', border: '1px solid rgba(239,68,68,0.3)', background: 'none' }}
                          onClick={() => deleteClient(c)}
                        >
                          🗑 Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {modal !== false && (
        <ClientModal client={modal} onClose={() => setModal(false)} onSave={fetchClients} />
      )}
    </>
  )
}
