'use client'
import { useState, useEffect, useCallback, useMemo } from 'react'
import { useToast } from '@/components/ToastProvider'
import CsvUploadCard from '@/components/CsvUploadCard'
import type { CsvEmailEntry } from '@/lib/csvEmails'

interface RecipientList {
  id: string
  name: string
  description?: string
  authorizationConfirmed: boolean
  authorizedClientName?: string | null
  authorizedBy?: string | null
  authorizationTimestamp?: string | null
  createdAt: string
  updatedAt: string
  _count: { recipients: number }
}

function formatAuthorizationText(list: RecipientList): string | null {
  if (!list.authorizationConfirmed || !list.authorizedBy || !list.authorizedClientName) {
    return null
  }
  const dateStr = list.authorizationTimestamp
    ? new Date(list.authorizationTimestamp).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'N/A'
  return `Authorized by ${list.authorizedBy} for ${list.authorizedClientName} on ${dateStr}`
}

interface Recipient {
  id: string
  email: string
  name?: string
  status: string
  recipientListId?: string
}

// ── Create / Edit List Modal ───────────────────────────────────────────────────
interface AllRecipient {
  id: string
  email: string
  name?: string | null
  recipientListId?: string | null
  recipientList?: { id: string; name: string } | null
}

const MAX_VISIBLE_ROWS = 300 // rows rendered at once; search narrows the rest

