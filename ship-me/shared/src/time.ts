import { TIME_ZONES, type TimeZoneCode } from './indonesia'

const HOUR_MS = 3_600_000
const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const pad = (n: number): string => String(n).padStart(2, '0')

/**
 * Converts a wall-clock value from an `<input type="datetime-local">` ("2026-10-20T14:00"),
 * read in the given Indonesian zone, to a UTC ISO string.
 */
export function wallTimeToUtcIso(wall: string, tz: TimeZoneCode): string {
  const m = WALL_TIME.exec(wall)
  if (!m) throw new Error(`Expected YYYY-MM-DDTHH:mm, got "${wall}"`)
  const [, y, mo, d, h, mi] = m.map(Number)
  const utcMs = Date.UTC(y, mo - 1, d, h, mi) - TIME_ZONES[tz].utcOffsetHours * HOUR_MS
  return new Date(utcMs).toISOString()
}

/** Inverse of {@link wallTimeToUtcIso}: the wall-clock value to prefill a datetime-local input. */
export function utcIsoToWallTime(iso: string, tz: TimeZoneCode): string {
  const shifted = new Date(new Date(iso).getTime() + TIME_ZONES[tz].utcOffsetHours * HOUR_MS)
  return (
    `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}` +
    `T${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
  )
}

/** "Tue 20 Oct 2026, 14:00 WITA" — always in the zone of the place the time refers to. */
export function formatInZone(iso: string, tz: TimeZoneCode, opts: { weekday?: boolean } = {}): string {
  const s = new Date(new Date(iso).getTime() + TIME_ZONES[tz].utcOffsetHours * HOUR_MS)
  const day = `${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]} ${s.getUTCFullYear()}`
  const prefix = opts.weekday === false ? '' : `${WEEKDAYS[s.getUTCDay()]} `
  return `${prefix}${day}, ${pad(s.getUTCHours())}:${pad(s.getUTCMinutes())} ${tz}`
}

/** Compact duration such as "2d 4h", "3h 05m" or "42s". Negative input is treated as zero. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const d = Math.floor(total / 86_400)
  const h = Math.floor((total % 86_400) / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${pad(m)}m`
  if (m > 0) return `${m}m ${pad(s)}s`
  return `${s}s`
}
