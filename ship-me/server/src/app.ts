import { existsSync } from 'node:fs'
import cors from '@fastify/cors'
import fastifyStatic from '@fastify/static'
import websocket from '@fastify/websocket'
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify'
import { z } from 'zod'
import { PROVINCE_IDS, SHIPPING_MODES, fieldErrorsFromZod, loginSchema, type AuthResponse } from '@shipme/shared'
import { authenticate, createSession, deleteSession, registerUser, resolveSession, toUser } from './auth'
import type { Db, UserRow } from './db'
import { ApiError } from './errors'
import { LiveHub, type Publisher } from './live'
import { ShipmentService } from './shipments'

declare module 'fastify' {
  interface FastifyRequest {
    user: UserRow | null
    token: string | null
  }
}

export interface AppOptions {
  db: Db
  now?: () => Date
  /** Built web app to serve at "/" (optional). */
  staticDir?: string
  logger?: boolean
  /** Injected in tests; defaults to a WebSocket hub. */
  hub?: LiveHub
}

const listQuerySchema = z.object({
  scope: z.enum(['mine', 'market', 'bids', 'jobs']),
  mode: z.enum(SHIPPING_MODES).optional(),
  origin: z.enum(PROVINCE_IDS).optional(),
  destination: z.enum(PROVINCE_IDS).optional(),
  sort: z.enum(['closing', 'newest']).optional()
})

export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { db } = options
  const now = options.now ?? (() => new Date())
  const hub = options.hub ?? new LiveHub()
  const publisher: Publisher = hub
  const shipments = new ShipmentService(db, publisher, now)

  const app = Fastify({ logger: options.logger ?? false, bodyLimit: 256 * 1024 })
  // Auth is a bearer token, never a cookie, so any origin (Capacitor's http://localhost, Electron's file://) is safe.
  await app.register(cors, { origin: '*', methods: ['GET', 'POST', 'DELETE'] })
  await app.register(websocket)

  app.decorateRequest('user', null)
  app.decorateRequest('token', null)
  app.addHook('onRequest', async (req) => {
    const header = req.headers.authorization
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null
    if (token) {
      req.token = token
      req.user = resolveSession(db, token, now())
    }
  })

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ApiError) {
      return reply.status(err.statusCode).send({ error: { code: err.code, message: err.message, fields: err.fields } })
    }
    if (err instanceof z.ZodError) {
      return reply
        .status(400)
        .send({ error: { code: 'invalid', message: 'Please fix the highlighted fields', fields: fieldErrorsFromZod(err) } })
    }
    const status = (err as { statusCode?: number }).statusCode
    if (status && status < 500) {
      return reply.status(status).send({ error: { code: 'bad_request', message: (err as Error).message } })
    }
    req.log.error(err)
    return reply.status(500).send({ error: { code: 'internal', message: 'Something went wrong on our side' } })
  })

  const viewer = (req: FastifyRequest): UserRow => {
    if (!req.user) throw new ApiError(401, 'unauthorized', 'Please sign in')
    return req.user
  }
  const idParam = (req: FastifyRequest): string => (req.params as { id: string }).id

  app.get('/api/health', async () => ({ ok: true, time: now().toISOString() }))

  app.post('/api/auth/register', async (req): Promise<AuthResponse> => {
    const user = await registerUser(db, req.body as never, now())
    return { token: createSession(db, user.id, now()), user: toUser(db, user) }
  })

  app.post('/api/auth/login', async (req): Promise<AuthResponse> => {
    const { email, password } = loginSchema.parse(req.body)
    const user = await authenticate(db, email, password)
    return { token: createSession(db, user.id, now()), user: toUser(db, user) }
  })

  app.post('/api/auth/logout', async (req) => {
    if (req.token) deleteSession(db, req.token)
    return { ok: true }
  })

  app.get('/api/me', async (req) => toUser(db, viewer(req)))

  app.get('/api/shipments', async (req) => shipments.list(viewer(req), listQuerySchema.parse(req.query)))
  app.post('/api/shipments', async (req, reply) => reply.status(201).send(shipments.create(viewer(req), req.body)))
  app.get('/api/shipments/:id', async (req) => shipments.get(viewer(req), idParam(req)))
  app.post('/api/shipments/:id/bids', async (req) => shipments.placeBid(viewer(req), idParam(req), req.body))
  app.delete('/api/shipments/:id/bids/mine', async (req) => shipments.withdrawBid(viewer(req), idParam(req)))
  app.post('/api/shipments/:id/award', async (req) => shipments.award(viewer(req), idParam(req), req.body))
  app.post('/api/shipments/:id/pickup', async (req) => shipments.markPickedUp(viewer(req), idParam(req)))
  app.post('/api/shipments/:id/deliver', async (req) => shipments.markDelivered(viewer(req), idParam(req)))
  app.post('/api/shipments/:id/cancel', async (req) => shipments.cancel(viewer(req), idParam(req)))

  // Browsers cannot set headers on a WebSocket handshake, so the token travels in the query string.
  app.get('/api/live', { websocket: true }, (socket, req) => {
    const token = (req.query as { token?: string }).token
    const user = token ? resolveSession(db, token, now()) : null
    if (!user) {
      socket.close(4401, 'unauthorized')
      return
    }
    hub.add(socket, user.id, user.role)
  })

  if (options.staticDir && existsSync(options.staticDir)) {
    await app.register(fastifyStatic, { root: options.staticDir })
  }

  app.addHook('onClose', async () => hub.close())
  return app
}
