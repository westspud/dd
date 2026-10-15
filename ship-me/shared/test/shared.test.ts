import { describe, expect, it } from 'vitest'
import {
  PROVINCES,
  checkBid,
  checkShipmentTiming,
  createShipmentSchema,
  derivePhase,
  fieldErrorsFromZod,
  formatDuration,
  formatIdr,
  formatInZone,
  formatKg,
  isInterIsland,
  normalizeIndonesianPhone,
  provinceTimeZone,
  routeAdvice,
  softCloseExtension,
  summarizePackages,
  utcIsoToWallTime,
  wallTimeToUtcIso,
  type BidTerms
} from '../src'

describe('indonesia', () => {
  it('lists all 38 provinces with unique ids', () => {
    expect(PROVINCES).toHaveLength(38)
    expect(new Set(PROVINCES.map((p) => p.id)).size).toBe(38)
  })

  it('maps provinces to the right time zone', () => {
    expect(provinceTimeZone('dki-jakarta')).toBe('WIB')
    expect(provinceTimeZone('kalimantan-barat')).toBe('WIB')
    expect(provinceTimeZone('kalimantan-timur')).toBe('WITA')
    expect(provinceTimeZone('bali')).toBe('WITA')
    expect(provinceTimeZone('sulawesi-selatan')).toBe('WITA')
    expect(provinceTimeZone('maluku')).toBe('WIT')
    expect(provinceTimeZone('papua-pegunungan')).toBe('WIT')
  })

  it('detects inter-island routes', () => {
    expect(isInterIsland('dki-jakarta', 'jawa-timur')).toBe(false)
    expect(isInterIsland('dki-jakarta', 'sulawesi-selatan')).toBe(true)
  })
})

describe('freight', () => {
  it('computes actual, volumetric and chargeable weight per mode', () => {
    // 2 boxes of 60×50×40 cm at 12 kg: 240,000 cm³ total, 24 kg actual.
    const s = summarizePackages([{ quantity: 2, lengthCm: 60, widthCm: 50, heightCm: 40, weightKg: 12 }])
    expect(s.pieces).toBe(2)
    expect(s.actualWeightKg).toBe(24)
    expect(s.volumeM3).toBe(0.24)
    expect(s.chargeableWeightKg.air).toBe(40) // 240000 / 6000
    expect(s.chargeableWeightKg.road).toBe(60) // 240000 / 4000
    expect(s.chargeableWeightKg.sea).toBe(240) // 0.24 m³ × 1000
    expect(s.longestSideCm).toBe(60)
  })

  it('uses actual weight when heavier than volumetric and rounds up to 0.5 kg', () => {
    const s = summarizePackages([{ quantity: 1, lengthCm: 10, widthCm: 10, heightCm: 10, weightKg: 7.2 }])
    expect(s.chargeableWeightKg.air).toBe(7.5)
    expect(s.chargeableWeightKg.road).toBe(7.5)
    expect(s.chargeableWeightKg.sea).toBe(7.5)
  })

  it('advises on awkward mode choices', () => {
    expect(routeAdvice('dki-jakarta', 'jawa-timur', 'sea')).toMatch(/same island/)
    expect(routeAdvice('jawa-timur', 'bali', 'road')).toMatch(/RoRo/)
    expect(routeAdvice('dki-jakarta', 'papua', 'air')).toBeNull()
  })
})

describe('time', () => {
  it('converts wall time in each zone to UTC and back', () => {
    expect(wallTimeToUtcIso('2026-10-20T14:00', 'WIB')).toBe('2026-10-20T07:00:00.000Z')
    expect(wallTimeToUtcIso('2026-10-20T14:00', 'WITA')).toBe('2026-10-20T06:00:00.000Z')
    expect(wallTimeToUtcIso('2026-10-20T08:00', 'WIT')).toBe('2026-10-19T23:00:00.000Z')
    expect(utcIsoToWallTime('2026-10-19T23:00:00.000Z', 'WIT')).toBe('2026-10-20T08:00')
  })

  it('formats an instant in the local zone of the address', () => {
    expect(formatInZone('2026-10-20T06:00:00.000Z', 'WITA')).toBe('Tue 20 Oct 2026, 14:00 WITA')
    expect(formatInZone('2026-10-20T06:00:00.000Z', 'WIB', { weekday: false })).toBe('20 Oct 2026, 13:00 WIB')
  })

  it('formats durations compactly', () => {
    expect(formatDuration(42_000)).toBe('42s')
    expect(formatDuration(5 * 60_000 + 3000)).toBe('5m 03s')
    expect(formatDuration(3 * 3_600_000 + 5 * 60_000)).toBe('3h 05m')
    expect(formatDuration(50 * 3_600_000)).toBe('2d 2h')
    expect(formatDuration(-1)).toBe('0s')
  })
})

