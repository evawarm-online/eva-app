'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'

interface Client { id: string; name: string }
interface Recipient {
  id: string; email: string; name?: string; clientId?: string; groupLabel?: string
  status: string; lastReceived?: string; isDemo: boolean
  client?: { name: string }
}

function BulkAddModal({ clients, onClose, onSave }: { clients: Client[]; onClose: () => void; onSave: () => void }) {
  const { toast } = useToast()
  const [raw, setRaw] = useState('')
  const [clientId, setClientId] = useState('')
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const emails = raw.split('\n').map(l => l.trim()).filter(Boolean)
    if (!emails.length) { toast('No emails entered', 'error'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/recipients/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emails, clientId: clientId || null }),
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
      <div className="modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Bulk Add Recipients</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Assign to Client (optional)</label>
              <select className="form-select" value={clientId} onChange={e => setClientId(e.target.value)}>
                <option value="">No client</option>
                {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Email Addresses (one per line) *</label>
              <textarea className="form-textarea" required rows={8} value={raw} onChange={e => setRaw(e.target.value)}
                placeholder={"test01@example.com\ntest02@example.com\ntest03@example.com"} />
              <p className="text-muted text-sm mt-2">{raw.split('\n').filter(l => l.trim()).length} email(s) entered</p>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Adding...' : 'Add Recipients'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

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
              <input className="form-input" required type="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="test@example.com" />
            </div>
            <div className="form-group">
              <label className="form-label">Name</label>
              <input className="form-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Test Inbox 01" />
            </div>
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Client</label>
                <select className="form-select" value={form.clientId} onChange={e => setForm({ ...form, clientId: e.target.value })}>
                  <option value="">No client</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Group Label</label>
                <input className="form-input" value={form.groupLabel} onChange={e => setForm({ ...form, groupLabel: e.target.value })} placeholder="Group 1" />
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Add Recipient'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default function RecipientsPage() {
  const { toast } = useToast()
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'add' | 'bulk' | false>(false)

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
    if (!confirm(`Delete ${r.email}? Any scheduled (unsent) emails for this recipient will be cancelled.`)) return
    try {
      const res = await fetch(`/api/recipients/${r.id}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        toast(err.error || 'Delete failed', 'error')
        return
      }
      toast(`${r.email} deleted`, 'success')
      fetchAll()
    } catch {
      toast('Network error — could not delete', 'error')
    }
  }

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Recipients</h1>
        <p className="page-subtitle">Manage test and recipient email addresses</p>
      </div>
      <div className="page-body">
        <div className="section-header">
          <span className="section-title">{recipients.length} Recipient{recipients.length !== 1 ? 's' : ''}</span>
          <div className="flex gap-2">
            <button className="btn btn-secondary" onClick={() => setModal('bulk')}>Bulk Add</button>
            <button className="btn btn-primary" onClick={() => setModal('add')}>+ Add Recipient</button>
          </div>
        </div>
        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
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
                {recipients.length === 0 ? (
                  <tr><td colSpan={7} className="text-center text-muted" style={{ padding: 32 }}>No recipients yet</td></tr>
                ) : recipients.map(r => (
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
      </div>
      {modal === 'add' && <AddRecipientModal clients={clients} onClose={() => setModal(false)} onSave={fetchAll} />}
      {modal === 'bulk' && <BulkAddModal clients={clients} onClose={() => setModal(false)} onSave={fetchAll} />}
    </>
  )
}
