'use client'
import { useEffect, useState } from 'react'

export default function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    // Read saved preference from localStorage
    const saved = localStorage.getItem('theme') as 'dark' | 'light' | null
    const initial = saved || 'dark'
    setTheme(initial)
    document.documentElement.classList.toggle('light', initial === 'light')
    setMounted(true)
  }, [])

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    localStorage.setItem('theme', next)
    document.documentElement.classList.toggle('light', next === 'light')
  }

  if (!mounted) return null

  const isDark = theme === 'dark'

  return (
    <button
      onClick={toggle}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 12px',
        borderRadius: 8,
        border: '1px solid var(--border)',
        background: 'transparent',
        cursor: 'pointer',
        marginBottom: 8,
        transition: 'all 0.2s',
        color: 'var(--text-muted)',
        fontSize: 12.5,
        fontWeight: 500,
      }}
      onMouseEnter={e => {
        e.currentTarget.style.background = 'var(--accent-light)'
        e.currentTarget.style.color = 'var(--accent-hover)'
        e.currentTarget.style.borderColor = 'var(--accent)'
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = 'transparent'
        e.currentTarget.style.color = 'var(--text-muted)'
        e.currentTarget.style.borderColor = 'var(--border)'
      }}
    >
      {/* Animated toggle pill */}
      <div style={{
        width: 32, height: 18, borderRadius: 9,
        background: isDark ? 'var(--border)' : 'var(--accent)',
        position: 'relative',
        transition: 'background 0.25s',
        flexShrink: 0,
      }}>
        <div style={{
          position: 'absolute',
          top: 2, left: isDark ? 2 : 14,
          width: 14, height: 14,
          borderRadius: '50%',
          background: isDark ? 'var(--text-muted)' : '#fff',
          transition: 'left 0.25s, background 0.25s',
          boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
        }} />
      </div>
      <span>{isDark ? '☀ Light Mode' : '🌙 Dark Mode'}</span>
    </button>
  )
}
