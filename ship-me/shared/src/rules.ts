import { z } from 'zod'
import { CARGO_CATEGORIES, SHIPPING_MODES, MODE_INFO, type ShippingMode } from './freight'
import { formatIdr, normalizeIndonesianPhone } from './format'
import { PROVINCE_IDS } from './indonesia'
import type { ShipmentPhase, ShipmentStatus } from './types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** An auction must run at least this long… */
export const MIN_AUCTION_MS = 10 * MINUTE
/** …and at most this long. */
export const MAX_AUCTION_MS = 30 * DAY
/** The guaranteed delivery time can be at most this far out. */
export const MAX_DELIVERY_HORIZON_MS = 180 * DAY
/** A new lowest bid inside this window before close pushes the close back by the same amount. */
export const SOFT_CLOSE_MS = 5 * MINUTE
/** Grace for pickup times typed "now" in a minute-precision picker. */
const PICKUP_GRACE_MS = 10 * MINUTE

export type FieldErrors = Record<string, string>

const phoneSchema = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const normalized = normalizeIndonesianPhone(value)
    if (!normalized) {
      ctx.issues.push({
        code: 'custom',
        input: value,
        message: 'Enter an Indonesian number, e.g. 0812 3456 7890'
      })
      return z.NEVER
    }
    return normalized
  })

export const addressSchema = z.object({
  contactName: z.string().trim().min(2, 'Who should the driver ask for?').max(80),
  phone: phoneSchema,
  street: z.string().trim().min(5, 'Street, number and RT/RW').max(200),
  district: z.string().trim().min(2, 'Kelurahan / kecamatan').max(80),
  city: z.string().trim().min(2, 'Kota / kabupaten').max(80),
  provinceId: z.enum(PROVINCE_IDS, 'Choose a province'),
  postalCode: z.string().trim().regex(/^[1-9]\d{4}$/, 'Five-digit kode pos'),
  notes: z.string().trim().max(200).default('')
})
export type AddressInput = z.input<typeof addressSchema>
export type Address = z.output<typeof addressSchema>

export const packageLineSchema = z.object({
  quantity: z.int('Whole pieces only').min(1, 'At least 1').max(999, 'Max 999'),
  lengthCm: z.number('Required').positive('Required').max(1500, 'Max 1,500 cm'),
  widthCm: z.number('Required').positive('Required').max(1500, 'Max 1,500 cm'),
  heightCm: z.number('Required').positive('Required').max(1500, 'Max 1,500 cm'),
  weightKg: z.number('Required').positive('Required').max(50_000, 'Max 50,000 kg per piece')
})

const isoInstant = z.iso.datetime({ offset: true, message: 'Pick a date and time' })

export const createShipmentSchema = z.object({
  title: z.string().trim().min(3, 'Give the shipment a short title').max(100),
  category: z.enum(CARGO_CATEGORIES),
  description: z.string().trim().max(1000).default(''),
  declaredValueIdr: z.int().min(0).max(10_000_000_000_000).nullable().default(null),
  packages: z.array(packageLineSchema).min(1, 'Add at least one package').max(50),
  pickup: addressSchema,
  delivery: addressSchema,
  pickupReadyAt: isoInstant,
  deliverBy: isoInstant,
  preferredMode: z.enum(SHIPPING_MODES),
  acceptOtherModes: z.boolean().default(false),
  biddingClosesAt: isoInstant,
  maxBudgetIdr: z.int().min(10_000, 'At least Rp 10.000').max(1_000_000_000_000).nullable().default(null)
})
export type CreateShipmentInput = z.input<typeof createShipmentSchema>
export type CreateShipment = z.output<typeof createShipmentSchema>

export const placeBidSchema = z.object({
  amountIdr: z.int('Whole rupiah only').min(10_000, 'Minimum bid is Rp 10.000').max(1_000_000_000_000),
  mode: z.enum(SHIPPING_MODES),
  pickupAt: isoInstant,
  deliverBy: isoInstant,
  note: z.string().trim().max(500).default('')
})
export type PlaceBidInput = z.input<typeof placeBidSchema>
export type PlaceBid = z.output<typeof placeBidSchema>

export const registerSchema = z.object({
  role: z.enum(['shipper', 'carrier']),
  name: z.string().trim().min(2, 'Your name').max(80),
  company: z.string().trim().max(120).default(''),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email')),
  phone: phoneSchema,
  password: z.string().min(8, 'Use at least 8 characters').max(200)
})
export type RegisterInput = z.input<typeof registerSchema>

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'Required'),
  password: z.string().min(1, 'Required')
})
export type LoginInput = z.input<typeof loginSchema>