function ListModal({ existing, onClose, onSave }: {
  existing?: RecipientList | null
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const [name, setName] = useState(existing?.name || '')
  const [description, setDescription] = useState(existing?.description || '')
  const [saving, setSaving] = useState(false)
  const [allRecipients, setAllRecipients] = useState<AllRecipient[]>([])
  const [loading, setLoading] = useState(true)
  const [initialIds, setInitialIds] = useState<Set<string>>(new Set())
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [tab, setTab] = useState<'all' | 'selected' | 'unassigned'>('all')
  const [search, setSearch] = useState('')
  const [newEntries, setNewEntries] = useState<CsvEmailEntry[]>([])
  const [csvSummary, setCsvSummary] = useState<{ total: number; matched: number } | null>(null)
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false)
  const [authorizedClientName, setAuthorizedClientName] = useState(existing?.authorizedClientName || '')
  const [authorizedBy, setAuthorizedBy] = useState(existing?.authorizedBy || '')
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetch('/api/recipients')
      .then(r => r.json())
      .then((data: AllRecipient[]) => {
        if (cancelled) return
        const list = Array.isArray(data) ? data : []
        setAllRecipients(list)
        const inList = new Set(existing ? list.filter(r => r.recipientListId === existing.id).map(r => r.id) : [])
        setInitialIds(inList)
        setSelectedIds(new Set(inList))
      })
      .catch(() => toast('Could not load recipients', 'error'))
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [existing, toast])

  const unassignedCount = useMemo(() => allRecipients.filter(r => !r.recipientListId).length, [allRecipients])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allRecipients.filter(r => {
      if (tab === 'selected' && !selectedIds.has(r.id)) return false
      if (tab === 'unassigned' && r.recipientListId) return false
      return !q || r.email.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q)
    })
  }, [allRecipients, tab, search, selectedIds])

  const toAdd = useMemo(() => [...selectedIds].filter(id => !initialIds.has(id)), [selectedIds, initialIds])
  const toRemove = useMemo(() => [...initialIds].filter(id => !selectedIds.has(id)), [selectedIds, initialIds])
  const movingCount = useMemo(() => {
    const ids = new Set(toAdd)
    return allRecipients.filter(r => ids.has(r.id) && r.recipientListId && r.recipientListId !== existing?.id).length
  }, [toAdd, allRecipients, existing])
  const addingCount = toAdd.length + newEntries.length
  const needsAttestation = addingCount > 0
  const allVisibleSelected = visible.length > 0 && visible.every(r => selectedIds.has(r.id))

  const toggle = (id: string) => setSelectedIds(prev => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id); else next.add(id)
    return next
  })

  const toggleVisible = () => setSelectedIds(prev => {
    const next = new Set(prev)
    for (const r of visible) { if (allVisibleSelected) next.delete(r.id); else next.add(r.id) }
    return next
  })

  const handleCsv = (entries: CsvEmailEntry[]) => {
    const byEmail = new Map(allRecipients.map(r => [r.email.toLowerCase(), r.id]))
    const matched: string[] = []
    const missing: CsvEmailEntry[] = []
    for (const entry of entries) {
      const id = byEmail.get(entry.email)
      if (id) matched.push(id); else missing.push(entry)
    }
    setSelectedIds(prev => new Set([...prev, ...matched]))
    setNewEntries(missing)
    setCsvSummary({ total: entries.length, matched: matched.length })
    toast(`Parsed ${entries.length} email${entries.length !== 1 ? 's' : ''} from CSV`, 'success')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    if (!name.trim()) { toast('Name is required', 'error'); return }
    if (needsAttestation && (!authorizationConfirmed || !authorizedClientName.trim() || !authorizedBy.trim())) {
      const msg = 'Please tick the authorization checkbox and fill in both Client organization and Authorized by (name).'
      setFormError(msg)
      toast(msg, 'error')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(existing ? `/api/recipient-lists/${existing.id}` : '/api/recipient-lists', {
        method: existing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
      })
      const list = await res.json()
      if (!res.ok) { toast(list.error || 'Failed', 'error'); return }
      const listId: string = existing?.id || list.id

      const parts: string[] = []
      if (addingCount > 0) {
        const emailById = new Map(allRecipients.map(r => [r.id, r.email]))
        const entries = [
          ...toAdd.map(id => ({ email: emailById.get(id) || '' })).filter(x => x.email),
          ...newEntries.map(x => ({ email: x.email, name: x.name || undefined })),
        ]
        const addRes = await fetch(`/api/recipient-lists/${listId}/recipients`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            entries,
            authorizationConfirmed,
            authorizedClientName: authorizedClientName.trim(),
            authorizedBy: authorizedBy.trim(),
          }),
        })
        const addData = await addRes.json()
        if (!addRes.ok) {
          const msg = `List saved, but adding recipients failed: ${addData.error || 'error'}`
          setFormError(msg)
          toast(msg, 'error')
          onSave()
          return
        }
        if (addData.created) parts.push(`${addData.created} new`)
        if (addData.assigned) parts.push(`${addData.assigned} added`)
      }
      if (toRemove.length > 0) {
        const rmRes = await fetch('/api/recipients/bulk-actions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'unassign', ids: toRemove }),
        })
        if (!rmRes.ok) toast('Some recipients could not be removed from the list', 'error')
        else parts.push(`${toRemove.length} removed`)
      }
      toast(`${existing ? 'List updated' : 'List created'}${parts.length ? ` · ${parts.join(', ')}` : ''}`, 'success')
      onSave(); onClose()
    } catch {
      toast('Network error', 'error')
    } finally { setSaving(false) }
  }

  const tabBtn = (key: typeof tab, label: string) => (
    <button type="button" onClick={() => setTab(key)} style={{
      padding: '4px 12px', borderRadius: 999, fontSize: 12, fontWeight: 600, cursor: 'pointer',
      border: `1px solid ${tab === key ? 'var(--accent)' : 'var(--border)'}`,
      background: tab === key ? 'var(--accent)' : 'transparent',
      color: tab === key ? '#fff' : 'var(--text-muted)',
    }}>{label}</button>
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 640 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">{existing ? '✏️ Edit List' : 'Create Recipient List'}</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="two-col" style={{ gap: 12 }}>
              <div className="form-group">
                <label className="form-label">List Name *</label>
                <input className="form-input" required value={name}
                  onChange={e => setName(e.target.value)} placeholder="e.g. HR Announcements — Oct 2026" autoFocus />
              </div>
              <div className="form-group">
                <label className="form-label">Description (optional)</label>
                <input className="form-input" value={description}
                  onChange={e => setDescription(e.target.value)} placeholder="Short description of this list" />
              </div>
            </div>

            <CsvUploadCard
              title="Upload Recipient CSV"
              description="Auto-select matching recipients from a CSV file and add emails not yet in the system"
              onParsed={handleCsv}>
              {csvSummary && (
                <>
                  <span>{csvSummary.total} email{csvSummary.total !== 1 ? 's' : ''} in file · <strong>{csvSummary.matched}</strong> existing recipient{csvSummary.matched !== 1 ? 's' : ''} selected below</span>
                  {newEntries.length > 0 && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span><strong>{newEntries.length}</strong> new recipient{newEntries.length !== 1 ? 's' : ''} will be created in this list</span>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setNewEntries([])}>Don&apos;t create</button>
                    </span>
                  )}
                </>
              )}
            </CsvUploadCard>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <label className="form-label" style={{ marginBottom: 0 }}>
                Assigned Recipients ({selectedIds.size} / {allRecipients.length})
              </label>
              <button type="button" className="btn btn-ghost btn-sm" onClick={toggleVisible} disabled={visible.length === 0}>
                {allVisibleSelected ? 'Deselect Visible' : 'Select Visible'}
              </button>
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
              {tabBtn('all', `All (${allRecipients.length})`)}
              {tabBtn('selected', `Selected (${selectedIds.size})`)}
              {tabBtn('unassigned', `Unassigned (${unassignedCount})`)}
            </div>
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, marginBottom: 14 }}>
              <div style={{ padding: 8, borderBottom: '1px solid var(--border)' }}>
                <input className="form-input" style={{ marginBottom: 0 }} placeholder="Search recipients..."
                  value={search} onChange={e => setSearch(e.target.value)} />
              </div>
              <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                {loading ? (
                  <div className="empty-state" style={{ padding: 20 }}><div className="spinner" /></div>
                ) : visible.length === 0 ? (
                  <div className="empty-state" style={{ padding: 20, fontSize: 13 }}>
                    {allRecipients.length === 0 ? 'No recipients yet. Upload a CSV above to add some.' : 'No recipients match.'}
                  </div>
                ) : (
                  <>
                    {visible.slice(0, MAX_VISIBLE_ROWS).map(r => {
                      const otherList = r.recipientListId && r.recipientListId !== existing?.id ? r.recipientList?.name || 'another list' : null
                      return (
                        <label key={r.id} style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', cursor: 'pointer',
                          borderBottom: '1px solid var(--border)',
                          background: selectedIds.has(r.id) ? 'rgba(99,102,241,0.06)' : 'transparent',
                        }}>
                          <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggle(r.id)} />
                          <span className="font-mono" style={{ fontSize: 13, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {r.email}
                            {r.name && <span style={{ color: 'var(--text-muted)', fontFamily: 'inherit' }}> · {r.name}</span>}
                          </span>
                          {otherList && (
                            <span className="badge badge-sm" style={{ fontSize: 10, flexShrink: 0 }} title="Selecting moves this recipient into this list">
                              in {otherList}
                            </span>
                          )}
                        </label>
                      )
                    })}
                    {visible.length > MAX_VISIBLE_ROWS && (
                      <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text-muted)' }}>
                        Showing first {MAX_VISIBLE_ROWS} of {visible.length}. Search to narrow; Select Visible covers all {visible.length}.
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
            {movingCount > 0 && (
              <p style={{ fontSize: 12, color: 'var(--warning)', marginTop: -6, marginBottom: 12 }}>
                ⚠ {movingCount} selected recipient{movingCount !== 1 ? 's are' : ' is'} in another list and will be moved here.
              </p>
            )}

            {needsAttestation && (
              <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', background: 'var(--bg-secondary, rgba(99,102,241,0.04))' }}>
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer', fontSize: 12.5, lineHeight: 1.5, marginBottom: 12 }}>
                  <input type="checkbox" checked={authorizationConfirmed}
                    onChange={e => { setAuthorizationConfirmed(e.target.checked); if (formError) setFormError('') }}
                    style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, cursor: 'pointer' }} />
                  <span>
                    I confirm these recipients are employees of the client organization named below, and that the client has authorized Evawarm to send internal staff email to them.
                  </span>
                </label>
                <div className="two-col" style={{ gap: 10 }}>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="edit-auth-client-org">Client organization *</label>
                    <input id="edit-auth-client-org" type="text" className="form-input" maxLength={255}
                      value={authorizedClientName} placeholder="e.g. Acme Corp"
                      onChange={e => { setAuthorizedClientName(e.target.value); if (formError) setFormError('') }} />
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" htmlFor="edit-auth-by-name">Authorized by (name) *</label>
                    <input id="edit-auth-by-name" type="text" className="form-input" maxLength={255}
                      value={authorizedBy} placeholder="e.g. Jane Doe"
                      onChange={e => { setAuthorizedBy(e.target.value); if (formError) setFormError('') }} />
                  </div>
                </div>
              </div>
            )}
            {formError && (
              <p role="alert" style={{ color: '#ef4444', fontSize: 12, marginTop: 10, marginBottom: 0, fontWeight: 500 }}>⚠ {formError}</p>
            )}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary"
              disabled={saving || loading || (needsAttestation && (!authorizationConfirmed || !authorizedClientName.trim() || !authorizedBy.trim()))}>
              {saving ? 'Saving...' : existing ? `Save Changes (${selectedIds.size + newEntries.length})` : `Create List${selectedIds.size + newEntries.length > 0 ? ` (${selectedIds.size + newEntries.length})` : ''}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Add Recipients Modal ───────────────────────────────────────────────────────
function AddRecipientsModal({ list, onClose, onSave }: {
  list: RecipientList
  onClose: () => void
  onSave: () => void
}) {
  const { toast } = useToast()
  const [raw, setRaw] = useState('')
  const [format, setFormat] = useState<'email' | 'manual' | 'csv'>('email')
  const [saving, setSaving] = useState(false)
  const [csvEntries, setCsvEntries] = useState<{ email: string; name: string }[]>([])
  const [csvError, setCsvError] = useState('')
  const [authorizationConfirmed, setAuthorizationConfirmed] = useState(false)
  const [authorizedClientName, setAuthorizedClientName] = useState('')
  const [authorizedBy, setAuthorizedBy] = useState('')
  const [formError, setFormError] = useState('')

  const parsed = useMemo(() => {
    if (format === 'csv') return csvEntries
    return raw.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const parts = line.split(',').map(p => p.trim())
      if (format === 'email') return { email: parts[0] || '', name: '' }
      return { email: parts[0] || '', name: parts[1] || '' }
    })
  }, [raw, format, csvEntries])

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCsvError('')
    setCsvEntries([])
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (evt) => {
      const text = evt.target?.result as string
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
      if (lines.length < 2) { setCsvError('CSV must have a header row and at least one data row'); return }
      const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, '').toLowerCase())
      const emailCol = headers.findIndex(h => h === 'emails' || h === 'email')
      const nameCol  = headers.findIndex(h => h === 'first name' || h === 'firstname' || h === 'first_name' || h === 'name')
      if (emailCol === -1) { setCsvError('CSV must have an "Emails" column'); return }
      const entries = lines.slice(1).map(line => {
        const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''))
        return { email: cols[emailCol] || '', name: nameCol >= 0 ? (cols[nameCol] || '') : '' }
      }).filter(e => e.email.includes('@'))
      if (entries.length === 0) { setCsvError('No valid email rows found in CSV'); return }
      setCsvEntries(entries)
      toast(`Parsed ${entries.length} rows from CSV`, 'success')
    }
    reader.readAsText(file)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError('')
    if (!parsed.length) {
      setFormError('Please enter or upload at least one recipient.')
      toast('No entries entered', 'error')
      return
    }
    if (!authorizationConfirmed || !authorizedClientName.trim() || !authorizedBy.trim()) {
      const msg = 'Please tick the authorization checkbox and fill in both Client organization and Authorized by (name).'
      setFormError(msg)
      toast(msg, 'error')
      return
    }
    setSaving(true)
    try {
      const res = await fetch(`/api/recipient-lists/${list.id}/recipients`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          entries: parsed,
          authorizationConfirmed,
          authorizedClientName: authorizedClientName.trim(),
          authorizedBy: authorizedBy.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        const errMsg = data.error || 'Upload failed'
        setFormError(errMsg)
        toast(errMsg, 'error')
        return
      }
      toast(
        `Created: ${data.created ?? 0}, Assigned: ${data.assigned ?? 0}, Skipped: ${data.skipped ?? 0}`,
        'success'
      )
      onSave(); onClose()
    } catch {
      setFormError('Network error')
      toast('Network error', 'error')
    } finally { setSaving(false) }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">Add Recipients to &quot;{list.name}&quot;</h2>
          <button className="btn btn-ghost" onClick={onClose}>✕</button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Input Format</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className={`btn btn-sm ${format === 'email' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFormat('email')}>Email only</button>
                <button type="button" className={`btn btn-sm ${format === 'manual' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFormat('manual')}>Email, Name</button>
                <button type="button" className={`btn btn-sm ${format === 'csv' ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setFormat('csv')}>📂 Upload CSV</button>
              </div>
            </div>

            {format === 'csv' ? (
              <div className="form-group">
                <label className="form-label">CSV File (columns: <code>First Name</code>, <code>Emails</code>)</label>
                <input type="file" accept=".csv,text/csv" onChange={handleCsvFile}
                  style={{ fontSize: 13, padding: '8px 0' }} />
                {csvError && <p style={{ color: '#ef4444', fontSize: 12, marginTop: 6 }}>⚠ {csvError}</p>}
                {csvEntries.length > 0 && (
                  <div style={{ marginTop: 10, maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 6 }}>
                    <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)' }}>
                          <th style={{ padding: '5px 10px', textAlign: 'left' }}>Email</th>
                          <th style={{ padding: '5px 10px', textAlign: 'left' }}>First Name</th>
                        </tr>
                      </thead>
                      <tbody>
                        {csvEntries.slice(0, 20).map((e, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                            <td style={{ padding: '4px 10px' }}>{e.email}</td>
                            <td style={{ padding: '4px 10px', color: 'var(--text-muted)' }}>{e.name || '—'}</td>
                          </tr>
                        ))}
                        {csvEntries.length > 20 && (
                          <tr><td colSpan={2} style={{ padding: '4px 10px', color: 'var(--text-muted)' }}>...and {csvEntries.length - 20} more</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="text-muted text-sm mt-2">{csvEntries.length} row{csvEntries.length !== 1 ? 's' : ''} parsed from CSV</p>
              </div>
            ) : (
              <div className="form-group">
                <label className="form-label">
                  {format === 'manual' ? 'One entry per line: email, name' : 'Email Addresses (one per line) *'}
                </label>
                <textarea className="form-textarea" required rows={8} value={raw}
                  onChange={e => setRaw(e.target.value)}
                  placeholder={format === 'manual'
                    ? 'john@example.com, John Smith\njane@example.com, Jane Doe'
                    : 'john@example.com\njane@example.com'} />
                <p className="text-muted text-sm mt-2">
                  {parsed.length} entr{parsed.length !== 1 ? 'ies' : 'y'} entered
                </p>
              </div>
            )}

            <div style={{
              background: 'rgba(59,130,246,0.08)', border: '1px solid rgba(59,130,246,0.2)',
              borderRadius: 8, padding: '10px 14px', fontSize: 12, color: 'var(--color-muted)',
              marginBottom: 14,
            }}>
              💡 Existing recipients will be assigned to this list. Duplicates within the list are skipped.
            </div>

            {/* Authorization Attestation */}
            <div style={{
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '14px 16px',
              background: 'var(--bg-secondary, rgba(99,102,241,0.04))',
            }}>
              <label style={{
                display: 'flex', alignItems: 'flex-start', gap: 10,
                cursor: 'pointer', fontSize: 12.5, lineHeight: 1.5, marginBottom: 12,
              }}>
                <input
                  type="checkbox"
                  checked={authorizationConfirmed}
                  onChange={e => {
                    setAuthorizationConfirmed(e.target.checked)
                    if (formError) setFormError('')
                  }}
                  style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0, cursor: 'pointer' }}
                />
                <span>
                  I confirm these recipients are employees of the client organization named below, and that the client has authorized Evawarm to send internal staff email to them.
                </span>
              </label>

              <div className="two-col" style={{ gap: 10 }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="auth-client-org">Client organization *</label>
                  <input
                    id="auth-client-org"
                    type="text"
                    className="form-input"
                    required
                    maxLength={255}
                    value={authorizedClientName}
                    onChange={e => {
                      setAuthorizedClientName(e.target.value)
                      if (formError) setFormError('')
                    }}
                    placeholder="e.g. Acme Corp"
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="auth-by-name">Authorized by (name) *</label>
                  <input
                    id="auth-by-name"
                    type="text"
                    className="form-input"
                    required
                    maxLength={255}
                    value={authorizedBy}
                    onChange={e => {
                      setAuthorizedBy(e.target.value)
                      if (formError) setFormError('')
                    }}
                    placeholder="e.g. Jane Doe"
                  />
                </div>
              </div>

              {formError && (
                <p role="alert" style={{ color: '#ef4444', fontSize: 12, marginTop: 10, marginBottom: 0, fontWeight: 500 }}>
                  ⚠ {formError}
                </p>
              )}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={
                saving ||
                parsed.length === 0 ||
                !authorizationConfirmed ||
                !authorizedClientName.trim() ||
                !authorizedBy.trim()
              }
            >
              {saving ? 'Adding...' : `Add ${parsed.length || ''} Recipient${parsed.length !== 1 ? 's' : ''}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── List Detail Slide-Over Panel ───────────────────────────────────────────────
function ListDetailPanel({ list, onClose, onRefresh }: {
  list: RecipientList
  onClose: () => void
  onRefresh: () => void
}) {
  const { toast } = useToast()
  const [recipients, setRecipients] = useState<Recipient[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showAdd, setShowAdd] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const fetchRecipients = useCallback(async () => {
    setLoading(true)
    const res = await fetch(`/api/recipient-lists/${list.id}/recipients`)
    const data = await res.json()
    setRecipients(Array.isArray(data) ? data : [])
    setLoading(false)
  }, [list.id])

  useEffect(() => { fetchRecipients() }, [fetchRecipients])

  const filtered = useMemo(() => {
    if (!search) return recipients
    const q = search.toLowerCase()
    return recipients.filter(r => r.email.toLowerCase().includes(q) || (r.name || '').toLowerCase().includes(q))
  }, [recipients, search])

  const removeFromList = async (id: string, email: string) => {
    if (!confirm(`Remove ${email} from this list? The recipient record is kept.`)) return
    await fetch(`/api/recipients/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipientListId: null }),
    })
    toast('Removed from list', 'success')
    fetchRecipients()
    onRefresh()
  }

  const deleteRecipient = async (id: string, email: string) => {
    if (!confirm(`Permanently delete ${email}? All scheduled emails for this recipient will also be deleted.`)) return
    const res = await fetch(`/api/recipients/${id}`, { method: 'DELETE' })
    if (!res.ok) { const err = await res.json(); toast(err.error || 'Delete failed', 'error'); return }
    toast(`${email} deleted`, 'success')
    fetchRecipients()
    onRefresh()
  }

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const s = new Set(prev)
      s.has(id) ? s.delete(id) : s.add(id)
      return s
    })
  }

  const bulkRemove = async () => {
    if (!confirm(`Remove ${selectedIds.size} recipient(s) from this list? They stay in the system.`)) return
    await Promise.all([...selectedIds].map(id =>
      fetch(`/api/recipients/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientListId: null }),
      })
    ))
    toast(`Removed ${selectedIds.size} from list`, 'success')
    setSelectedIds(new Set())
    fetchRecipients()
    onRefresh()
  }

  const bulkDelete = async () => {
    if (!confirm(`Permanently delete ${selectedIds.size} recipient(s)? This cannot be undone.`)) return
    await Promise.all([...selectedIds].map(id => fetch(`/api/recipients/${id}`, { method: 'DELETE' })))
    toast(`Deleted ${selectedIds.size} recipient(s)`, 'success')
    setSelectedIds(new Set())
    fetchRecipients()
    onRefresh()
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 100,
      background: 'rgba(0,0,0,0.4)',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end',
    }} onClick={onClose}>
      <div style={{
        width: 480, maxWidth: '95vw', height: '100vh',
        background: 'var(--bg-card, var(--color-surface))',
        boxShadow: '-4px 0 24px rgba(0,0,0,0.2)',
        display: 'flex', flexDirection: 'column', overflow: 'hidden',
      }} onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ padding: '20px 24px', borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>📋 {list.name}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {list._count.recipients} recipient{list._count.recipients !== 1 ? 's' : ''}
                {list.description && ` · ${list.description}`}
              </div>
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setShowAdd(true)}>+ Add</button>
            <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
          </div>
          {(() => {
            const authText = formatAuthorizationText(list)
            return (
              <div style={{
                marginTop: 10,
                padding: '7px 10px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 500,
                background: authText ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.12)',
                border: `1px solid ${authText ? 'rgba(16,185,129,0.25)' : 'rgba(245,158,11,0.3)'}`,
                color: authText ? '#10b981' : '#f59e0b',
              }}>
                {authText ? `✓ ${authText}` : '⚠ Not authorized — upload recipients with authorization attestation before sending'}
              </div>
            )
          })()}
        </div>

        {/* Search */}
        <div style={{ padding: '12px 24px', borderBottom: '1px solid var(--border)' }}>
          <input className="form-input" style={{ marginBottom: 0 }}
            placeholder="Search email or name…" value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {/* Bulk action bar */}
        {selectedIds.size > 0 && (
          <div style={{ padding: '8px 24px', background: 'rgba(99,102,241,0.08)', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, flex: 1, fontWeight: 600, color: 'var(--accent)' }}>{selectedIds.size} selected</span>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={bulkRemove} title="Remove from list (kept in system)">Remove from List</button>
            <button className="btn btn-danger btn-sm" style={{ fontSize: 11 }} onClick={bulkDelete} title="Permanently delete recipients">Delete Permanently</button>
            <button className="btn btn-ghost btn-sm" style={{ fontSize: 11 }} onClick={() => setSelectedIds(new Set())}>✕ Clear</button>
          </div>
        )}

        {/* Select-all strip */}
        {!loading && filtered.length > 0 && (
          <div style={{ padding: '6px 24px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10, fontSize: 11, color: 'var(--text-muted)' }}>
            <input type="checkbox"
              checked={filtered.length > 0 && filtered.every(r => selectedIds.has(r.id))}
              onChange={() => {
                if (filtered.every(r => selectedIds.has(r.id))) {
                  setSelectedIds(new Set())
                } else {
                  setSelectedIds(new Set(filtered.map(r => r.id)))
                }
              }}
              style={{ cursor: 'pointer' }}
            />
            <span>Select all visible · <em>Remove</em> = keep in system · <em>Delete</em> = permanent</span>
          </div>
        )}

        {/* Recipient list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
          {loading ? (
            <div className="empty-state"><div className="spinner" /></div>
          ) : filtered.length === 0 ? (
            <div className="empty-state" style={{ padding: 32 }}>
              <p>{search ? 'No recipients match your search.' : 'No recipients in this list yet.'}</p>
              {!search && (
                <button className="btn btn-primary btn-sm" style={{ marginTop: 12 }} onClick={() => setShowAdd(true)}>
                  + Add Recipients
                </button>
              )}
            </div>
          ) : filtered.map(r => (
            <div key={r.id} style={{
              display: 'flex', alignItems: 'center', gap: 10,
              padding: '10px 24px', borderBottom: '1px solid var(--border)',
              background: selectedIds.has(r.id) ? 'rgba(99,102,241,0.04)' : 'transparent',
            }}>
              <input type="checkbox" checked={selectedIds.has(r.id)} onChange={() => toggleSelect(r.id)}
                style={{ cursor: 'pointer', flexShrink: 0 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'monospace', fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {r.email}
                </div>
                {r.name && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.name}</div>}
              </div>
              <span className={`badge ${r.status === 'active' ? 'badge-success' : 'badge-muted'}`} style={{ fontSize: 10 }}>
                {r.status}
              </span>
              <button className="btn btn-ghost btn-sm" style={{ fontSize: 11, color: 'var(--text-muted)' }}
                onClick={() => removeFromList(r.id, r.email)} title="Remove from list (stays in system)">Remove</button>
              <button className="btn btn-danger btn-sm" style={{ fontSize: 11 }}
                onClick={() => deleteRecipient(r.id, r.email)} title="Permanently delete this recipient">Delete</button>
            </div>
          ))}
        </div>
      </div>

      {showAdd && (
        <AddRecipientsModal list={list} onClose={() => setShowAdd(false)}
          onSave={() => { fetchRecipients(); onRefresh() }} />
      )}
    </div>
  )
}

// ── List Box Card ──────────────────────────────────────────────────────────────
function ListCard({ list, onSelect, onRename, onDelete }: {
  list: RecipientList
  onSelect: () => void
  onRename: () => void
  onDelete: () => void
}) {
  return (
    <div
      style={{
        background: 'var(--bg-card, var(--color-surface))',
        border: '1.5px solid var(--border)',
        borderRadius: 14, padding: 20,
        display: 'flex', flexDirection: 'column', gap: 12,
        transition: 'box-shadow 0.2s, border-color 0.2s',
      }}
      onMouseEnter={e => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = 'var(--accent)'
        el.style.boxShadow = '0 4px 16px rgba(99,102,241,0.15)'
      }}
      onMouseLeave={e => {
        const el = e.currentTarget as HTMLDivElement
        el.style.borderColor = 'var(--border)'
        el.style.boxShadow = 'none'
      }}
    >
      {/* Icon + Name */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{
          width: 46, height: 46, borderRadius: 12,
          background: 'linear-gradient(135deg, var(--accent), #8b5cf6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 22, flexShrink: 0,
        }}>📋</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {list.name}
          </div>
          {list.description && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {list.description}
            </div>
          )}
        </div>
      </div>

      {/* Count pill */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8,
        padding: '8px 12px', borderRadius: 8, background: 'rgba(99,102,241,0.07)',
      }}>
        <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent)' }}>
          {list._count.recipients}
        </span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
          recipient{list._count.recipients !== 1 ? 's' : ''}
        </span>
      </div>

      {/* Authorization attestation status */}
      {(() => {
        const authText = formatAuthorizationText(list)
        return (
          <div style={{
            padding: '7px 10px',
            borderRadius: 8,
            fontSize: 11.5,
            lineHeight: 1.4,
            fontWeight: 500,
            background: authText ? 'rgba(16,185,129,0.09)' : 'rgba(245,158,11,0.1)',
            border: `1px solid ${authText ? 'rgba(16,185,129,0.25)' : 'rgba(245,158,11,0.3)'}`,
            color: authText ? '#10b981' : '#f59e0b',
          }}>
            {authText ? `✓ ${authText}` : '⚠ Not authorized — upload with attestation to send'}
          </div>
        )
      })()}

      {/* Footer actions */}
      <div style={{ display: 'flex', gap: 8, paddingTop: 4, borderTop: '1px solid var(--border)' }}>
        <button className="btn btn-primary btn-sm" style={{ flex: 1 }} onClick={onSelect}>View / Add</button>
        <button className="btn btn-ghost btn-sm" onClick={onRename}>✏ Edit</button>
        <button className="btn btn-danger btn-sm" onClick={onDelete}>🗑</button>
      </div>
    </div>
  )
}

// ── Main Page ──────────────────────────────────────────────────────────────────
export default function RecipientListsPage() {
  const { toast } = useToast()
  const [lists, setLists] = useState<RecipientList[]>([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<'create' | null>(null)
  const [renamingList, setRenamingList] = useState<RecipientList | null>(null)
  const [selectedListId, setSelectedListId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const selectedList = useMemo(
    () => lists.find(l => l.id === selectedListId) || null,
    [lists, selectedListId]
  )

  const fetchLists = useCallback(async () => {
    const res = await fetch('/api/recipient-lists')
    const data = await res.json()
    setLists(Array.isArray(data) ? data : [])
    setLoading(false)
  }, [])

  useEffect(() => { fetchLists() }, [fetchLists])

  const deleteList = async (list: RecipientList) => {
    if (!confirm(
      `Delete list "${list.name}"? The ${list._count.recipients} recipient record(s) will be kept but unassigned from this list.`
    )) return
    const res = await fetch(`/api/recipient-lists/${list.id}`, { method: 'DELETE' })
    if (!res.ok) { const err = await res.json(); toast(err.error || 'Delete failed', 'error'); return }
    toast(`List "${list.name}" deleted`, 'success')
    if (selectedListId === list.id) setSelectedListId(null)
    fetchLists()
  }

  const filtered = useMemo(() => {
    if (!search) return lists
    const q = search.toLowerCase()
    return lists.filter(l =>
      l.name.toLowerCase().includes(q) ||
      (l.description || '').toLowerCase().includes(q)
    )
  }, [lists, search])

  const totalRecipients = lists.reduce((sum, l) => sum + l._count.recipients, 0)

  return (
    <>
      <div className="page-header">
        <h1 className="page-title">Recipient Lists</h1>
        <p className="page-subtitle">
          Global recipient lists — reusable across all clients ·{' '}
          {lists.length} list{lists.length !== 1 ? 's' : ''} · {totalRecipients} total recipients
        </p>
      </div>

      <div className="page-body">
        {/* Toolbar */}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 20 }}>
          <input
            className="form-input"
            style={{ maxWidth: 240, marginBottom: 0 }}
            placeholder="Search lists…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <div style={{ flex: 1 }} />
          <button className="btn btn-primary" onClick={() => setModal('create')}>+ New List</button>
        </div>

        {loading ? (
          <div className="empty-state"><div className="spinner" /></div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <p>{search ? 'No lists match your search.' : 'No recipient lists yet. Create your first list!'}</p>
            {!search && (
              <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => setModal('create')}>
                + New List
              </button>
            )}
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: 16,
          }}>
            {filtered.map(list => (
              <ListCard
                key={list.id}
                list={list}
                onSelect={() => setSelectedListId(list.id)}
                onRename={() => setRenamingList(list)}
                onDelete={() => deleteList(list)}
              />
            ))}
          </div>
        )}
      </div>

      {modal === 'create' && (
        <ListModal onClose={() => setModal(null)} onSave={fetchLists} />
      )}
      {renamingList && (
        <ListModal existing={renamingList} onClose={() => setRenamingList(null)} onSave={fetchLists} />
      )}
      {selectedList && (
        <ListDetailPanel
          list={selectedList}
          onClose={() => setSelectedListId(null)}
          onRefresh={fetchLists}
        />
      )}
    </>
  )
}

