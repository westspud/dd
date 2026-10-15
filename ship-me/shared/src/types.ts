import type { CargoCategory, PackageLine, PackageSummary, ShippingMode } from './freight'
import type { ProvinceId } from './indonesia'

export type Role = 'shipper' | 'carrier'

export interface CarrierStats {
  completedJobs: number
  onTimeJobs: number
  /** 0–1, or null before the first delivery. */
  onTimeRate: number | null
}

export interface User {
  id: string
  role: Role
  name: string
  company: string
  email: string
  phone: string
  createdAt: string
  stats: CarrierStats | null
}

export interface AuthResponse {
  token: string
  user: User
}

/** Stored lifecycle state. */
export type ShipmentStatus = 'open' | 'awarded' | 'in_transit' | 'delivered' | 'cancelled'

/**
 * What the UI shows: an `open` shipment is either still `bidding`, or its auction has ended and
 * it is `awaiting_award` (has bids) or has `no_bids`.
 */
export type ShipmentPhase =
  | 'bidding'
  | 'awaiting_award'
  | 'no_bids'
  | 'awarded'
  | 'in_transit'
  | 'delivered'
  | 'cancelled'

/**
 * Street, contact and notes are only sent to the shipper who owns the shipment and to the
 * carrier who won it. Everyone else sees the area (district, city, province, postal code).
 */
export interface AddressView {
  district: string
  city: string
  provinceId: ProvinceId
  postalCode: string
  street?: string
  contactName?: string
  phone?: string
  notes?: string
}

export type BidStatus = 'active' | 'withdrawn' | 'won' | 'lost'

export interface Bid {
  id: string
  shipmentId: string
  carrierId: string
  carrierName: string
  carrierStats: CarrierStats
  amountIdr: number
  mode: ShippingMode
  pickupAt: string
  deliverBy: string
  note: string
  status: BidStatus
  createdAt: string
  updatedAt: string
}

export interface TimelineEvent {
  kind: 'created' | 'extended' | 'awarded' | 'picked_up' | 'delivered' | 'cancelled'
  at: string
  text: string
}

export interface Shipment {
  id: string
  /** Human-friendly reference, e.g. "SM-7KQ3PX". */
  ref: string
  shipperId: string
  shipperName: string
  title: string
  category: CargoCategory
  description: string
  declaredValueIdr: number | null
  packages: PackageLine[]
  summary: PackageSummary
  pickup: AddressView
  delivery: AddressView
  addressesRedacted: boolean
  pickupReadyAt: string
  /** Latest acceptable delivery time at the delivery address (the shipper's guarantee requirement). */
  deliverBy: string
  preferredMode: ShippingMode
  acceptOtherModes: boolean
  biddingClosesAt: string
  maxBudgetIdr: number | null
  status: ShipmentStatus
  phase: ShipmentPhase
  extensions: number
  createdAt: string
  awardedAt: string | null
  pickedUpAt: string | null
  deliveredAt: string | null
  cancelledAt: string | null
  bidCount: number
  lowestBidIdr: number | null
  /** The viewing carrier's own bid. */
  myBid: Bid | null
  /** Whether the viewing carrier's bid is currently the one to beat (lowest, earliest on ties). */
  myBidLeading: boolean
  /** All active/decided bids, cheapest first — only for the owning shipper. */
  bids: Bid[] | null
  winningBid: Bid | null
  /** Set once delivered: whether delivery met the winning bid's guaranteed time. */
  deliveredOnTime: boolean | null
  timeline: TimelineEvent[]
}

export interface ApiErrorBody {
  error: {
    code: string
    message: string
    fields?: Record<string, string>
  }
}

export type LiveMessage =
  | { type: 'hello'; userId: string }
  | { type: 'shipment.updated'; shipmentId: string }
  | {
      type: 'notification'
      shipmentId: string
      title: string
      body: string
      tone: 'info' | 'success' | 'warning'
    }
