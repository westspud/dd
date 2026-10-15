import type { WebSocket } from 'ws'
import type { LiveMessage, Role } from '@shipme/shared'

type Notification = Extract<LiveMessage, { type: 'notification' }>

/** Where the bidding service publishes changes. The WebSocket hub is the real one; tests and seeding use a no-op. */
export interface Publisher {
  shipmentUpdated(shipmentId: string, ownerId: string): void
  notify(userId: string, notification: Omit<Notification, 'type'>): void
}

export const silentPublisher: Publisher = { shipmentUpdated() {}, notify() {} }

interface Client {
  userId: string
  role: Role
  alive: boolean
}

export class LiveHub implements Publisher {
  private clients = new Map<WebSocket, Client>()
  private heartbeat: NodeJS.Timeout

  constructor(heartbeatMs = 25_000) {
    // Mobile networks and proxies drop idle sockets; ping regularly and reap the ones that stop answering.
    this.heartbeat = setInterval(() => {
      for (const [socket, client] of this.clients) {
        if (!client.alive) {
          socket.terminate()
          this.clients.delete(socket)
          continue
        }
        client.alive = false
        socket.ping()
      }
    }, heartbeatMs)
    this.heartbeat.unref()
  }

  add(socket: WebSocket, userId: string, role: Role): void {
    const client: Client = { userId, role, alive: true }
    this.clients.set(socket, client)
    socket.on('pong', () => (client.alive = true))
    socket.on('close', () => this.clients.delete(socket))
    this.send(socket, { type: 'hello', userId })
  }

  shipmentUpdated(shipmentId: string, ownerId: string): void {
    for (const [socket, client] of this.clients) {
      if (client.role === 'carrier' || client.userId === ownerId) {
        this.send(socket, { type: 'shipment.updated', shipmentId })
      }
    }
  }

  notify(userId: string, notification: Omit<Notification, 'type'>): void {
    for (const [socket, client] of this.clients) {
      if (client.userId === userId) this.send(socket, { type: 'notification', ...notification })
    }
  }

  close(): void {
    clearInterval(this.heartbeat)
    for (const socket of this.clients.keys()) socket.close(1001, 'server shutting down')
    this.clients.clear()
  }

  private send(socket: WebSocket, message: LiveMessage): void {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message))
  }
}
