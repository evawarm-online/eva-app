'use client'
import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ToastProvider'
import RichTextEditor from '@/components/RichTextEditor'

interface MessageSet {
  id: string; name: string; subject: string; message: string; replyTo?: string
  status: string; isDemo: boolean; createdAt: string
}

function MessageSetModal({ set, onClose, onSave }: {
  set: Partial<MessageSet> | null; onClose: () => void; onSave: () => void
}) {
  const { toast } = useToast()
  const [form, setForm] = useState({
    name: set?.name || '', subject: set?.subject || '',
    message: set?.message || '', replyTo: set?.replyTo || '',
  })
  const [saving, setSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    try {
      const res = await fetch(set?.id ? `/api/message-sets/${set.id}` : '/api/message-sets', {
        method: set?.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error, 'error'); return }
      toast(set?.id ? 'Message set updated' : 'Message set created', 'success')
      onSave(); onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{set?.id ? 'Edit Message Set' : 'Create Message Set'}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="two-col">
              <div className="form-group">
                <label className="form-label">Set Name *</label>
                <input className="form-input" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Set 1" />
              </div>
              <div className="form-group">
                <label className="form-label">Reply-To</label>
                <input className="form-input" type="email" value={form.replyTo} onChange={e => setForm({ ...form, replyTo: e.target.value })} placeholder="reply@example.com" />
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Subject *</label>
              <input className="form-input" required value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} placeholder="Quick question" />
            </div>
            <div className="form-group">
              <label className="form-label">Message *</label>
              <RichTextEditor
                value={form.message}
                onChange={html => setForm(f => ({ ...f, message: html }))}
                placeholder="Hi,&#10;&#10;Your message here...&#10;&#10;Thanks,&#10;Team"
                minHeight={260}
              />
              {/* hidden input to trigger HTML5 required validation */}
              <input
                tabIndex={-1}
                required
                value={form.message.replace(/<[^>]+>/g, '').trim()}
                onChange={() => {}}
                style={{ opacity: 0, height: 0, position: 'absolute', pointerEvents: 'none' }}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Message Set'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function PreviewModal({ set, onClose }: { set: MessageSet; onClose: () => void }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Preview: {set.name}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <div className="modal-body">
          <div className="form-group">
            <label className="form-label">Subject</label>
            <div className="card-sm" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{set.subject}</div>
          </div>
          {set.replyTo && (
            <div className="form-group">
              <label className="form-label">Reply-To</label>
              <div className="card-sm font-mono">{set.replyTo}</div>
            </div>
          )}
          <div className="form-group">
            <label className="form-label">Message</label>
            <div
              className="email-body"
              dangerouslySetInnerHTML={{ __html: set.message }}
              style={{ lineHeight: 1.7 }}
            />
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

export default function ContentPage() {
  const { toast } = useToast()
  const [sets, setSets] = useState<MessageSet[]>([])
  const [loading, setLoading] = useState(true)
  const [editModal, setEditModal] = useState<Partial<MessageSet> | null | false>(false)
  const [previewSet, setPreviewSet] = useState<MessageSet | null>(null)

  const fetchSets = useCallback(async () => {
    const res = await fetch('/api/message-sets')
    setSets(await res.json())
    setLoading(false)
  }, [])

  useEffect(() => { fetchSets() }, [fetchSets])

  const duplicate = async (set: MessageSet) => {
    await fetch('/api/message-sets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `${set.name} (Copy)`, subject: set.subject, message: set.message, replyTo: set.replyTo }),
    })
    toast('Message set duplicated', 'success')
    fetchSets()
  }

  const deleteSet = async (set: MessageSet) => {
    if (!confirm(`Delete "${set.name}"?\n\nThis will also remove any historical scheduled emails that used this template.`)) return
    const res = await fetch(`/api/message-sets/${set.id}`, { method: 'DELETE' })
    if (!res.ok) {
      const err = await res.json()
      toast(err.error || 'Delete failed', 'error')
      return
    }
    toast('Message set deleted', 'success')
    fetchSets()
  }

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Content Library</h1>
        <p className="page-subtitle">Global content templates — reusable across all clients</p>
      </div>
      <div className="page-body">
        <div className="section-header">
          <span className="section-title">{sets.length} Message Set{sets.length !== 1 ? 's' : ''}</span>
          <button className="btn btn-primary" onClick={() => setEditModal({})}>+ Create Message Set</button>
        </div>
        {loading ? <div className="empty-state"><div className="spinner" /></div> : (
          <div className="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Subject</th>
                  <th>Reply-To</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sets.length === 0 ? (
                  <tr><td colSpan={6} className="text-center text-muted" style={{ padding: 32 }}>No message sets yet. Create your first one.</td></tr>
                ) : sets.map(s => (
                  <tr key={s.id}>
                    <td>
                      <span style={{ fontWeight: 600 }}>{s.name}</span>
                      {s.isDemo && <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: 10 }}>DEMO</span>}
                    </td>
                    <td style={{ maxWidth: 220 }} className="truncate">{s.subject}</td>
                    <td className="td-muted font-mono text-sm">{s.replyTo || '—'}</td>
                    <td><span className={`badge ${s.status === 'active' ? 'badge-success' : 'badge-muted'}`}>{s.status}</span></td>
                    <td className="td-muted text-sm">{new Date(s.createdAt).toLocaleDateString()}</td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn btn-ghost btn-sm" onClick={() => setPreviewSet(s)}>Preview</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => setEditModal(s)}>Edit</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => duplicate(s)}>Duplicate</button>
                        <button className="btn btn-danger btn-sm" onClick={() => deleteSet(s)}>Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {editModal !== false && (
        <MessageSetModal set={editModal} onClose={() => setEditModal(false)} onSave={fetchSets} />
      )}
      {previewSet && <PreviewModal set={previewSet} onClose={() => setPreviewSet(null)} />}
    </>
  )
}
