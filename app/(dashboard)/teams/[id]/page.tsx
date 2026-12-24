'use client'
import { useState, useEffect, useCallback, useMemo, Suspense } from 'react'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useToast } from '@/components/ToastProvider'
import { formatDateDDMMYY } from '@/lib/dateFormat'

interface AssignedInbox {
  id: string
  email: string
  clientId: string
  clientName?: string
  groupId?: string | null
  provider: string
  connectionStatus: string
  status: string
  isDemo: boolean
  connectedAt?: string | null
  lastChecked?: string | null
  createdAt?: string
  hasOauthToken: boolean
  group?: { name: string } | null
  defaultMessageSet?: { id: string; name: string; subject: string } | null
}

interface TeamMemberDetail {
  id: string
  name: string
  email?: string | null
  role?: string | null
  status: string
  inboxes: AssignedInbox[]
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

function TeamMemberDetailContent() {
  const params = useParams<{ id: string }>()
  const id = params?.id
  const searchParams = useSearchParams()
  const router = useRouter()
  const { toast } = useToast()

  const [member, setMember] = useState<TeamMemberDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [filterClient, setFilterClient] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterProvider, setFilterProvider] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<{
    checked: number
    connected: number
    disconnected: number
    details: { email: string; status: string; reason?: string }[]
  } | null>(null)

  useEffect(() => {
    const success = searchParams.get('success')
    const error = searchParams.get('error')
    if (success) toast(success, 'success')
    if (error) toast(error, 'error')
  }, [searchParams, toast])

