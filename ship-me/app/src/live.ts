import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { LiveMessage } from '@shipme/shared'
import { liveUrl } from './config'

export type LiveStatus = 'connecting' | 'live' | 'offline'
type Notification = Extract<LiveMessage, { type: 'notification' }>

/**
 * Keeps a WebSocket open to the server while signed in. Updates invalidate the cached queries
 * (so lists and the open shipment refetch), notifications surface as toasts. Reconnects with
 * backoff — phones drop sockets whenever the app is backgrounded or the network changes.
 */
export function useLiveUpdates(token: string | null, onNotification: (n: Notification) => void): LiveStatus {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<LiveStatus>('connecting')

  useEffect(() => {
    if (!token) return
    let socket: WebSocket | null = null
    let retryTimer: number | undefined
    let attempts = 0
    let stopped = false

    const connect = () => {
      setStatus('connecting')
      socket = new WebSocket(liveUrl(token))
      socket.onopen = () => {
        attempts = 0
        setStatus('live')
        // Anything may have changed while we were away.
        void queryClient.invalidateQueries()
      }
      socket.onmessage = (event) => {
        const msg = JSON.parse(String(event.data)) as LiveMessage
        if (msg.type === 'shipment.updated') {
          void queryClient.invalidateQueries({ queryKey: ['shipments'] })
          void queryClient.invalidateQueries({ queryKey: ['shipment', msg.shipmentId] })
          void queryClient.invalidateQueries({ queryKey: ['me'] })
        } else if (msg.type === 'notification') {
          onNotification(msg)
        }
      }
      socket.onclose = () => {
        if (stopped) return
        setStatus('offline')
        const delay = Math.min(30_000, 1000 * 2 ** attempts++)
        retryTimer = window.setTimeout(connect, delay)
      }
    }

    const onOnline = () => {
      if (socket?.readyState === WebSocket.CLOSED) {
        window.clearTimeout(retryTimer)
        attempts = 0
        connect()
      }
    }

    connect()
    window.addEventListener('online', onOnline)
    return () => {
      stopped = true
      window.clearTimeout(retryTimer)
      window.removeEventListener('online', onOnline)
      socket?.close()
    }
    // onNotification is deliberately not a dependency: a new callback identity must not reconnect the socket.
  }, [token, queryClient])

  return token ? status : 'offline'
}
