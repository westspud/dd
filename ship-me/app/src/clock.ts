import { useSyncExternalStore } from 'react'
import { derivePhase, type Shipment } from '@shipme/shared'

/** One shared 1-second ticker for every countdown on screen. */
let now = Date.now()
const listeners = new Set<() => void>()
let timer: number | undefined

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (timer === undefined) {
    timer = window.setInterval(() => {
      now = Date.now()
      listeners.forEach((l) => l())
    }, 1000)
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.clearInterval(timer)
      timer = undefined
    }
  }
}

const idle = () => () => {}

/** Current time, ticking every second while `enabled`. */
export function useNow(enabled = true): number {
  return useSyncExternalStore(enabled ? subscribe : idle, () => (enabled ? now : 0))
}

/** The shipment with its phase recomputed as time passes, so "bidding" flips to "closed" without a refetch. */
export function useLivePhase(s: Shipment): Shipment {
  const t = useNow(s.status === 'open')
  if (s.status !== 'open') return s
  const phase = derivePhase(s, new Date(t))
  return phase === s.phase ? s : { ...s, phase }
}
