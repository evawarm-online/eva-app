'use client'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Caps an element's height to the space left inside the scrolling `.page-body`,
 * so a wide table's horizontal scrollbar sits at the bottom of the screen instead
 * of below the fold. Returns a callback ref to put on the element.
 * The height is set directly on the element (no re-render) and kept up to date
 * when the window or the content above it changes size.
 */
export function useFitToPage<T extends HTMLElement>(minHeight = 320) {
  const nodeRef = useRef<T | null>(null)
  const [attachCount, setAttachCount] = useState(0) // re-runs the effect when the element mounts or changes
  const ref = useCallback((node: T | null) => {
    nodeRef.current = node
    setAttachCount(n => n + 1)
  }, [])

  useEffect(() => {
    const el = nodeRef.current
    if (!el) return
    const container = el.closest('.page-body') as HTMLElement | null
    const measure = () => {
      let available: number
      if (container) {
        const top = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
        const padBottom = parseFloat(getComputedStyle(container).paddingBottom) || 0
        available = container.clientHeight - top - padBottom
      } else {
        available = window.innerHeight - el.getBoundingClientRect().top - 24
      }
      el.style.maxHeight = `${Math.max(minHeight, Math.floor(available))}px`
    }
    measure()
    const observer = new ResizeObserver(measure)
    if (container) observer.observe(container)
    if (el.parentElement) observer.observe(el.parentElement)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [attachCount, minHeight])

  return ref
}