export const awardSchema = z.object({ bidId: z.string().min(1) })

/** Flattens zod issues to `{ "pickup.postalCode": "Five-digit kode pos" }` (first issue per path wins). */
export function fieldErrorsFromZod(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {}
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_form'
    out[key] ??= issue.message
  }
  return out
}

const ms = (iso: string): number => new Date(iso).getTime()

/** Cross-field timing rules for a new shipment. Runs on the client for feedback and on the server as authority. */
export function checkShipmentTiming(
  s: Pick<CreateShipment, 'pickupReadyAt' | 'deliverBy' | 'biddingClosesAt'>,
  now: Date
): FieldErrors {
  const errors: FieldErrors = {}
  const t = now.getTime()
  if (ms(s.biddingClosesAt) < t + MIN_AUCTION_MS) {
    errors.biddingClosesAt = 'Bidding must stay open for at least 10 minutes'
  } else if (ms(s.biddingClosesAt) > t + MAX_AUCTION_MS) {
    errors.biddingClosesAt = 'Bidding can run for at most 30 days'
  }
  if (ms(s.deliverBy) <= ms(s.pickupReadyAt) + HOUR) {
    errors.deliverBy = 'Delivery deadline must be at least 1 hour after the goods are ready'
  } else if (ms(s.deliverBy) <= ms(s.biddingClosesAt)) {
    errors.deliverBy = 'Delivery deadline must be after bidding closes'
  } else if (ms(s.deliverBy) > t + MAX_DELIVERY_HORIZON_MS) {
    errors.deliverBy = 'Delivery deadline can be at most 180 days away'
  }
  return errors
}

/** The parts of a shipment a bid is checked against. */
export interface BidTerms {
  preferredMode: ShippingMode
  acceptOtherModes: boolean
  maxBudgetIdr: number | null
  pickupReadyAt: string
  deliverBy: string
}

export function checkBid(terms: BidTerms, bid: Pick<PlaceBid, 'amountIdr' | 'mode' | 'pickupAt' | 'deliverBy'>, now: Date): FieldErrors {
  const errors: FieldErrors = {}
  if (terms.maxBudgetIdr !== null && bid.amountIdr > terms.maxBudgetIdr) {
    errors.amountIdr = `Shipper's budget is ${formatIdr(terms.maxBudgetIdr)}`
  }
  if (bid.mode !== terms.preferredMode && !terms.acceptOtherModes) {
    errors.mode = `Shipper only accepts ${MODE_INFO[terms.preferredMode].label.toLowerCase()} freight`
  }
  if (ms(bid.pickupAt) < ms(terms.pickupReadyAt)) {
    errors.pickupAt = 'Goods are not ready for pickup yet at that time'
  } else if (ms(bid.pickupAt) < now.getTime() - PICKUP_GRACE_MS) {
    errors.pickupAt = 'Pickup time is in the past'
  }
  if (ms(bid.deliverBy) <= ms(bid.pickupAt)) {
    errors.deliverBy = 'Delivery must be after pickup'
  } else if (ms(bid.deliverBy) > ms(terms.deliverBy)) {
    errors.deliverBy = "Later than the shipper's delivery deadline"
  }
  return errors
}

export function isBiddingOpen(s: { status: ShipmentStatus; biddingClosesAt: string }, now: Date): boolean {
  return s.status === 'open' && now.getTime() < ms(s.biddingClosesAt)
}

export function derivePhase(
  s: { status: ShipmentStatus; biddingClosesAt: string; bidCount: number },
  now: Date
): ShipmentPhase {
  if (s.status !== 'open') return s.status
  if (isBiddingOpen(s, now)) return 'bidding'
  return s.bidCount > 0 ? 'awaiting_award' : 'no_bids'
}

/**
 * Anti-sniping: a new lowest bid in the final {@link SOFT_CLOSE_MS} moves the close to
 * now + SOFT_CLOSE_MS, never past the delivery deadline. Returns null when no change is due.
 */
export function softCloseExtension(biddingClosesAt: string, deliverBy: string, now: Date): string | null {
  const close = ms(biddingClosesAt)
  if (close - now.getTime() > SOFT_CLOSE_MS) return null
  const extended = Math.min(now.getTime() + SOFT_CLOSE_MS, ms(deliverBy) - MINUTE)
  return extended > close ? new Date(extended).toISOString() : null
}