describe('format', () => {
  it('formats rupiah with dot grouping', () => {
    expect(formatIdr(1_250_000)).toBe('Rp 1.250.000')
    expect(formatIdr(950)).toBe('Rp 950')
  })

  it('formats kilograms', () => {
    expect(formatKg(1234.56)).toBe('1,234.6 kg')
    expect(formatKg(40)).toBe('40 kg')
  })

  it('normalises Indonesian phone numbers', () => {
    expect(normalizeIndonesianPhone('0812-3456-7890')).toBe('+6281234567890')
    expect(normalizeIndonesianPhone('+62 812 3456 7890')).toBe('+6281234567890')
    expect(normalizeIndonesianPhone('6281234567890')).toBe('+6281234567890')
    expect(normalizeIndonesianPhone('(021) 555 1234')).toBe('+62215551234')
    expect(normalizeIndonesianPhone('12345')).toBeNull()
    expect(normalizeIndonesianPhone('+1 415 555 0100')).toBeNull()
  })
})

describe('rules', () => {
  const now = new Date('2026-10-15T00:00:00.000Z')
  const at = (hours: number): string => new Date(now.getTime() + hours * 3_600_000).toISOString()

  const address = {
    contactName: 'Budi',
    phone: '0812 3456 7890',
    street: 'Jl. Merdeka No. 10, RT 01/RW 02',
    district: 'Gambir',
    city: 'Jakarta Pusat',
    provinceId: 'dki-jakarta',
    postalCode: '10110'
  }

  it('parses a shipment and reports nested field errors', () => {
    const ok = createShipmentSchema.safeParse({
      title: 'Office chairs',
      category: 'furniture',
      packages: [{ quantity: 4, lengthCm: 70, widthCm: 70, heightCm: 110, weightKg: 15 }],
      pickup: address,
      delivery: { ...address, provinceId: 'sulawesi-selatan', city: 'Makassar', postalCode: '90111' },
      pickupReadyAt: at(2),
      deliverBy: at(96),
      preferredMode: 'sea',
      biddingClosesAt: at(24)
    })
    expect(ok.success).toBe(true)
    expect(ok.data?.pickup.phone).toBe('+6281234567890')
    expect(ok.data?.maxBudgetIdr).toBeNull()

    const bad = createShipmentSchema.safeParse({
      title: 'x',
      category: 'furniture',
      packages: [{ quantity: 0, lengthCm: 70, widthCm: 70, heightCm: 110, weightKg: 15 }],
      pickup: { ...address, postalCode: '123', phone: 'call me' },
      delivery: address,
      pickupReadyAt: at(2),
      deliverBy: at(96),
      preferredMode: 'rocket',
      biddingClosesAt: at(24)
    })
    expect(bad.success).toBe(false)
    const fields = fieldErrorsFromZod(bad.error!)
    expect(Object.keys(fields).sort()).toEqual(
      ['packages.0.quantity', 'pickup.phone', 'pickup.postalCode', 'preferredMode', 'title'].sort()
    )
  })

  it('checks shipment timing', () => {
    expect(checkShipmentTiming({ pickupReadyAt: at(2), deliverBy: at(96), biddingClosesAt: at(24) }, now)).toEqual({})
    expect(checkShipmentTiming({ pickupReadyAt: at(2), deliverBy: at(96), biddingClosesAt: at(0.1) }, now)).toHaveProperty(
      'biddingClosesAt'
    )
    expect(checkShipmentTiming({ pickupReadyAt: at(2), deliverBy: at(2.5), biddingClosesAt: at(1) }, now)).toHaveProperty(
      'deliverBy'
    )
    expect(checkShipmentTiming({ pickupReadyAt: at(2), deliverBy: at(20), biddingClosesAt: at(24) }, now).deliverBy).toMatch(
      /after bidding closes/
    )
  })

  it('checks bids against the shipment terms', () => {
    const terms: BidTerms = {
      preferredMode: 'sea',
      acceptOtherModes: false,
      maxBudgetIdr: 5_000_000,
      pickupReadyAt: at(2),
      deliverBy: at(96)
    }
    expect(checkBid(terms, { amountIdr: 4_000_000, mode: 'sea', pickupAt: at(26), deliverBy: at(90) }, now)).toEqual({})
    const errors = checkBid(terms, { amountIdr: 6_000_000, mode: 'air', pickupAt: at(1), deliverBy: at(100) }, now)
    expect(Object.keys(errors).sort()).toEqual(['amountIdr', 'deliverBy', 'mode', 'pickupAt'])
    expect(checkBid({ ...terms, acceptOtherModes: true }, { amountIdr: 1_000_000, mode: 'air', pickupAt: at(3), deliverBy: at(10) }, now)).toEqual({})
  })

  it('derives the display phase', () => {
    expect(derivePhase({ status: 'open', biddingClosesAt: at(1), bidCount: 0 }, now)).toBe('bidding')
    expect(derivePhase({ status: 'open', biddingClosesAt: at(-1), bidCount: 2 }, now)).toBe('awaiting_award')
    expect(derivePhase({ status: 'open', biddingClosesAt: at(-1), bidCount: 0 }, now)).toBe('no_bids')
    expect(derivePhase({ status: 'delivered', biddingClosesAt: at(-1), bidCount: 2 }, now)).toBe('delivered')
  })

  it('extends the auction for late leading bids only', () => {
    expect(softCloseExtension(at(1), at(96), now)).toBeNull()
    expect(softCloseExtension(new Date(now.getTime() + 60_000).toISOString(), at(96), now)).toBe(
      new Date(now.getTime() + 5 * 60_000).toISOString()
    )
  })
})
