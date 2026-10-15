import { useEffect, useState } from 'react'

/**
 * A tiny hash router. Hash URLs work the same from a web server, Electron's file:// and the
 * Android WebView, and each navigation is a history entry so the Android back button works.
 */
const current = (): string => window.location.hash.replace(/^#/, '') || '/'

export function useRoute(): string {
  const [path, setPath] = useState(current)
  useEffect(() => {
    const onChange = () => setPath(current())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return path
}

export function navigate(path: string, { replace = false } = {}): void {
  if (replace) window.location.replace(`#${path}`)
  else window.location.hash = path
}

export function goBack(fallback: string): void {
  if (window.history.length > 1) window.history.back()
  else navigate(fallback, { replace: true })
}

/** Matches "/s/:id" against "/s/abc" → { id: "abc" }. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/')
  const a = path.split('?')[0].split('/')
  if (p.length !== a.length) return null
  const params: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i])
    else if (p[i] !== a[i]) return null
  }
  return params
}
