'use client'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import ThemeToggle from './ThemeToggle'

const navItems = [
  { href: '/', label: 'Dashboard', icon: '⊞' },
  { href: '/clients', label: 'Clients', icon: '◎' },
  { href: '/inboxes', label: 'Inboxes', icon: '✉' },
  { href: '/teams', label: 'Teams', icon: '👥' },
  { href: '/groups', label: 'Sender Groups', icon: '⊡' },
  { href: '/recipient-lists', label: 'Recipient Lists', icon: '◉' },
  { href: '/content', label: 'Content Library', icon: '☰' },
  { href: '/quick-launch', label: 'Quick Launch', icon: '⚡' },
  { href: '/schedule', label: 'Schedule', icon: '◷' },
  { href: '/queue', label: 'Queue', icon: '⋮' },
  { href: '/activity-log', label: 'Activity Log', icon: '📋' },
  { href: '/settings', label: 'Settings', icon: '⚙' },
]

export default function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
    router.refresh()
  }

  return (
    <aside className="sidebar">
      <div className="sidebar-logo">
        <Image src="/logo.png" alt="" width={32} height={32} />
        <div>
          <h1>Evawarm</h1>
          <p>Evawarm Web App</p>
        </div>
      </div>
      <nav className="sidebar-nav">
        <div className="sidebar-section">Navigation</div>
        {navItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href + '/'))
          return (
          <Link
            key={item.href}
            href={item.href}
            className={`sidebar-item ${isActive ? 'active' : ''}`}
          >
            <span style={{ fontSize: 15 }}>{item.icon}</span>
            {item.label}
          </Link>
          )
        })}
      </nav>
      <div className="sidebar-footer">
        <ThemeToggle />
        <button
          onClick={logout}
          style={{
            width: '100%', background: 'transparent', border: '1px solid var(--border)',
            borderRadius: 8, padding: '8px 12px', color: 'var(--text-muted)',
            fontSize: 12.5, fontWeight: 500, cursor: 'pointer', display: 'flex',
            alignItems: 'center', gap: 8, marginBottom: 10, transition: 'all 0.15s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'var(--danger-light)'; e.currentTarget.style.color = 'var(--danger)'; e.currentTarget.style.borderColor = 'rgba(239,68,68,0.3)' }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--text-muted)'; e.currentTarget.style.borderColor = 'var(--border)' }}
        >
          <span>🚪</span> Sign Out
        </button>
        <div className="demo-badge">⚡ Demo Mode</div>
      </div>
    </aside>
  )
}
