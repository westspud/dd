import { randomInt, randomUUID } from 'node:crypto'
import {
  MODE_INFO,
  awardSchema,
  checkBid,
  checkShipmentTiming,
  createShipmentSchema,
  derivePhase,
  formatDuration,
  formatIdr,
  formatInZone,
  getProvince,
  isBiddingOpen,
  placeBidSchema,
  provinceTimeZone,
  softCloseExtension,
  summarizePackages,
  type Address,
  type AddressView,
  type Bid,
  type CarrierStats,
  type PackageLine,
  type Shipment,
  type ShippingMode,
  type TimelineEvent
} from '@shipme/shared'
import { transaction, type BidRow, type Db, type EventRow, type ShipmentRow, type UserRow } from './db'
import { conflict, forbidden, invalid, notFound } from './errors'
import type { Publisher } from './live'
import { carrierStats } from './stats'

export type ListScope = 'mine' | 'market' | 'bids' | 'jobs'

export interface ListQuery {
  scope: ListScope
  mode?: ShippingMode
  origin?: string
  destination?: string
  sort?: 'closing' | 'newest'
}

type BidWithCarrier = BidRow & { carrier_name: string; carrier_company: string }

const REF_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const LIST_LIMIT = 200

const displayName = (u: { name: string; company: string }): string => u.company || u.name
const iso = (value: string): string => new Date(value).toISOString()
const route = (s: ShipmentRow): string => {
  const pickup = JSON.parse(s.pickup_json) as Address
  const delivery = JSON.parse(s.delivery_json) as Address
  return `${pickup.city} → ${delivery.city}`
}

/**
 * The auction rules. Every mutation runs synchronously against SQLite, so two bids can never
 * interleave inside one operation; notifications go out after the write has committed.
 */
export class ShipmentService {
  constructor(
    private readonly db: Db,
    private readonly publisher: Publisher,
    private readonly now: () => Date
  ) {}

