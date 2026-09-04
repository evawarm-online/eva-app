'use client'
import { useRef, useEffect, useCallback } from 'react'

interface RichTextEditorProps {
  value: string
  onChange: (html: string) => void
  placeholder?: string
  minHeight?: number
}

type ToolbarButton = {
  type: 'button'
  title: string
  icon: string
  command: string
  value?: string
}
type ToolbarSeparator = { type: 'separator' }
type ToolbarItem = ToolbarButton | ToolbarSeparator

const TOOLBAR: ToolbarItem[] = [
  { type: 'button', title: 'Bold (Ctrl+B)',        icon: '<b>B</b>',         command: 'bold' },
  { type: 'button', title: 'Italic (Ctrl+I)',      icon: '<i>I</i>',         command: 'italic' },
  { type: 'button', title: 'Underline (Ctrl+U)',   icon: '<u>U</u>',         command: 'underline' },
  { type: 'button', title: 'Strikethrough',        icon: '<s>S</s>',         command: 'strikeThrough' },
  { type: 'separator' },
  { type: 'button', title: 'Align Left',           icon: '&#8676;',          command: 'justifyLeft' },
  { type: 'button', title: 'Align Center',         icon: '&#8701;',          command: 'justifyCenter' },
  { type: 'button', title: 'Align Right',          icon: '&#8677;',          command: 'justifyRight' },
  { type: 'button', title: 'Justify',              icon: '&#8803;',          command: 'justifyFull' },
  { type: 'separator' },
  { type: 'button', title: 'Bullet List',          icon: '&#8226;&#8212;',   command: 'insertUnorderedList' },
  { type: 'button', title: 'Numbered List',        icon: '1&#8212;',         command: 'insertOrderedList' },
  { type: 'separator' },
  { type: 'button', title: 'Indent',               icon: '&#8677;&#8677;',   command: 'indent' },
  { type: 'button', title: 'Outdent',              icon: '&#8676;&#8676;',   command: 'outdent' },
  { type: 'separator' },
  { type: 'button', title: 'Undo (Ctrl+Z)',        icon: '↩',               command: 'undo' },
  { type: 'button', title: 'Redo (Ctrl+Y)',        icon: '↪',               command: 'redo' },
]

export default function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write your message here...',
  minHeight = 260,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const isInternalUpdate = useRef(false)

  // Sync external value → editor DOM (only when value changes externally)
  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (isInternalUpdate.current) return
    if (el.innerHTML !== value) {
      el.innerHTML = value || ''
    }
  }, [value])

  const emitChange = useCallback(() => {
    const el = editorRef.current
    if (!el) return
    isInternalUpdate.current = true
    onChange(el.innerHTML)
    requestAnimationFrame(() => { isInternalUpdate.current = false })
  }, [onChange])

  const execCmd = useCallback((command: string, val?: string) => {
    editorRef.current?.focus()
    document.execCommand(command, false, val)
    emitChange()
  }, [emitChange])

  const handleFontSize = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    execCmd('fontSize', e.target.value)
  }, [execCmd])

  const handleFontFamily = useCallback((e: React.ChangeEvent<HTMLSelectElement>) => {
    execCmd('fontName', e.target.value)
  }, [execCmd])

  const handleColor = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    execCmd('foreColor', e.target.value)
  }, [execCmd])

  const handleLink = useCallback(() => {
    const url = prompt('Enter URL:', 'https://')
    if (url) execCmd('createLink', url)
  }, [execCmd])

  return (
    <div className="rte-wrapper">
      {/* ── Toolbar ── */}
      <div className="rte-toolbar">
        {/* Font family */}
        <select
          className="rte-select"
          title="Font Family"
          defaultValue="Arial"
          onChange={handleFontFamily}
        >
          {['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS'].map(f => (
            <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>
          ))}
        </select>

        {/* Font size */}
        <select
          className="rte-select rte-select-sm"
          title="Font Size"
          defaultValue="3"
          onChange={handleFontSize}
        >
          <option value="1">8pt</option>
          <option value="2">10pt</option>
          <option value="3">12pt</option>
          <option value="4">14pt</option>
          <option value="5">18pt</option>
          <option value="6">24pt</option>
          <option value="7">36pt</option>
        </select>

        <span className="rte-sep" />

        {/* Toolbar buttons */}
        {TOOLBAR.map((item, i) => {
          if (item.type === 'separator') return <span key={i} className="rte-sep" />
          return (
            <button
              key={i}
              type="button"
              title={item.title}
              className="rte-btn"
              onMouseDown={e => {
                e.preventDefault() // prevent editor blur
                execCmd(item.command, item.value)
              }}
              dangerouslySetInnerHTML={{ __html: item.icon }}
            />
          )
        })}

        {/* Link */}
        <button type="button" title="Insert Link" className="rte-btn" onMouseDown={e => { e.preventDefault(); handleLink() }}>
          🔗
        </button>

        <span className="rte-sep" />

        {/* Text color */}
        <label className="rte-color-label" title="Text Color">
          A
          <input type="color" defaultValue="#000000" onChange={handleColor} className="rte-color-input" />
        </label>
      </div>

      {/* ── Editor area ── */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        className="rte-body"
        style={{ minHeight }}
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
      />
    </div>
  )
}
