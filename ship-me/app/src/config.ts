import { Capacitor } from '@capacitor/core'

declare global {
  interface Window {
    /** Set by electron/preload.cjs when running inside the desktop app. */
    shipmeDesktop?: { platform: string }
  }
}

export const platform: 'android' | 'ios' | 'desktop' | 'web' = window.shipmeDesktop
  ? 'desktop'
  : (Capacitor.getPlatform() as 'android' | 'ios' | 'web')

export const isMacDesktop = window.shipmeDesktop?.platform === 'darwin'

const SERVER_KEY = 'shipme.server'

/**
 * Where the API lives when the user has not chosen one:
 * - a build-time VITE_API_URL wins;
 * - the Android emulator reaches the host machine at 10.0.2.2;
 * - the desktop app loads from file:// and talks to a local server by default;
 * - in a browser the API is same-origin (Vite proxies /api in dev; Fastify serves the app in production).
 */
export function defaultServerUrl(): string {
  const fromEnv = import.meta.env.VITE_API_URL as string | undefined
  if (fromEnv) return fromEnv.replace(/\/$/, '')
  if (platform === 'android') return 'http://10.0.2.2:4000'
  if (platform === 'desktop' || platform === 'ios') return 'http://localhost:4000'
  return ''
}

export function serverUrl(): string {
  try {
    return localStorage.getItem(SERVER_KEY) ?? defaultServerUrl()
  } catch {
    return defaultServerUrl()
  }
}

export function setServerUrl(url: string): void {
  const clean = url.trim().replace(/\/$/, '')
  try {
    if (!clean || clean === defaultServerUrl()) localStorage.removeItem(SERVER_KEY)
    else localStorage.setItem(SERVER_KEY, clean)
  } catch {
    // Storage unavailable (private mode); the default stays in effect.
  }
}

export function describeServer(url = serverUrl()): string {
  return url || `${window.location.origin} (this site)`
}

export function liveUrl(token: string): string {
  const base = serverUrl()
  const origin = base
    ? base.replace(/^http/, 'ws')
    : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`
  return `${origin}/api/live?token=${encodeURIComponent(token)}`
}