  create(viewer: UserRow, input: unknown): Shipment {
    requireRole(viewer, 'shipper')
    const data = createShipmentSchema.parse(input)
    const now = this.now()
    const timingErrors = checkShipmentTiming(data, now)
    if (Object.keys(timingErrors).length) throw invalid(timingErrors)

    const id = randomUUID()
    transaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO shipments (
             id, ref, shipper_id, title, category, description, declared_value_idr, packages_json,
             pickup_json, delivery_json, origin_province, destination_province, pickup_ready_at,
             deliver_by, preferred_mode, accept_other_modes, bidding_closes_at, max_budget_idr, created_at)
           VALUES (:id, :ref, :shipper_id, :title, :category, :description, :declared_value_idr, :packages_json,
             :pickup_json, :delivery_json, :origin_province, :destination_province, :pickup_ready_at,
             :deliver_by, :preferred_mode, :accept_other_modes, :bidding_closes_at, :max_budget_idr, :created_at)`
        )
        .run({
          id,
          ref: this.newRef(),
          shipper_id: viewer.id,
          title: data.title,
          category: data.category,
          description: data.description,
          declared_value_idr: data.declaredValueIdr,
          packages_json: JSON.stringify(data.packages),
          pickup_json: JSON.stringify(data.pickup),
          delivery_json: JSON.stringify(data.delivery),
          origin_province: data.pickup.provinceId,
          destination_province: data.delivery.provinceId,
          pickup_ready_at: iso(data.pickupReadyAt),
          deliver_by: iso(data.deliverBy),
          preferred_mode: data.preferredMode,
          accept_other_modes: data.acceptOtherModes ? 1 : 0,
          bidding_closes_at: iso(data.biddingClosesAt),
          max_budget_idr: data.maxBudgetIdr,
          created_at: now.toISOString()
        })
      this.addEvent(id, 'created', now, 'Listed for bidding')
    })
    this.publisher.shipmentUpdated(id, viewer.id)
    return this.get(viewer, id)
  }

  list(viewer: UserRow, query: ListQuery): Shipment[] {
    const now = this.now().toISOString()
    let rows: ShipmentRow[]
    switch (query.scope) {
      case 'mine':
        requireRole(viewer, 'shipper')
        rows = this.db
          .prepare(`SELECT * FROM shipments WHERE shipper_id = ? ORDER BY created_at DESC LIMIT ${LIST_LIMIT}`)
          .all(viewer.id) as unknown as ShipmentRow[]
        break
      case 'market': {
        requireRole(viewer, 'carrier')
        const where = [`status = 'open'`, 'bidding_closes_at > :now']
        const params: Record<string, string> = { now }
        if (query.mode) {
          where.push('(preferred_mode = :mode OR accept_other_modes = 1)')
          params.mode = query.mode
        }
        if (query.origin) {
          where.push('origin_province = :origin')
          params.origin = query.origin
        }
        if (query.destination) {
          where.push('destination_province = :destination')
          params.destination = query.destination
        }
        const order = query.sort === 'newest' ? 'created_at DESC' : 'bidding_closes_at ASC'
        rows = this.db
          .prepare(`SELECT * FROM shipments WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${LIST_LIMIT}`)
          .all(params) as unknown as ShipmentRow[]
        break
      }
      case 'bids':
        requireRole(viewer, 'carrier')
        rows = this.db
          .prepare(
            `SELECT s.* FROM shipments s JOIN bids b ON b.shipment_id = s.id
             WHERE b.carrier_id = ? AND b.status IN ('active', 'lost')
             ORDER BY (s.status = 'open') DESC, s.bidding_closes_at DESC LIMIT ${LIST_LIMIT}`
          )
          .all(viewer.id) as unknown as ShipmentRow[]
        break
      case 'jobs':
        requireRole(viewer, 'carrier')
        rows = this.db
          .prepare(
            `SELECT s.* FROM shipments s JOIN bids b ON b.id = s.winning_bid_id
             WHERE b.carrier_id = ?
             ORDER BY CASE s.status WHEN 'awarded' THEN 0 WHEN 'in_transit' THEN 1 ELSE 2 END, b.deliver_by
             LIMIT ${LIST_LIMIT}`
          )
          .all(viewer.id) as unknown as ShipmentRow[]
        break
    }
    const stats = new Map<string, CarrierStats>()
    return rows.map((row) => this.toView(row, viewer, stats))
  }

  get(viewer: UserRow, id: string): Shipment {
    return this.toView(this.row(id), viewer, new Map())
  }

  placeBid(viewer: UserRow, id: string, input: unknown): Shipment {
    requireRole(viewer, 'carrier')
    const s = this.row(id)
    const now = this.now()
    if (!isBiddingOpen({ status: s.status, biddingClosesAt: s.bidding_closes_at }, now)) {
      throw conflict('bidding_closed', 'Bidding on this shipment has closed')
    }
    const bid = placeBidSchema.parse(input)
    const errors = checkBid(
      {
        preferredMode: s.preferred_mode,
        acceptOtherModes: s.accept_other_modes === 1,
        maxBudgetIdr: s.max_budget_idr,
        pickupReadyAt: s.pickup_ready_at,
        deliverBy: s.deliver_by
      },
      bid,
      now
    )
    if (Object.keys(errors).length) throw invalid(errors)

    const before = this.leadingBid(id)
    const existing = this.db.prepare('SELECT id FROM bids WHERE shipment_id = ? AND carrier_id = ?').get(id, viewer.id)
    let extendedTo: string | null = null
    transaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO bids (id, shipment_id, carrier_id, amount_idr, mode, pickup_at, deliver_by, note, status, created_at, updated_at)
           VALUES (:id, :shipment_id, :carrier_id, :amount_idr, :mode, :pickup_at, :deliver_by, :note, 'active', :now, :now)
           ON CONFLICT (shipment_id, carrier_id) DO UPDATE SET
             amount_idr = excluded.amount_idr, mode = excluded.mode, pickup_at = excluded.pickup_at,
             deliver_by = excluded.deliver_by, note = excluded.note, status = 'active', updated_at = excluded.updated_at`
        )
        .run({
          id: randomUUID(),
          shipment_id: id,
          carrier_id: viewer.id,
          amount_idr: bid.amountIdr,
          mode: bid.mode,
          pickup_at: iso(bid.pickupAt),
          deliver_by: iso(bid.deliverBy),
          note: bid.note,
          now: now.toISOString()
        })
      const after = this.leadingBid(id)
      const newLowest = after?.carrier_id === viewer.id && (!before || after.amount_idr < before.amount_idr)
      if (newLowest) {
        extendedTo = softCloseExtension(s.bidding_closes_at, s.deliver_by, now)
        if (extendedTo) {
          this.db
            .prepare('UPDATE shipments SET bidding_closes_at = ?, extensions = extensions + 1 WHERE id = ?')
            .run(extendedTo, id)
          this.addEvent(id, 'extended', now, 'A late leading bid extended bidding by 5 minutes')
        }
      }
    })

    const carrier = displayName(viewer)
    const deliveryTz = provinceTimeZone(s.destination_province)
    this.publisher.notify(s.shipper_id, {
      shipmentId: id,
      tone: 'info',
      title: `${existing ? 'Updated bid' : 'New bid'} on ${s.ref}`,
      body: `${carrier}: ${formatIdr(bid.amountIdr)} by ${MODE_INFO[bid.mode].label.toLowerCase()}, delivered by ${formatInZone(bid.deliverBy, deliveryTz)}`
    })
    const after = this.leadingBid(id)
    if (before && before.carrier_id !== viewer.id && after?.carrier_id === viewer.id) {
      this.publisher.notify(before.carrier_id, {
        shipmentId: id,
        tone: 'warning',
        title: `Outbid on ${s.ref}`,
        body: `${route(s)}: lowest bid is now ${formatIdr(after.amount_idr)}${extendedTo ? ' — bidding extended 5 minutes' : ''}`
      })
    }
    this.publisher.shipmentUpdated(id, s.shipper_id)
    return this.get(viewer, id)
  }

  withdrawBid(viewer: UserRow, id: string): Shipment {
    requireRole(viewer, 'carrier')
    const s = this.row(id)
    if (!isBiddingOpen({ status: s.status, biddingClosesAt: s.bidding_closes_at }, this.now())) {
      throw conflict('bidding_closed', 'Bids are binding once bidding closes')
    }
    const result = this.db
      .prepare(`UPDATE bids SET status = 'withdrawn', updated_at = ? WHERE shipment_id = ? AND carrier_id = ? AND status = 'active'`)
      .run(this.now().toISOString(), id, viewer.id)
    if (result.changes === 0) throw notFound('Active bid')
    this.publisher.shipmentUpdated(id, s.shipper_id)
    return this.get(viewer, id)
  }

  award(viewer: UserRow, id: string, input: unknown): Shipment {
    const s = this.ownedRow(viewer, id)
    const { bidId } = awardSchema.parse(input)
    if (s.status !== 'open') throw conflict('not_open', 'This shipment has already been awarded or cancelled')
    const bid = this.db
      .prepare(
        `SELECT b.*, u.name AS carrier_name, u.company AS carrier_company FROM bids b JOIN users u ON u.id = b.carrier_id
         WHERE b.id = ? AND b.shipment_id = ?`
      )
      .get(bidId, id) as BidWithCarrier | undefined
    if (!bid || bid.status !== 'active') throw notFound('Bid')
    const now = this.now()
    if (new Date(bid.deliver_by) <= now) {
      throw conflict('bid_expired', "This bid's guaranteed delivery time has already passed")
    }
    const losers = this.db
      .prepare(`SELECT carrier_id FROM bids WHERE shipment_id = ? AND status = 'active' AND id != ?`)
      .all(id, bidId) as { carrier_id: string }[]
    transaction(this.db, () => {
      this.db
        .prepare(`UPDATE shipments SET status = 'awarded', winning_bid_id = ?, awarded_at = ? WHERE id = ?`)
        .run(bidId, now.toISOString(), id)
      this.db.prepare(`UPDATE bids SET status = 'won' WHERE id = ?`).run(bidId)
      this.db.prepare(`UPDATE bids SET status = 'lost' WHERE shipment_id = ? AND status = 'active'`).run(id)
      this.addEvent(id, 'awarded', now, `Awarded to ${displayName({ name: bid.carrier_name, company: bid.carrier_company })} for ${formatIdr(bid.amount_idr)}`)
    })
    const pickupTz = provinceTimeZone(s.origin_province)
    this.publisher.notify(bid.carrier_id, {
      shipmentId: id,
      tone: 'success',
      title: `You won ${s.ref}`,
      body: `${route(s)} for ${formatIdr(bid.amount_idr)}. Pickup planned ${formatInZone(bid.pickup_at, pickupTz)}.`
    })
    for (const loser of losers) {
      this.publisher.notify(loser.carrier_id, {
        shipmentId: id,
        tone: 'info',
        title: `${s.ref} was awarded`,
        body: `${route(s)} went to another carrier.`
      })
    }
    this.publisher.shipmentUpdated(id, s.shipper_id)
    return this.get(viewer, id)
  }

  markPickedUp(viewer: UserRow, id: string): Shipment {
    const { shipment: s, bid } = this.wonRow(viewer, id)
    if (s.status !== 'awarded') throw conflict('wrong_state', 'Only awarded shipments can be picked up')
    const now = this.now()
    transaction(this.db, () => {
      this.db.prepare(`UPDATE shipments SET status = 'in_transit', picked_up_at = ? WHERE id = ?`).run(now.toISOString(), id)
      this.addEvent(id, 'picked_up', now, `Picked up by ${displayName(viewer)} — ${MODE_INFO[bid.mode].label.toLowerCase()} freight`)
    })
    this.publisher.notify(s.shipper_id, {
      shipmentId: id,
      tone: 'info',
      title: `${s.ref} picked up`,
      body: `${displayName(viewer)} collected your goods. Guaranteed delivery by ${formatInZone(bid.deliver_by, provinceTimeZone(s.destination_province))}.`
    })
    this.publisher.shipmentUpdated(id, s.shipper_id)
    return this.get(viewer, id)
  }

  markDelivered(viewer: UserRow, id: string): Shipment {
    const { shipment: s, bid } = this.wonRow(viewer, id)
    if (s.status !== 'in_transit') throw conflict('wrong_state', 'Mark the shipment as picked up first')
    const now = this.now()
    const lateMs = now.getTime() - new Date(bid.deliver_by).getTime()
    const verdict = lateMs <= 0 ? 'on time' : `${formatDuration(lateMs)} late`
    transaction(this.db, () => {
      this.db.prepare(`UPDATE shipments SET status = 'delivered', delivered_at = ? WHERE id = ?`).run(now.toISOString(), id)
      this.addEvent(id, 'delivered', now, `Delivered ${verdict}`)
    })
    this.publisher.notify(s.shipper_id, {
      shipmentId: id,
      tone: lateMs <= 0 ? 'success' : 'warning',
      title: `${s.ref} delivered ${verdict}`,
      body: `${displayName(viewer)} delivered to ${getProvince(s.destination_province).name}.`
    })
    this.publisher.shipmentUpdated(id, s.shipper_id)
    return this.get(viewer, id)
  }

  cancel(viewer: UserRow, id: string): Shipment {
    const s = this.ownedRow(viewer, id)
    if (s.status !== 'open') throw conflict('not_open', 'Only shipments that have not been awarded can be cancelled')
    const now = this.now()
    const bidders = this.db
      .prepare(`SELECT carrier_id FROM bids WHERE shipment_id = ? AND status = 'active'`)
      .all(id) as { carrier_id: string }[]
    transaction(this.db, () => {
      this.db.prepare(`UPDATE shipments SET status = 'cancelled', cancelled_at = ? WHERE id = ?`).run(now.toISOString(), id)
      this.addEvent(id, 'cancelled', now, 'Cancelled by the shipper')
    })
    for (const b of bidders) {
      this.publisher.notify(b.carrier_id, {
        shipmentId: id,
        tone: 'info',
        title: `${s.ref} cancelled`,
        body: `The shipper cancelled ${route(s)}.`
      })
    }
    this.publisher.shipmentUpdated(id, s.shipper_id)
    return this.get(viewer, id)
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  private row(id: string): ShipmentRow {
    const row = this.db.prepare('SELECT * FROM shipments WHERE id = ?').get(id) as ShipmentRow | undefined
    if (!row) throw notFound()
    return row
  }

  private ownedRow(viewer: UserRow, id: string): ShipmentRow {
    requireRole(viewer, 'shipper')
    const row = this.row(id)
    if (row.shipper_id !== viewer.id) throw notFound()
    return row
  }

  private wonRow(viewer: UserRow, id: string): { shipment: ShipmentRow; bid: BidRow } {
    requireRole(viewer, 'carrier')
    const shipment = this.row(id)
    const bid = shipment.winning_bid_id
      ? (this.db.prepare('SELECT * FROM bids WHERE id = ?').get(shipment.winning_bid_id) as BidRow | undefined)
      : undefined
    if (!bid || bid.carrier_id !== viewer.id) throw forbidden('Only the carrier who won this shipment can update it')
    return { shipment, bid }
  }

  private leadingBid(shipmentId: string): BidRow | undefined {
    return this.db
      .prepare(`SELECT * FROM bids WHERE shipment_id = ? AND status = 'active' ORDER BY amount_idr, updated_at LIMIT 1`)
      .get(shipmentId) as BidRow | undefined
  }

  private addEvent(shipmentId: string, kind: TimelineEvent['kind'], at: Date, text: string): void {
    this.db.prepare('INSERT INTO events (shipment_id, kind, at, text) VALUES (?, ?, ?, ?)').run(shipmentId, kind, at.toISOString(), text)
  }

  private newRef(): string {
    for (;;) {
      let ref = 'SM-'
      for (let i = 0; i < 6; i++) ref += REF_ALPHABET[randomInt(REF_ALPHABET.length)]
      if (!this.db.prepare('SELECT 1 FROM shipments WHERE ref = ?').get(ref)) return ref
    }
  }

  /** Builds what this viewer may see of a shipment, or throws 404 if they may not see it at all. */
  private toView(row: ShipmentRow, viewer: UserRow, statsCache: Map<string, CarrierStats>): Shipment {
    const stats = (carrierId: string): CarrierStats => {
      let s = statsCache.get(carrierId)
      if (!s) statsCache.set(carrierId, (s = carrierStats(this.db, carrierId)))
      return s
    }
    const toBid = (b: BidWithCarrier): Bid => ({
      id: b.id,
      shipmentId: b.shipment_id,
      carrierId: b.carrier_id,
      carrierName: displayName({ name: b.carrier_name, company: b.carrier_company }),
      carrierStats: stats(b.carrier_id),
      amountIdr: b.amount_idr,
      mode: b.mode,
      pickupAt: b.pickup_at,
      deliverBy: b.deliver_by,
      note: b.note,
      status: b.status,
      createdAt: b.created_at,
      updatedAt: b.updated_at
    })

    const bidRows = this.db
      .prepare(
        `SELECT b.*, u.name AS carrier_name, u.company AS carrier_company FROM bids b JOIN users u ON u.id = b.carrier_id
         WHERE b.shipment_id = ? ORDER BY b.amount_idr, b.updated_at`
      )
      .all(row.id) as unknown as BidWithCarrier[]
    const visibleBids = bidRows.filter((b) => b.status !== 'withdrawn')
    const myBidRow = viewer.role === 'carrier' ? bidRows.find((b) => b.carrier_id === viewer.id) : undefined
    const winningRow = row.winning_bid_id ? bidRows.find((b) => b.id === row.winning_bid_id) : undefined

    const isOwner = viewer.id === row.shipper_id
    const isWinner = winningRow?.carrier_id === viewer.id
    if (viewer.role === 'shipper' ? !isOwner : row.status !== 'open' && !myBidRow) throw notFound()
    const full = isOwner || isWinner

    const shipper = this.db.prepare('SELECT name, company FROM users WHERE id = ?').get(row.shipper_id) as {
      name: string
      company: string
    }
    const packages = JSON.parse(row.packages_json) as PackageLine[]
    const address = (json: string): AddressView => {
      const a = JSON.parse(json) as Address
      const area: AddressView = { district: a.district, city: a.city, provinceId: a.provinceId, postalCode: a.postalCode }
      return full ? { ...area, street: a.street, contactName: a.contactName, phone: a.phone, notes: a.notes } : area
    }
    const events = this.db.prepare('SELECT * FROM events WHERE shipment_id = ? ORDER BY id').all(row.id) as unknown as EventRow[]
    const timeline: TimelineEvent[] = events
      .filter((e) => full || !['picked_up', 'delivered'].includes(e.kind))
      .map((e) => ({
        kind: e.kind as TimelineEvent['kind'],
        at: e.at,
        text: !full && e.kind === 'awarded' ? 'Awarded to a carrier' : e.text
      }))

    const bidCount = visibleBids.length
    return {
      id: row.id,
      ref: row.ref,
      shipperId: row.shipper_id,
      shipperName: displayName(shipper),
      title: row.title,
      category: row.category as Shipment['category'],
      description: row.description,
      declaredValueIdr: row.declared_value_idr,
      packages,
      summary: summarizePackages(packages),
      pickup: address(row.pickup_json),
      delivery: address(row.delivery_json),
      addressesRedacted: !full,
      pickupReadyAt: row.pickup_ready_at,
      deliverBy: row.deliver_by,
      preferredMode: row.preferred_mode,
      acceptOtherModes: row.accept_other_modes === 1,
      biddingClosesAt: row.bidding_closes_at,
      maxBudgetIdr: row.max_budget_idr,
      status: row.status,
      phase: derivePhase({ status: row.status, biddingClosesAt: row.bidding_closes_at, bidCount }, this.now()),
      extensions: row.extensions,
      createdAt: row.created_at,
      awardedAt: row.awarded_at,
      pickedUpAt: row.picked_up_at,
      deliveredAt: row.delivered_at,
      cancelledAt: row.cancelled_at,
      bidCount,
      lowestBidIdr: bidCount ? Math.min(...visibleBids.map((b) => b.amount_idr)) : null,
      myBid: myBidRow ? toBid(myBidRow) : null,
      myBidLeading: myBidRow?.status === 'active' && visibleBids.find((b) => b.status === 'active')?.id === myBidRow.id,
      bids: isOwner ? visibleBids.map(toBid) : null,
      winningBid: full && winningRow ? toBid(winningRow) : null,
      deliveredOnTime:
        row.delivered_at && winningRow && full ? new Date(row.delivered_at) <= new Date(winningRow.deliver_by) : null,
      timeline
    }
  }
}

function requireRole(viewer: UserRow, role: UserRow['role']): void {
  if (viewer.role !== role) throw forbidden(role === 'shipper' ? 'Only shippers can do this' : 'Only carriers can do this')
}
