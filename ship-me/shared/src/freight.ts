import { isInterIsland, getProvince } from './indonesia'

export const SHIPPING_MODES = ['air', 'sea', 'road'] as const
export type ShippingMode = (typeof SHIPPING_MODES)[number]

export interface ModeInfo {
  label: string
  /** cm³ per chargeable kg. Volumetric weight = L × W × H (cm) ÷ divisor. */
  volumetricDivisor: number
  summary: string
}

/**
 * Volumetric divisors follow common Indonesian practice: IATA 6000 for air cargo, 4000 for
 * domestic trucking, and the sea-freight "weight or measure" rule where 1 m³ bills as 1,000 kg.
 */
export const MODE_INFO: Record<ShippingMode, ModeInfo> = {
  air: {
    label: 'Air',
    volumetricDivisor: 6000,
    summary: 'Fastest door-to-door, priced on L×W×H ÷ 6000.'
  },
  sea: {
    label: 'Sea',
    volumetricDivisor: 1000,
    summary: 'Best value for heavy or bulky cargo between islands; 1 m³ bills as 1,000 kg.'
  },
  road: {
    label: 'Road',
    volumetricDivisor: 4000,
    summary: 'Trucking, including RoRo ferry crossings; priced on L×W×H ÷ 4000.'
  }
}

export const CARGO_CATEGORIES = [
  'general',
  'documents',
  'electronics',
  'furniture',
  'food',
  'fragile',
  'machinery',
  'building_materials',
  'vehicle',
  'other'
] as const
export type CargoCategory = (typeof CARGO_CATEGORIES)[number]

export const CATEGORY_LABELS: Record<CargoCategory, string> = {
  general: 'General goods',
  documents: 'Documents',
  electronics: 'Electronics',
  furniture: 'Furniture',
  food: 'Food & perishables',
  fragile: 'Fragile items',
  machinery: 'Machinery & parts',
  building_materials: 'Building materials',
  vehicle: 'Vehicle / motorbike',
  other: 'Other'
}

export interface PackageLine {
  quantity: number
  lengthCm: number
  widthCm: number
  heightCm: number
  /** Weight of ONE piece in kg. */
  weightKg: number
}

export interface PackageSummary {
  pieces: number
  actualWeightKg: number
  volumeM3: number
  /** max(actual, volumetric) per mode, rounded up to the next 0.5 kg as carriers bill it. */
  chargeableWeightKg: Record<ShippingMode, number>
  /** Longest single side in cm — tells carriers whether it fits a van, truck or ULD. */
  longestSideCm: number
  heaviestPieceKg: number
}

const roundUpToHalf = (kg: number): number => Math.ceil(kg * 2 - 1e-9) / 2
const round = (n: number, places: number): number => {
  const f = 10 ** places
  return Math.round(n * f) / f
}

export function summarizePackages(lines: readonly PackageLine[]): PackageSummary {
  let pieces = 0
  let actual = 0
  let volumeCm3 = 0
  let longest = 0
  let heaviest = 0
  for (const line of lines) {
    pieces += line.quantity
    actual += line.quantity * line.weightKg
    volumeCm3 += line.quantity * line.lengthCm * line.widthCm * line.heightCm
    longest = Math.max(longest, line.lengthCm, line.widthCm, line.heightCm)
    heaviest = Math.max(heaviest, line.weightKg)
  }
  const chargeable = {} as Record<ShippingMode, number>
  for (const mode of SHIPPING_MODES) {
    const volumetric = volumeCm3 / MODE_INFO[mode].volumetricDivisor
    chargeable[mode] = roundUpToHalf(Math.max(actual, volumetric))
  }
  return {
    pieces,
    actualWeightKg: round(actual, 2),
    volumeM3: round(volumeCm3 / 1_000_000, 3),
    chargeableWeightKg: chargeable,
    longestSideCm: longest,
    heaviestPieceKg: heaviest
  }
}

/** Short advisory shown to shippers when their preferred mode is a stretch for the route. */
export function routeAdvice(
  originProvinceId: string,
  destinationProvinceId: string,
  mode: ShippingMode
): string | null {
  if (!isInterIsland(originProvinceId, destinationProvinceId)) {
    if (mode === 'sea') {
      return 'Origin and destination are on the same island — road is usually faster and cheaper than sea.'
    }
    return null
  }
  if (mode !== 'road') return null
  const from = getProvince(originProvinceId).island
  const to = getProvince(destinationProvinceId).island
  return `${from} → ${to} by road needs a RoRo ferry crossing; allow extra time for port queues.`
}
