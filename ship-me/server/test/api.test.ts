import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { AuthResponse, CreateShipmentInput, LiveMessage, Shipment } from '@shipme/shared'
import { buildApp } from '../src/app'
import { openDb, type Db } from '../src/db'
import { LiveHub } from '../src/live'
import { seedDemo } from '../src/seed'

const HOUR = 3_600_000
let clock: Date
let db: Db
let app: FastifyInstance

const at = (hours: number): string => new Date(clock.getTime() + hours * HOUR).toISOString()
const advance = (hours: number): void => {
  clock = new Date(clock.getTime() + hours * HOUR)
}

beforeEach(async () => {
  clock = new Date('2026-10-15T01:00:00.000Z')
  db = openDb(':memory:')
  app = await buildApp({ db, now: () => clock, hub: new LiveHub(60_000) })
})

afterEach(async () => {
  await app.close()
  db.close()
})

async function call<T = unknown>(method: 'GET' | 'POST' | 'DELETE', url: string, token?: string, body?: unknown) {
  const res = await app.inject({
    method,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body === undefined ? {} : { payload: body as object })
  })
  return { status: res.statusCode, body: res.json() as T }
}

async function register(role: 'shipper' | 'carrier', email: string, company = ''): Promise<AuthResponse> {
  const res = await call<AuthResponse>('POST', '/api/auth/register', undefined, {
    role,
    name: email.split('@')[0],
    company,
    email,
    phone: '0812 3456 7890',
    password: 'correct horse'
  })
  expect(res.status).toBe(200)
  return res.body
}

const address = {
  contactName: 'Budi Santoso',
  phone: '0812-3456-7890',
  street: 'Jl. Merdeka No. 10, RT 01/RW 02',
  district: 'Gambir',
  city: 'Jakarta Pusat',
  provinceId: 'dki-jakarta',
  postalCode: '10110'
} as const

function shipmentInput(overrides: Partial<CreateShipmentInput> = {}): CreateShipmentInput {
  return {
    title: 'Office chairs',
    category: 'furniture',
    packages: [{ quantity: 4, lengthCm: 70, widthCm: 70, heightCm: 110, weightKg: 15 }],
    pickup: address,
    delivery: { ...address, city: 'Makassar', district: 'Ujung Pandang', provinceId: 'sulawesi-selatan', postalCode: '90111' },
    pickupReadyAt: at(2),
    deliverBy: at(96),
    preferredMode: 'sea',
    biddingClosesAt: at(24),
    maxBudgetIdr: 5_000_000,
    ...overrides
  }
}

describe('auth', () => {
  it('registers, signs in, and rejects bad credentials', async () => {
    const reg = await register('shipper', 'sari@example.com')
    expect(reg.user.phone).toBe('+6281234567890')
    expect((await call('GET', '/api/me', reg.token)).status).toBe(200)

    const ok = await call<AuthResponse>('POST', '/api/auth/login', undefined, { email: 'SARI@example.com', password: 'correct horse' })
    expect(ok.status).toBe(200)
    const bad = await call('POST', '/api/auth/login', undefined, { email: 'sari@example.com', password: 'nope' })
    expect(bad.status).toBe(401)

    const dupe = await call<{ error: { fields: Record<string, string> } }>('POST', '/api/auth/register', undefined, {
      role: 'carrier',
      name: 'Other',
      email: 'sari@example.com',
      phone: '0812 3456 7890',
      password: 'whatever123'
    })
    expect(dupe.status).toBe(409)
    expect(dupe.body.error.fields).toHaveProperty('email')

    await call('POST', '/api/auth/logout', reg.token)
    expect((await call('GET', '/api/me', reg.token)).status).toBe(401)
  })
})

