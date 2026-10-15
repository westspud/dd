/** Rupiah has no circulating sub-unit, so amounts are whole numbers: "Rp 1.250.000". */
export function formatIdr(amount: number): string {
  const sign = amount < 0 ? '-' : ''
  const digits = Math.round(Math.abs(amount)).toString()
  return `${sign}Rp ${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`
}

/** "1,234.5 kg" — at most one decimal place. */
export function formatKg(kg: number): string {
  const rounded = Math.round(kg * 10) / 10
  const [int, frac] = rounded.toString().split('.')
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${grouped}${frac ? `.${frac}` : ''} kg`
}

/**
 * Normalises Indonesian phone numbers to E.164 ("+6281234567890"). Accepts the local trunk
 * prefix (0812…), the bare country code (62812…) and the "+62" form, with spaces, dots,
 * dashes or brackets. Returns null if the result is not a plausible Indonesian number.
 */
export function normalizeIndonesianPhone(input: string): string | null {
  const compact = input.replace(/[\s.\-()]/g, '')
  let national: string
  if (compact.startsWith('+62')) national = compact.slice(3)
  else if (compact.startsWith('62')) national = compact.slice(2)
  else if (compact.startsWith('0')) national = compact.slice(1)
  else return null
  // Mobile numbers are 8xx with 9–12 national digits; landlines are an area code (2–4 digits) plus 5–8.
  if (!/^[1-9]\d{6,11}$/.test(national)) return null
  return `+62${national}`
}

/** "+6281234567890" → "+62 812-3456-7890" for display. */
export function formatPhone(e164: string): string {
  const national = e164.replace(/^\+62/, '')
  if (national.startsWith('8')) {
    return `+62 ${national.slice(0, 3)}-${national.slice(3, 7)}-${national.slice(7)}`
  }
  return `+62 ${national}`
}
