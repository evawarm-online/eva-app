'use client'
import { useRef, useState, type ReactNode } from 'react'
import { parseEmailCsv, type CsvEmailEntry } from '@/lib/csvEmails'

/**
 * "Upload CSV" card with a button and a drag-and-drop zone. Reads the file,
 * parses emails (plus an optional name column) and hands them to onParsed.
 * `light` matches the white popups on the Schedule page; otherwise theme colours are used.
 */
export default function CsvUploadCard({ title, description, onParsed, children, light = false }: {
  title: string
  description: string
  onParsed: (entries: CsvEmailEntry[], fileName: string) => void
  children?: ReactNode
  light?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)

  const c = light
    ? { bg: '#f9fafb', border: '#e5e7eb', text: '#111827', muted: '#6b7280', accent: '#6366f1' }
    : { bg: 'var(--bg-secondary)', border: 'var(--border)', text: 'var(--text-primary)', muted: 'var(--text-muted)', accent: 'var(--accent)' }

  const openPicker = () => inputRef.current?.click()

  const processFile = (file: File | undefined) => {
    setError('')
    if (!file) return
    setFileName(file.name)
    if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') { setError('Please choose a .csv file'); return }
    const reader = new FileReader()
    reader.onerror = () => setError('Could not read the file')
    reader.onload = evt => {
      const { entries, error: parseError } = parseEmailCsv(String(evt.target?.result || ''))
      if (parseError) { setError(parseError); return }
      onParsed(entries, file.name)
    }
    reader.readAsText(file)
  }

  return (
    <div style={{ border: `1px solid ${c.border}`, borderRadius: 10, padding: '14px 16px', marginBottom: 14, background: c.bg }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: c.text }}>📄 {title}</div>
          <div style={{ fontSize: 12, color: c.muted, marginTop: 3 }}>{description}</div>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" style={{ flexShrink: 0, fontWeight: 600 }} onClick={openPicker}>
          Choose CSV File
        </button>
      </div>
      <input ref={inputRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }}
        onChange={e => { processFile(e.target.files?.[0]); e.target.value = '' }} />
      <div
        role="button"
        tabIndex={0}
        onClick={openPicker}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker() } }}
        onDragOver={e => { e.preventDefault(); setDragging(true) }}
        onDragLeave={() => setDragging(false)}
        onDrop={e => { e.preventDefault(); setDragging(false); processFile(e.dataTransfer.files?.[0]) }}
        style={{
          border: `1px dashed ${dragging ? c.accent : c.border}`,
          background: dragging ? 'rgba(99,102,241,0.08)' : 'transparent',
          borderRadius: 8, padding: '12px', textAlign: 'center', cursor: 'pointer',
          fontSize: 13, color: c.muted, transition: 'border-color 0.15s, background 0.15s',
        }}>
        {fileName
          ? <>📎 <strong style={{ color: c.text }}>{fileName}</strong> · click or drop to replace</>
          : <>Drop a <strong style={{ color: c.text }}>.csv</strong> file here or click to browse · accepts <code>email</code> column or one email per line</>}
      </div>
      {error && <p style={{ color: '#ef4444', fontSize: 12, marginTop: 8, marginBottom: 0 }}>⚠ {error}</p>}
      {!error && children && <div style={{ fontSize: 12, marginTop: 10, display: 'flex', flexDirection: 'column', gap: 4, color: c.text }}>{children}</div>}
    </div>
  )
}