describe('shipment auction', () => {
  let shipper: AuthResponse
  let sea: AuthResponse
  let air: AuthResponse

  beforeEach(async () => {
    shipper = await register('shipper', 'sari@example.com', 'Toko Kayu')
    sea = await register('carrier', 'sea@example.com', 'Samudra Lines')
    air = await register('carrier', 'air@example.com', 'Rajawali Air')
  })

  it('validates new shipments with field-level errors', async () => {
    const res = await call<{ error: { fields: Record<string, string> } }>(
      'POST',
      '/api/shipments',
      shipper.token,
      shipmentInput({ biddingClosesAt: at(0.05), delivery: { ...address, postalCode: 'abc' } })
    )
    expect(res.status).toBe(400)
    expect(res.body.error.fields).toHaveProperty(['delivery.postalCode'])

    const timing = await call<{ error: { fields: Record<string, string> } }>(
      'POST',
      '/api/shipments',
      shipper.token,
      shipmentInput({ biddingClosesAt: at(0.05) })
    )
    expect(timing.status).toBe(400)
    expect(timing.body.error.fields).toHaveProperty('biddingClosesAt')

    expect((await call('POST', '/api/shipments', sea.token, shipmentInput())).status).toBe(403)
  })

  it('runs a full auction from listing to on-time delivery', async () => {
    const created = await call<Shipment>('POST', '/api/shipments', shipper.token, shipmentInput())
    expect(created.status).toBe(201)
    const id = created.body.id
    expect(created.body.ref).toMatch(/^SM-[A-Z2-9]{6}$/)
    expect(created.body.summary.chargeableWeightKg.sea).toBe(2156) // 4 × 70×70×110 cm = 2.156 m³
    expect(created.body.phase).toBe('bidding')

    // Carriers see the load in the market, without street address or contact.
    const market = await call<Shipment[]>('GET', '/api/shipments?scope=market', sea.token)
    expect(market.body.map((s) => s.id)).toEqual([id])
    expect(market.body[0].addressesRedacted).toBe(true)
    expect(market.body[0].pickup.street).toBeUndefined()
    expect(market.body[0].pickup.city).toBe('Jakarta Pusat')
    expect((await call<Shipment[]>('GET', '/api/shipments?scope=market&mode=air', sea.token)).body).toEqual([])

    // Bids are checked against the shipment's terms.
    const wrongMode = await call<{ error: { fields: Record<string, string> } }>('POST', `/api/shipments/${id}/bids`, air.token, {
      amountIdr: 3_000_000,
      mode: 'air',
      pickupAt: at(3),
      deliverBy: at(30)
    })
    expect(wrongMode.status).toBe(400)
    expect(wrongMode.body.error.fields).toHaveProperty('mode')

    const tooLate = await call<{ error: { fields: Record<string, string> } }>('POST', `/api/shipments/${id}/bids`, sea.token, {
      amountIdr: 6_000_000,
      mode: 'sea',
      pickupAt: at(3),
      deliverBy: at(120)
    })
    expect(tooLate.status).toBe(400)
    expect(Object.keys(tooLate.body.error.fields).sort()).toEqual(['amountIdr', 'deliverBy'])

    const seaBid = await call<Shipment>('POST', `/api/shipments/${id}/bids`, sea.token, {
      amountIdr: 4_000_000,
      mode: 'sea',
      pickupAt: at(26),
      deliverBy: at(90)
    })
    expect(seaBid.status).toBe(200)
    expect(seaBid.body.myBid?.amountIdr).toBe(4_000_000)

    // A second sea carrier undercuts; each carrier only sees the lowest amount, the shipper sees everything.
    const other = await register('carrier', 'other@example.com', 'Laut Biru')
    await call('POST', `/api/shipments/${id}/bids`, other.token, { amountIdr: 3_500_000, mode: 'sea', pickupAt: at(25), deliverBy: at(80) })
    const seen = await call<Shipment>('GET', `/api/shipments/${id}`, sea.token)
    expect(seen.body.lowestBidIdr).toBe(3_500_000)
    expect(seen.body.bidCount).toBe(2)
    expect(seen.body.bids).toBeNull()

    const own = await call<Shipment>('GET', `/api/shipments/${id}`, shipper.token)
    expect(own.body.bids?.map((b) => b.carrierName)).toEqual(['Laut Biru', 'Samudra Lines'])
    expect(own.body.pickup.street).toBe(address.street)

    // The shipper may pick a bid that is not the cheapest. Losers are told; bidding ends.
    const pick = own.body.bids!.find((b) => b.carrierName === 'Samudra Lines')!
    expect((await call('POST', `/api/shipments/${id}/award`, sea.token, { bidId: pick.id })).status).toBe(403)
    const awarded = await call<Shipment>('POST', `/api/shipments/${id}/award`, shipper.token, { bidId: pick.id })
    expect(awarded.status).toBe(200)
    expect(awarded.body.phase).toBe('awarded')
    expect(awarded.body.bids?.map((b) => b.status).sort()).toEqual(['lost', 'won'])

    // Winner now sees the full addresses; the losing carrier does not.
    const winnerView = await call<Shipment>('GET', `/api/shipments/${id}`, sea.token)
    expect(winnerView.body.addressesRedacted).toBe(false)
    expect(winnerView.body.delivery.contactName).toBe('Budi Santoso')
    const loserView = await call<Shipment>('GET', `/api/shipments/${id}`, other.token)
    expect(loserView.body.addressesRedacted).toBe(true)
    expect(loserView.body.winningBid).toBeNull()
    expect(loserView.body.timeline.find((e) => e.kind === 'awarded')?.text).toBe('Awarded to a carrier')

    // A carrier who never bid can no longer open it.
    expect((await call('GET', `/api/shipments/${id}`, air.token)).status).toBe(404)

    // Only the winner moves it along, in order.
    expect((await call('POST', `/api/shipments/${id}/deliver`, sea.token)).status).toBe(409)
    expect((await call('POST', `/api/shipments/${id}/pickup`, other.token)).status).toBe(403)
    advance(26)
    expect((await call<Shipment>('POST', `/api/shipments/${id}/pickup`, sea.token)).body.phase).toBe('in_transit')
    advance(40)
    const delivered = await call<Shipment>('POST', `/api/shipments/${id}/deliver`, sea.token)
    expect(delivered.body.phase).toBe('delivered')
    expect(delivered.body.deliveredOnTime).toBe(true)
    expect(delivered.body.timeline.map((e) => e.kind)).toEqual(['created', 'awarded', 'picked_up', 'delivered'])

    const me = await call<{ stats: { completedJobs: number; onTimeRate: number } }>('GET', '/api/me', sea.token)
    expect(me.body.stats).toMatchObject({ completedJobs: 1, onTimeRate: 1 })
    const jobs = await call<Shipment[]>('GET', '/api/shipments?scope=jobs', sea.token)
    expect(jobs.body.map((s) => s.id)).toEqual([id])
  })

  it('records late deliveries against the guaranteed time', async () => {
    const { body: s } = await call<Shipment>('POST', '/api/shipments', shipper.token, shipmentInput())
    const { body: withBid } = await call<Shipment>('POST', `/api/shipments/${s.id}/bids`, sea.token, {
      amountIdr: 4_000_000,
      mode: 'sea',
      pickupAt: at(3),
      deliverBy: at(48)
    })
    await call('POST', `/api/shipments/${s.id}/award`, shipper.token, { bidId: withBid.myBid!.id })
    await call('POST', `/api/shipments/${s.id}/pickup`, sea.token)
    advance(50)
    const done = await call<Shipment>('POST', `/api/shipments/${s.id}/deliver`, sea.token)
    expect(done.body.deliveredOnTime).toBe(false)
    expect(done.body.timeline.at(-1)?.text).toBe('Delivered 2h 00m late')
    const me = await call<{ stats: { onTimeRate: number } }>('GET', '/api/me', sea.token)
    expect(me.body.stats.onTimeRate).toBe(0)
  })

  it('extends bidding when a new lowest bid lands in the final minutes, and closes after', async () => {
    const { body: s } = await call<Shipment>('POST', '/api/shipments', shipper.token, shipmentInput({ preferredMode: 'air', biddingClosesAt: at(1) }))
    await call('POST', `/api/shipments/${s.id}/bids`, air.token, { amountIdr: 3_000_000, mode: 'air', pickupAt: at(3), deliverBy: at(30) })

    advance(58 / 60) // two minutes before close
    const rival = await register('carrier', 'rival@example.com')
    const late = await call<Shipment>('POST', `/api/shipments/${s.id}/bids`, rival.token, {
      amountIdr: 2_900_000,
      mode: 'air',
      pickupAt: at(3),
      deliverBy: at(30)
    })
    expect(late.body.extensions).toBe(1)
    expect(late.body.biddingClosesAt).toBe(at(5 / 60))

    // A higher (non-leading) bid does not extend again.
    const third = await register('carrier', 'third@example.com')
    const notLeading = await call<Shipment>('POST', `/api/shipments/${s.id}/bids`, third.token, {
      amountIdr: 3_100_000,
      mode: 'air',
      pickupAt: at(3),
      deliverBy: at(30)
    })
    expect(notLeading.body.extensions).toBe(1)

    advance(6 / 60)
    const closed = await call<{ error: { code: string } }>('POST', `/api/shipments/${s.id}/bids`, air.token, {
      amountIdr: 2_000_000,
      mode: 'air',
      pickupAt: at(3),
      deliverBy: at(30)
    })
    expect(closed.status).toBe(409)
    expect(closed.body.error.code).toBe('bidding_closed')
    expect((await call<Shipment>('GET', `/api/shipments/${s.id}`, shipper.token)).body.phase).toBe('awaiting_award')
    expect((await call<Shipment[]>('GET', '/api/shipments?scope=market', air.token)).body).toEqual([])
    // Bids are binding once bidding has closed.
    expect((await call('DELETE', `/api/shipments/${s.id}/bids/mine`, air.token)).status).toBe(409)
  })

  it('lets carriers withdraw while bidding is open and shippers cancel', async () => {
    const { body: s } = await call<Shipment>('POST', '/api/shipments', shipper.token, shipmentInput())
    await call('POST', `/api/shipments/${s.id}/bids`, sea.token, { amountIdr: 4_000_000, mode: 'sea', pickupAt: at(3), deliverBy: at(48) })
    const withdrawn = await call<Shipment>('DELETE', `/api/shipments/${s.id}/bids/mine`, sea.token)
    expect(withdrawn.body.myBid?.status).toBe('withdrawn')
    expect(withdrawn.body.bidCount).toBe(0)

    const cancelled = await call<Shipment>('POST', `/api/shipments/${s.id}/cancel`, shipper.token)
    expect(cancelled.body.phase).toBe('cancelled')
    expect((await call('POST', `/api/shipments/${s.id}/cancel`, shipper.token)).status).toBe(409)
  })

  it('keeps shippers out of each other’s shipments', async () => {
    const { body: s } = await call<Shipment>('POST', '/api/shipments', shipper.token, shipmentInput())
    const rival = await register('shipper', 'rival-shipper@example.com')
    expect((await call('GET', `/api/shipments/${s.id}`, rival.token)).status).toBe(404)
    expect((await call('POST', `/api/shipments/${s.id}/cancel`, rival.token)).status).toBe(404)
    expect((await call('GET', '/api/shipments?scope=market', rival.token)).status).toBe(403)
    expect((await call('GET', '/api/shipments?scope=mine')).status).toBe(401)
  })

  it('pushes live updates and notifications over WebSocket', async () => {
    await app.ready()
    const { body: s } = await call<Shipment>('POST', '/api/shipments', shipper.token, shipmentInput())
    const ws = await app.injectWS(`/api/live?token=${shipper.token}`)
    const messages: LiveMessage[] = []
    ws.on('message', (data) => messages.push(JSON.parse(String(data)) as LiveMessage))
    await new Promise((r) => setTimeout(r, 20))

    await call('POST', `/api/shipments/${s.id}/bids`, sea.token, { amountIdr: 4_000_000, mode: 'sea', pickupAt: at(3), deliverBy: at(48) })
    await new Promise((r) => setTimeout(r, 20))
    ws.terminate()

    expect(messages).toContainEqual({ type: 'shipment.updated', shipmentId: s.id })
    const note = messages.find((m) => m.type === 'notification')
    expect(note).toMatchObject({ shipmentId: s.id, title: `New bid on ${s.ref}` })
  })
})

describe('demo seed', () => {
  it('creates accounts and auctions in every phase', async () => {
    expect(await seedDemo(db, clock)).toBe(true)
    expect(await seedDemo(db, clock)).toBe(false)

    const login = await call<AuthResponse>('POST', '/api/auth/login', undefined, { email: 'sari@shipme.demo', password: 'shipme123' })
    const mine = await call<Shipment[]>('GET', '/api/shipments?scope=mine', login.body.token)
    expect(new Set(mine.body.map((s) => s.phase))).toEqual(new Set(['bidding', 'awaiting_award', 'in_transit', 'delivered']))

    const rajawali = await call<AuthResponse>('POST', '/api/auth/login', undefined, { email: 'rajawali@shipme.demo', password: 'shipme123' })
    expect(rajawali.body.user.stats).toMatchObject({ completedJobs: 2, onTimeJobs: 1 })
  })
})
