'use client'
import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { useToast } from '@/components/ToastProvider'
import { extractEmailsFromCsv } from '@/lib/inboxCsvParser'

interface Client { id: string; name: string }
interface InboxOption { id: string; email: string; clientId: string; groupId?: string | null; connectionStatus: string }
interface Group {
  id: string; name: string; clientId: string
  client: { name: string }
  _count: { inboxes: number }
  inboxes?: { id: string; email: string; status: string; connectionStatus: string; isDemo: boolean }[]
}

function GroupInboxSelector({
  clientId,
  clientInboxes,
  selectedInboxIds,
  onChangeSelected,
  onRefreshInboxes,
}: {
  clientId: string
  clientInboxes: InboxOption[]
  selectedInboxIds: string[]
  onChangeSelected: React.Dispatch<React.SetStateAction<string[]>>
  onRefreshInboxes: () => Promise<InboxOption[]>
}) {
  const { toast } = useToast()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [filterTab, setFilterTab] = useState<'all' | 'selected' | 'unassigned'>('all')
  const [inboxSearch, setInboxSearch] = useState('')
  const [dragActive, setDragActive] = useState(false)
  const [csvFileName, setCsvFileName] = useState('')
  const [csvMatchedCount, setCsvMatchedCount] = useState(0)
  const [csvMissingEmails, setCsvMissingEmails] = useState<string[]>([])
  const [missingProvider, setMissingProvider] = useState<'gmail' | 'demo'>('gmail')
  const [creatingMissing, setCreatingMissing] = useState(false)

  const selectedSet = useMemo(() => new Set(selectedInboxIds), [selectedInboxIds])
  const selectedCount = useMemo(
    () => clientInboxes.filter(i => selectedSet.has(i.id)).length,
    [clientInboxes, selectedSet]
  )
  const unassignedCount = useMemo(
    () => clientInboxes.filter(i => !i.groupId).length,
    [clientInboxes]
  )

  const visibleInboxes = useMemo(() => {
    let list = clientInboxes
    if (filterTab === 'selected') {
      list = list.filter(i => selectedSet.has(i.id))
    } else if (filterTab === 'unassigned') {
      list = list.filter(i => !i.groupId)
    }
    const q = inboxSearch.trim().toLowerCase()
    if (q) {
      list = list.filter(i => i.email.toLowerCase().includes(q))
    }
    return list
  }, [clientInboxes, filterTab, inboxSearch, selectedSet])

  const allVisibleSelected =
    visibleInboxes.length > 0 && visibleInboxes.every(i => selectedSet.has(i.id))

  const toggleSelectVisible = () => {
    const visibleIds = visibleInboxes.map(i => i.id)
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds)
      onChangeSelected(prev => prev.filter(id => !visibleSet.has(id)))
    } else {
      onChangeSelected(prev => Array.from(new Set([...prev, ...visibleIds])))
    }
  }

  const handleCsvFile = (file: File | null) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = evt => {
      const text = String(evt.target?.result || '')
      const emails = extractEmailsFromCsv(text)
      if (emails.length === 0) {
        toast('No valid email addresses found in CSV', 'error')
        return
      }
      const byEmail = new Map(clientInboxes.map(ix => [ix.email.trim().toLowerCase(), ix.id]))
      const matchedIds: string[] = []
      const missing: string[] = []
      for (const email of emails) {
        const foundId = byEmail.get(email)
        if (foundId) {
          matchedIds.push(foundId)
        } else {
          missing.push(email)
        }
      }

      if (matchedIds.length > 0) {
        onChangeSelected(prev => Array.from(new Set([...prev, ...matchedIds])))
      }
      setCsvFileName(file.name)
      setCsvMatchedCount(matchedIds.length)
      setCsvMissingEmails(missing)
      toast(
        missing.length > 0
          ? `Matched ${matchedIds.length} inbox(es); ${missing.length} not yet in Inboxes`
          : `Matched & selected ${matchedIds.length} inbox(es)`,
        matchedIds.length > 0 ? 'success' : 'info'
      )
    }
    reader.readAsText(file)
  }

  const handleCreateMissing = async () => {
    if (!clientId || csvMissingEmails.length === 0) return
    setCreatingMissing(true)
    try {
      const res = await fetch('/api/inboxes/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inboxes: csvMissingEmails.map(email => ({
            email,
            clientId,
            provider: missingProvider,
            isDemo: missingProvider === 'demo',
          })),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        toast(data.error || 'Failed to add missing inboxes', 'error')
        return
      }
      const updatedList = await onRefreshInboxes()
      const missingSet = new Set(csvMissingEmails)
      const newlyMatchedIds = updatedList
        .filter(ix => ix.clientId === clientId && missingSet.has(ix.email.trim().toLowerCase()))
        .map(ix => ix.id)
      if (newlyMatchedIds.length > 0) {
        onChangeSelected(prev => Array.from(new Set([...prev, ...newlyMatchedIds])))
      }
      setCsvMatchedCount(prev => prev + newlyMatchedIds.length)
      setCsvMissingEmails([])
      toast(`Added ${data.created} inbox(es) and selected them`, 'success')
    } catch {
      toast('Network error while adding missing inboxes', 'error')
    } finally {
      setCreatingMissing(false)
    }
  }

  const clearCsvState = () => {
    setCsvFileName('')
    setCsvMatchedCount(0)
    setCsvMissingEmails([])
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Upload Inbox CSV box */}
      <div
        style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
              <span>📄</span>
              <span>Upload Inbox CSV</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
              Auto-assign matching inboxes from a CSV file and detect emails not yet in Inboxes
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            Choose CSV File
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          style={{ display: 'none' }}
          onChange={e => handleCsvFile(e.target.files?.[0] || null)}
        />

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
          onDragOver={e => { e.preventDefault(); setDragActive(true) }}
          onDragLeave={() => setDragActive(false)}
          onDrop={e => {
            e.preventDefault()
            setDragActive(false)
            const dropped = e.dataTransfer.files?.[0] || null
            if (dropped) handleCsvFile(dropped)
          }}
          style={{
            border: `1.5px dashed ${dragActive ? 'var(--accent)' : 'var(--border)'}`,
            borderRadius: 8,
            padding: '12px 14px',
            textAlign: 'center',
            fontSize: 12,
            color: 'var(--text-secondary)',
            cursor: 'pointer',
            background: dragActive ? 'var(--accent-light)' : 'var(--bg-card)',
            transition: 'border-color 0.15s, background 0.15s',
          }}
        >
          {csvFileName ? (
            <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
              Uploaded: <strong>{csvFileName}</strong> · Click or drop another CSV to add more
            </span>
          ) : (
            <span>
              Drop a <strong>.csv</strong> file here or click to browse · accepts <code style={{ fontSize: 11 }}>email</code> column or one email per line
            </span>
          )}
        </div>

        {csvFileName && (
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="badge badge-success" style={{ fontSize: 11 }}>
                  {csvMatchedCount} matched &amp; selected
                </span>
                {csvMissingEmails.length > 0 && (
                  <span className="badge badge-warning" style={{ fontSize: 11 }}>
                    {csvMissingEmails.length} not in Inboxes
                  </span>
                )}
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearCsvState} style={{ fontSize: 11 }}>
                Clear CSV
              </button>
            </div>

            {csvMissingEmails.length > 0 && (
              <div
                style={{
                  background: 'var(--warning-light)',
                  border: '1px solid rgba(245, 158, 11, 0.3)',
                  borderRadius: 8,
                  padding: '8px 10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--warning)' }}>
                    Emails not yet in Inboxes for this client ({csvMissingEmails.length}):
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <select
                      className="form-select"
                      value={missingProvider}
                      onChange={e => setMissingProvider(e.target.value === 'demo' ? 'demo' : 'gmail')}
                      style={{ width: 'auto', fontSize: 11, padding: '3px 24px 3px 8px' }}
                    >
                      <option value="gmail">Gmail</option>
                      <option value="demo">Demo</option>
                    </select>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={creatingMissing}
                      onClick={handleCreateMissing}
                      style={{ fontSize: 11 }}
                    >
                      {creatingMissing ? 'Adding...' : `+ Add & Select (${csvMissingEmails.length})`}
                    </button>
                  </div>
                </div>
                <div style={{ maxHeight: 72, overflowY: 'auto', display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {csvMissingEmails.map(em => (
                    <code
                      key={em}
                      style={{
                        fontSize: 11,
                        padding: '1px 6px',
                        borderRadius: 4,
                        background: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {em}
                    </code>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Assigned Inboxes header + filter tabs + checklist */}
      <div className="form-group" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <label className="form-label" style={{ marginBottom: 0 }}>
            Assigned Inboxes ({selectedCount} / {clientInboxes.length})
          </label>
          {visibleInboxes.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={toggleSelectVisible}
            >
              {allVisibleSelected ? 'Deselect Visible' : 'Select Visible'}
            </button>
          )}
        </div>

        {/* Filter tabs: All / Selected / Unassigned */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {([
            { key: 'all', label: `All (${clientInboxes.length})` },
            { key: 'selected', label: `Selected (${selectedCount})` },
            { key: 'unassigned', label: `Unassigned (${unassignedCount})` },
          ] as const).map(tab => {
            const active = filterTab === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterTab(tab.key)}
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '4px 12px',
                  borderRadius: 999,
                  cursor: 'pointer',
                  border: active ? '1px solid var(--accent)' : '1px solid var(--border)',
                  background: active ? 'var(--accent)' : 'var(--bg-secondary)',
                  color: active ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        {clientInboxes.length === 0 ? (
          <div className="info-box">No inboxes found for this client. Add inboxes or upload a CSV above.</div>
        ) : (
          <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 8 }}>
            <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)', position: 'sticky', top: 0, background: 'var(--bg-card)', zIndex: 1 }}>
              <input
                className="form-input"
                style={{ marginBottom: 0, fontSize: 12, padding: '6px 10px' }}
                placeholder="Search inboxes..."
                value={inboxSearch}
                onChange={e => setInboxSearch(e.target.value)}
              />
            </div>
            {visibleInboxes.length === 0 ? (
              <div style={{ padding: '14px 16px', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                No inboxes match this filter.
              </div>
            ) : (
              visibleInboxes.map(ix => {
                const checked = selectedSet.has(ix.id)
                const isConn = ix.connectionStatus === 'connected' || ix.connectionStatus === 'demo_connected'
                return (
                  <label
                    key={ix.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '9px 12px',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      background: checked ? 'rgba(99,102,241,0.06)' : 'transparent',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        onChangeSelected(prev =>
                          prev.includes(ix.id) ? prev.filter(x => x !== ix.id) : [...prev, ix.id]
                        )
                      }
                    />
                    <span style={{ flex: 1, fontSize: 13, fontFamily: 'monospace' }}>{ix.email}</span>
                    <span
                      className={`badge badge-sm ${isConn ? 'badge-success' : 'badge-muted'}`}
                      style={{ fontSize: 10 }}
                    >
                      {ix.connectionStatus === 'demo_connected' ? 'demo' : ix.connectionStatus}
                    </span>
                  </label>
                )
              })
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function CreateGroupModal({
  clients,
  inboxes,
  onClose,
  onSave,
  onRefreshInboxes,
}: {
  clients: Client[]
  inboxes: InboxOption[]
  onClose: () => void
  onSave: () => void
  onRefreshInboxes: () => Promise<InboxOption[]>
}) {
  const { toast } = useToast()
  const [form, setForm] = useState({ name: '', clientId: '' })
  const [saving, setSaving] = useState(false)
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>([])

  const clientInboxes = useMemo(
    () => inboxes.filter(i => i.clientId === form.clientId),
    [inboxes, form.clientId]
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.clientId) { toast('Name and client are required', 'error'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, inboxIds: selectedInboxIds }),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Failed to create group', 'error'); return }
      toast(`Group created${selectedInboxIds.length > 0 ? ` with ${selectedInboxIds.length} inbox${selectedInboxIds.length !== 1 ? 'es' : ''}` : ''}`, 'success')
      onSave()
      onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Create Group</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Client *</label>
                <select className="form-select" required value={form.clientId}
                  onChange={e => { setForm({ ...form, clientId: e.target.value }); setSelectedInboxIds([]) }}>
                  <option value="">Select client...</option>
                  {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Group Name *</label>
                <input
                  className="form-input"
                  required
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Batch A, Wave 1, Group B..."
                />
              </div>
            </div>

            {form.clientId && (
              <GroupInboxSelector
                clientId={form.clientId}
                clientInboxes={clientInboxes}
                selectedInboxIds={selectedInboxIds}
                onChangeSelected={setSelectedInboxIds}
                onRefreshInboxes={onRefreshInboxes}
              />
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Creating...' : selectedInboxIds.length > 0 ? `Create Group (${selectedInboxIds.length})` : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Edit Group Modal ────────────────────────────────────────────────────────────
function EditGroupModal({
  group,
  inboxes,
  onClose,
  onSave,
  onRefreshInboxes,
}: {
  group: Group
  inboxes: InboxOption[]
  onClose: () => void
  onSave: () => void
  onRefreshInboxes: () => Promise<InboxOption[]>
}) {
  const { toast } = useToast()
  const [name, setName] = useState(group.name)
  const [saving, setSaving] = useState(false)
  const [selectedInboxIds, setSelectedInboxIds] = useState<string[]>(
    inboxes.filter(i => i.clientId === group.clientId && (group.inboxes || []).some(gi => gi.id === i.id)).map(i => i.id)
  )

  const clientInboxes = useMemo(
    () => inboxes.filter(i => i.clientId === group.clientId),
    [inboxes, group.clientId]
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) { toast('Group name is required', 'error'); return }
    setSaving(true)
    try {
      const res = await fetch(`/api/groups/${group.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), inboxIds: selectedInboxIds }),
      })
      if (!res.ok) { const err = await res.json(); toast(err.error || 'Save failed', 'error'); return }

      toast('Group updated', 'success')
      onSave()
      onClose()
    } catch { toast('Network error', 'error') }
    finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-lg" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">✏️ Edit Group</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Client</label>
                <div className="form-input" style={{ background: 'var(--bg-secondary)', color: 'var(--text-muted)', cursor: 'not-allowed' }}>{group.client.name}</div>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Group Name *</label>
                <input className="form-input" required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Batch A, Wave 1..." />
              </div>
            </div>

            <GroupInboxSelector
              clientId={group.clientId}
              clientInboxes={clientInboxes}
              selectedInboxIds={selectedInboxIds}
              onChangeSelected={setSelectedInboxIds}
              onRefreshInboxes={onRefreshInboxes}
            />
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : `Save Changes (${selectedInboxIds.length})`}
            </button>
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

  const refreshInboxes = useCallback(async (): Promise<InboxOption[]> => {
    const ix = await fetch('/api/inboxes').then(r => r.json())
    const list = Array.isArray(ix) ? ix : []
    setInboxes(list)
    return list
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
        <CreateGroupModal clients={clients} inboxes={inboxes} onClose={() => setShowModal(false)} onSave={fetchAll} onRefreshInboxes={refreshInboxes} />
      )}
      {editGroupData && (
        <EditGroupModal group={editGroupData} inboxes={inboxes} onClose={() => setEditGroupData(null)} onSave={fetchAll} onRefreshInboxes={refreshInboxes} />
      )}
    </>
  )
}