  const fetchMember = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      const res = await fetch(`/api/teams/${id}`)
      if (res.status === 404) {
        setMember(null)
        setLoading(false)
        return
      }
      const data = await res.json()
      setMember(data && !data.error ? data : null)
    } catch {
      toast('Failed to load team member', 'error')
    } finally {
      setLoading(false)
    }
  }, [id, toast])

  useEffect(() => { fetchMember() }, [fetchMember])

  const verifyConnections = async () => {
    if (!id) return
    setVerifying(true)
    setVerifyResult(null)
    try {
      const res = await fetch(`/api/inboxes/verify?teamMemberId=${encodeURIComponent(id)}`, { method: 'POST' })
      const data = await res.json()
      if (!res.ok) { toast(data.error || 'Verify failed', 'error'); return }
      setVerifyResult(data)
      if (data.disconnected > 0) {
        toast(`⚠ ${data.disconnected} inbox${data.disconnected !== 1 ? 'es' : ''} need reconnecting`, 'error')
      } else if (data.checked === 0) {
        toast('No Gmail inboxes assigned to check', 'info' as 'success')
      } else {
        toast(`✅ All ${data.connected} Gmail inbox${data.connected !== 1 ? 'es' : ''} verified OK`, 'success')
      }
      await fetchMember()
    } catch { toast('Network error during verify', 'error') }
    finally { setVerifying(false) }
  }

  const demoConnect = async (ix: AssignedInbox) => {
    await fetch(`/api/inboxes/${ix.id}/connect`, { method: 'POST' })
    toast('Demo connected', 'success')
    fetchMember()
  }

  const disconnectInbox = async (ix: AssignedInbox) => {
    if (!confirm(`Disconnect Gmail for ${ix.email}?`)) return
    await fetch(`/api/inboxes/${ix.id}/disconnect`, { method: 'POST' })
    toast('Gmail disconnected', 'success')
    fetchMember()
  }

  const unassignInbox = async (ix: AssignedInbox) => {
    if (!id) return
    if (!confirm(`Unassign ${ix.email} from ${member?.name || 'this member'}? The inbox itself will not be deleted.`)) return
    const res = await fetch(`/api/teams/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unassignInboxId: ix.id }),
    })
    if (!res.ok) { const err = await res.json(); toast(err.error || 'Failed to unassign', 'error'); return }
    toast(`${ix.email} unassigned`, 'success')
    fetchMember()
  }

  const clientOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const ix of member?.inboxes || []) {
      if (ix.clientId && ix.clientName) map.set(ix.clientId, ix.clientName)
    }
    return Array.from(map.entries()).map(([cid, name]) => ({ id: cid, name }))
  }, [member])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (member?.inboxes || []).filter(ix => {
      if (filterClient && ix.clientId !== filterClient) return false
      if (filterStatus === 'connected' && ix.connectionStatus !== 'connected' && ix.connectionStatus !== 'demo_connected') return false
      if (filterStatus === 'disconnected' && ix.connectionStatus !== 'disconnected') return false
      if (filterProvider && ix.provider !== filterProvider) return false
      if (q && !ix.email.toLowerCase().includes(q) && !(ix.group?.name || '').toLowerCase().includes(q)) return false
      return true
    })
  }, [member, search, filterClient, filterStatus, filterProvider])

  if (loading) {
    return <div className="page-header"><div className="page-title">Loading...</div></div>
  }

  if (!member) {
    return (
      <div className="page-body">
        <div className="empty-state">
          <div className="empty-title">Team member not found</div>
          <button className="btn btn-primary" style={{ marginTop: 12 }} onClick={() => router.push('/teams')}>
            ← Back to Teams
          </button>
        </div>
      </div>
    )
  }

  const total = member.inboxes.length
  const connectedCount = member.inboxes.filter(i => i.connectionStatus === 'connected' || i.connectionStatus === 'demo_connected').length
  const disconnectedCount = total - connectedCount
  const gmailCount = member.inboxes.filter(i => i.provider === 'gmail').length

  return (
    <>
      <div className="page-header">
        <div>
          <Link href="/teams" style={{ fontSize: 12, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>
            ← Back to Teams
          </Link>
          <h1 className="page-title" style={{ marginTop: 4 }}>{member.name}</h1>
          <p className="page-subtitle">
            {member.role || 'Team Member'}
            {member.email ? ` · ${member.email}` : ''}
            {' · '}
            <span className={`badge ${member.status === 'active' ? 'badge-success' : 'badge-muted'}`} style={{ fontSize: 10 }}>
              {member.status}
            </span>
          </p>
        </div>
        <button
          className="btn btn-secondary"
          onClick={verifyConnections}
          disabled={verifying}
          title="Check this member's Gmail inboxes for expired or revoked tokens"
        >
          {verifying ? <><span className="spinner" /> Verifying...</> : '🔍 Verify Connections'}
        </button>
      </div>

      <div className="page-body">
        {/* KPIs */}
        <div className="kpi-grid" style={{ marginBottom: 20 }}>
          <div className="kpi-card">
            <div className="kpi-label">Assigned Inboxes</div>
            <div className="kpi-value">{total}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Connected</div>
            <div className="kpi-value success">{connectedCount}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Disconnected</div>
            <div className={`kpi-value ${disconnectedCount > 0 ? 'danger' : ''}`}>{disconnectedCount}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Gmail Accounts</div>
            <div className="kpi-value accent">{gmailCount}</div>
          </div>
        </div>

        {/* Verify result banner */}
        {verifyResult && (
          <div style={{
            marginBottom: 16, padding: '12px 16px', borderRadius: 8, fontSize: 13,
            display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap',
            background: verifyResult.disconnected > 0 ? 'rgba(239,68,68,0.06)' : 'rgba(16,185,129,0.06)',
            border: `1px solid ${verifyResult.disconnected > 0 ? 'rgba(239,68,68,0.25)' : 'rgba(16,185,129,0.25)'}`,
          }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, marginBottom: 4, color: verifyResult.disconnected > 0 ? '#dc2626' : '#065f46' }}>
                {verifyResult.disconnected > 0
                  ? `⚠ ${verifyResult.disconnected} inbox${verifyResult.disconnected !== 1 ? 'es' : ''} need reconnecting`
                  : `✅ All ${verifyResult.connected} Gmail inbox${verifyResult.connected !== 1 ? 'es' : ''} verified OK`}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {verifyResult.details.map(d => (
                  <span key={d.email} style={{
                    fontSize: 11, padding: '2px 10px', borderRadius: 20, fontFamily: 'monospace',
                    background: d.status === 'disconnected' ? 'rgba(239,68,68,0.1)' : 'rgba(16,185,129,0.1)',
                    border: `1px solid ${d.status === 'disconnected' ? 'rgba(239,68,68,0.3)' : 'rgba(16,185,129,0.3)'}`,
                    color: d.status === 'disconnected' ? '#dc2626' : '#065f46',
                  }} title={d.reason}>
                    {d.status === 'disconnected' ? '🔴' : '🟢'} {d.email}
                    {d.reason && <span style={{ opacity: 0.7 }}> — {d.reason}</span>}
                  </span>
                ))}
              </div>
            </div>
            <button onClick={() => setVerifyResult(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 18, color: '#9ca3af', lineHeight: 1 }}>✕</button>
          </div>
        )}

        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
          <input
            className="form-input"
            style={{ maxWidth: 240, marginBottom: 0 }}
            placeholder="Search inbox email..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          <select className="form-select" style={{ maxWidth: 180 }} value={filterClient} onChange={e => setFilterClient(e.target.value)}>
            <option value="">All clients</option>
            {clientOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="form-select" style={{ maxWidth: 160 }} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
            <option value="">All connections</option>
            <option value="connected">Connected</option>
            <option value="disconnected">Disconnected</option>
          </select>
          <select className="form-select" style={{ maxWidth: 140 }} value={filterProvider} onChange={e => setFilterProvider(e.target.value)}>
            <option value="">All providers</option>
            <option value="gmail">Gmail</option>
            <option value="demo">Demo</option>
          </select>
          {(search || filterClient || filterStatus || filterProvider) && (
            <button className="btn btn-ghost btn-sm" onClick={() => {
              setSearch(''); setFilterClient(''); setFilterStatus(''); setFilterProvider('')
            }}>
              Clear
            </button>
          )}
          <span className="text-muted text-sm" style={{ marginLeft: 'auto' }}>
            {filtered.length} of {total} inbox{total !== 1 ? 'es' : ''}
          </span>
        </div>

        {/* Assigned Inboxes Table */}
        <div className="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Client</th>
                <th>Group</th>
                <th>Content</th>
                <th>Provider</th>
                <th>Connection</th>
                <th>Connected</th>
                <th>Last Checked</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center text-muted" style={{ padding: 32 }}>
                    {total === 0 ? 'No inboxes assigned to this member yet.' : 'No inboxes match the current filters.'}
                  </td>
                </tr>
              ) : filtered.map(ix => {
                const isConnected = ix.connectionStatus === 'connected' || ix.connectionStatus === 'demo_connected'
                const connectedDate = isConnected ? formatDateDDMMYY(ix.connectedAt || ix.lastChecked || ix.createdAt) : null
                return (
                <tr key={ix.id}>
                  <td>
                    <span className="font-mono">{ix.email}</span>
                    {ix.isDemo && <span className="badge badge-warning" style={{ marginLeft: 8, fontSize: 10 }}>DEMO</span>}
                  </td>
                  <td className="td-muted">{ix.clientName || '—'}</td>
                  <td className="td-muted">{ix.group?.name || '—'}</td>
                  <td className="td-muted text-sm">
                    {ix.defaultMessageSet ? (
                      <span title={ix.defaultMessageSet.subject}>{ix.defaultMessageSet.name}</span>
                    ) : '—'}
                  </td>
                  <td className="td-muted" style={{ textTransform: 'capitalize' }}>{ix.provider}</td>
                  <td><span className={`badge ${statusClass(ix.connectionStatus)}`}>{statusLabel(ix.connectionStatus)}</span></td>
                  <td className="td-muted text-sm">{connectedDate || '—'}</td>
                  <td className="td-muted text-sm">{formatDateDDMMYY(ix.lastChecked) || 'Never'}</td>
                  <td>
                    <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                      {ix.connectionStatus === 'disconnected' && ix.provider === 'demo' && (
                        <button className="btn btn-success btn-sm" onClick={() => demoConnect(ix)}>Demo Connect</button>
                      )}
                      {ix.connectionStatus === 'disconnected' && ix.provider === 'gmail' && (
                        <a
                          href={`/api/auth/gmail?inboxId=${ix.id}&returnTo=${encodeURIComponent(`/teams/${id}`)}`}
                          className="btn btn-sm"
                          style={{ background: '#f97316', color: '#fff', border: 'none' }}
                        >
                          {ix.hasOauthToken ? '⚠ Reconnect Gmail' : '🔗 Connect Gmail'}
                        </a>
                      )}
                      {ix.connectionStatus === 'connected' && ix.provider === 'gmail' && (
                        <button className="btn btn-ghost btn-sm" style={{ color: '#ef4444' }} onClick={() => disconnectInbox(ix)}>
                          Disconnect
                        </button>
                      )}
                      <button className="btn btn-ghost btn-sm" onClick={() => unassignInbox(ix)}>
                        Unassign
                      </button>
                    </div>
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

export default function TeamMemberDetailPage() {
  return (
    <Suspense fallback={<div className="page-header"><div className="page-title">Loading...</div></div>}>
      <TeamMemberDetailContent />
    </Suspense>
  )
}
