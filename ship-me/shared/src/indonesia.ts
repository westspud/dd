/**
 * Indonesian geography used by Ship Me: the 38 provinces, the island group each belongs to,
 * and the time zone the province keeps. Indonesia does not observe daylight saving time, so
 * every zone is a fixed UTC offset.
 */

export type TimeZoneCode = 'WIB' | 'WITA' | 'WIT'

export interface TimeZoneInfo {
  code: TimeZoneCode
  iana: string
  utcOffsetHours: number
  name: string
}

export const TIME_ZONES: Record<TimeZoneCode, TimeZoneInfo> = {
  WIB: { code: 'WIB', iana: 'Asia/Jakarta', utcOffsetHours: 7, name: 'Western Indonesia Time' },
  WITA: { code: 'WITA', iana: 'Asia/Makassar', utcOffsetHours: 8, name: 'Central Indonesia Time' },
  WIT: { code: 'WIT', iana: 'Asia/Jayapura', utcOffsetHours: 9, name: 'Eastern Indonesia Time' }
}

export const ISLAND_GROUPS = [
  'Sumatra',
  'Java',
  'Bali & Nusa Tenggara',
  'Kalimantan',
  'Sulawesi',
  'Maluku',
  'Papua'
] as const
export type IslandGroup = (typeof ISLAND_GROUPS)[number]

export interface Province {
  id: string
  name: string
  island: IslandGroup
  tz: TimeZoneCode
}

export const PROVINCES = [
  { id: 'aceh', name: 'Aceh', island: 'Sumatra', tz: 'WIB' },
  { id: 'sumatera-utara', name: 'Sumatera Utara', island: 'Sumatra', tz: 'WIB' },
  { id: 'sumatera-barat', name: 'Sumatera Barat', island: 'Sumatra', tz: 'WIB' },
  { id: 'riau', name: 'Riau', island: 'Sumatra', tz: 'WIB' },
  { id: 'kepulauan-riau', name: 'Kepulauan Riau', island: 'Sumatra', tz: 'WIB' },
  { id: 'jambi', name: 'Jambi', island: 'Sumatra', tz: 'WIB' },
  { id: 'bengkulu', name: 'Bengkulu', island: 'Sumatra', tz: 'WIB' },
  { id: 'sumatera-selatan', name: 'Sumatera Selatan', island: 'Sumatra', tz: 'WIB' },
  { id: 'bangka-belitung', name: 'Kepulauan Bangka Belitung', island: 'Sumatra', tz: 'WIB' },
  { id: 'lampung', name: 'Lampung', island: 'Sumatra', tz: 'WIB' },
  { id: 'banten', name: 'Banten', island: 'Java', tz: 'WIB' },
  { id: 'dki-jakarta', name: 'DKI Jakarta', island: 'Java', tz: 'WIB' },
  { id: 'jawa-barat', name: 'Jawa Barat', island: 'Java', tz: 'WIB' },
  { id: 'jawa-tengah', name: 'Jawa Tengah', island: 'Java', tz: 'WIB' },
  { id: 'di-yogyakarta', name: 'DI Yogyakarta', island: 'Java', tz: 'WIB' },
  { id: 'jawa-timur', name: 'Jawa Timur', island: 'Java', tz: 'WIB' },
  { id: 'bali', name: 'Bali', island: 'Bali & Nusa Tenggara', tz: 'WITA' },
  { id: 'nusa-tenggara-barat', name: 'Nusa Tenggara Barat', island: 'Bali & Nusa Tenggara', tz: 'WITA' },
  { id: 'nusa-tenggara-timur', name: 'Nusa Tenggara Timur', island: 'Bali & Nusa Tenggara', tz: 'WITA' },
  { id: 'kalimantan-barat', name: 'Kalimantan Barat', island: 'Kalimantan', tz: 'WIB' },
  { id: 'kalimantan-tengah', name: 'Kalimantan Tengah', island: 'Kalimantan', tz: 'WIB' },
  { id: 'kalimantan-selatan', name: 'Kalimantan Selatan', island: 'Kalimantan', tz: 'WITA' },
  { id: 'kalimantan-timur', name: 'Kalimantan Timur', island: 'Kalimantan', tz: 'WITA' },
  { id: 'kalimantan-utara', name: 'Kalimantan Utara', island: 'Kalimantan', tz: 'WITA' },
  { id: 'sulawesi-utara', name: 'Sulawesi Utara', island: 'Sulawesi', tz: 'WITA' },
  { id: 'gorontalo', name: 'Gorontalo', island: 'Sulawesi', tz: 'WITA' },
  { id: 'sulawesi-tengah', name: 'Sulawesi Tengah', island: 'Sulawesi', tz: 'WITA' },
  { id: 'sulawesi-barat', name: 'Sulawesi Barat', island: 'Sulawesi', tz: 'WITA' },
  { id: 'sulawesi-selatan', name: 'Sulawesi Selatan', island: 'Sulawesi', tz: 'WITA' },
  { id: 'sulawesi-tenggara', name: 'Sulawesi Tenggara', island: 'Sulawesi', tz: 'WITA' },
  { id: 'maluku', name: 'Maluku', island: 'Maluku', tz: 'WIT' },
  { id: 'maluku-utara', name: 'Maluku Utara', island: 'Maluku', tz: 'WIT' },
  { id: 'papua', name: 'Papua', island: 'Papua', tz: 'WIT' },
  { id: 'papua-barat', name: 'Papua Barat', island: 'Papua', tz: 'WIT' },
  { id: 'papua-barat-daya', name: 'Papua Barat Daya', island: 'Papua', tz: 'WIT' },
  { id: 'papua-selatan', name: 'Papua Selatan', island: 'Papua', tz: 'WIT' },
  { id: 'papua-tengah', name: 'Papua Tengah', island: 'Papua', tz: 'WIT' },
  { id: 'papua-pegunungan', name: 'Papua Pegunungan', island: 'Papua', tz: 'WIT' }
] as const satisfies readonly Province[]

export type ProvinceId = (typeof PROVINCES)[number]['id']

export const PROVINCE_IDS = PROVINCES.map((p) => p.id) as [ProvinceId, ...ProvinceId[]]

const byId = new Map<string, Province>(PROVINCES.map((p) => [p.id, p]))

export function getProvince(id: string): Province {
  const province = byId.get(id)
  if (!province) throw new Error(`Unknown province: ${id}`)
  return province
}

export function provinceTimeZone(id: string): TimeZoneCode {
  return getProvince(id).tz
}

/** True when the route leaves one island group for another (needs a sea/air leg or a RoRo ferry). */
export function isInterIsland(originProvinceId: string, destinationProvinceId: string): boolean {
  return getProvince(originProvinceId).island !== getProvince(destinationProvinceId).island
}
