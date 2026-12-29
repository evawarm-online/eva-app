import { useEffect } from 'react'

/**
 * Runs `fn` on mount and then every `ms`, without piling up load on the server:
 * a run is skipped while the tab is hidden or the previous run is still in flight.
 * Coming back to the tab refreshes straight away.
 *
 * `fn` must be stable (useCallback); a new `fn` runs immediately.
 */
export function usePolling(fn: () => Promise<unknown>, ms: number) {
  useEffect(() => {
    let busy = false
    const run = async () => {
      if (busy) return
      busy = true
      try { await fn() } catch (e) { console.error('Background refresh failed:', e) }
      finally { busy = false }
    }
    const runIfVisible = () => { if (!document.hidden) run() }

    run()
    const iv = setInterval(runIfVisible, ms)
    document.addEventListener('visibilitychange', runIfVisible)
    return () => {
      clearInterval(iv)
      document.removeEventListener('visibilitychange', runIfVisible)
    }
  }, [fn, ms])
}

/** GET JSON, throwing on an error status so callers keep the data they already show. */
export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`${url} returned ${res.status}`)
  return res.json()
}
