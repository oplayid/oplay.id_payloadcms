/**
 * Utilitas tanggal/jam dengan zona waktu eksplisit.
 *
 * Data tetap disimpan sebagai ISO UTC. Semua tampilan dan perhitungan "hari"
 * memakai zona tenant (default `Asia/Jakarta`) agar hasil di server (yang bisa
 * saja UTC di Docker) tetap sama dengan yang dilihat pengguna di Indonesia.
 */

export const DEFAULT_APP_TIMEZONE = 'Asia/Jakarta'

export type DateInput = string | number | Date | null | undefined

type ZonedParts = {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const PLAIN_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
// Payload menyimpan tanggal tanpa jam pada 12:00Z (kanonik) atau 00:00Z (data lama).
const DATE_ONLY_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T(?:00|12):00:00(?:\.\d+)?Z$/

const formatterCache = new Map<string, Intl.DateTimeFormat>()
const offsetFormatterCache = new Map<string, Intl.DateTimeFormat>()

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone)
  if (cached) return cached

  const formatter = new Intl.DateTimeFormat('en-US', {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: '2-digit',
    second: '2-digit',
    timeZone,
    year: 'numeric',
  })
  formatterCache.set(timeZone, formatter)
  return formatter
}

/** Pastikan nilai zona valid; jika tidak, jatuh ke zona aplikasi. */
export function normalizeTimezone(value: unknown): string {
  const candidate = typeof value === 'string' ? value.trim() : ''
  if (!candidate) return DEFAULT_APP_TIMEZONE

  try {
    getFormatter(candidate).format(new Date())
    return candidate
  } catch {
    return DEFAULT_APP_TIMEZONE
  }
}

/** Zona waktu tenant (`whiteLabel.timezone`) dengan fallback `Asia/Jakarta`. */
export function resolveTenantTimezone(tenant: unknown): string {
  const whiteLabel = (tenant as { whiteLabel?: { timezone?: unknown } } | null | undefined)?.whiteLabel
  return normalizeTimezone(whiteLabel?.timezone)
}

/** True untuk nilai yang mewakili tanggal tanpa jam. */
export function isDateOnlyValue(value: unknown): boolean {
  if (typeof value !== 'string') return false
  const text = value.trim()
  return PLAIN_DATE_PATTERN.test(text) || DATE_ONLY_INSTANT_PATTERN.test(text)
}

/**
 * Parse nilai tanggal. Tanggal tanpa jam dibaca sebagai UTC agar tanggal
 * kalender tidak bergeser saat diformat.
 */
export function parseDateValue(value: DateInput): Date | null {
  if (value === null || value === undefined) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  const text = value.trim()
  if (!text) return null

  const date = PLAIN_DATE_PATTERN.test(text) ? new Date(`${text}T00:00:00Z`) : new Date(text)
  return Number.isNaN(date.getTime()) ? null : date
}

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = getFormatter(timeZone).formatToParts(date)
  const values: Record<string, number> = {}

  for (const part of parts) {
    if (part.type === 'literal') continue
    if (part.type === 'year' || part.type === 'month' || part.type === 'day') {
      values[part.type] = Number(part.value)
    } else if (part.type === 'hour' || part.type === 'minute' || part.type === 'second') {
      values[part.type] = Number(part.value)
    }
  }

  return {
    year: values.year ?? 0,
    month: values.month ?? 1,
    day: values.day ?? 1,
    // Sebagian locale menampilkan tengah malam sebagai "24".
    hour: (values.hour ?? 0) % 24,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  }
}

/** Selisih zona terhadap UTC dalam milidetik (positif = di timur UTC). */
function timezoneOffsetMs(date: Date, timeZone: string): number {
  const parts = getZonedParts(date, timeZone)
  const asUTC = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  return asUTC - date.getTime()
}

/** Ubah waktu dinding (wall time) pada zona tertentu menjadi instant UTC. */
export function zonedWallTimeToUtc(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
  second = 0,
): Date {
  const wallAsUtc = Date.UTC(year, monthIndex, day, hour, minute, second, 0)
  let offset = timezoneOffsetMs(new Date(wallAsUtc), timeZone)
  let result = new Date(wallAsUtc - offset)
  // Koreksi sekali lagi untuk kasus batas DST (tidak relevan di Indonesia,
  // tetapi membuat helper aman untuk zona lain).
  offset = timezoneOffsetMs(result, timeZone)
  result = new Date(wallAsUtc - offset)
  return result
}

/** Kunci tanggal `YYYY-MM-DD` pada zona tertentu. */
export function dateKeyInTimezone(value: DateInput, timeZone?: string): string {
  const date = parseDateValue(value)
  if (!date) return ''

  const zone = isDateOnlyValue(value) ? 'UTC' : normalizeTimezone(timeZone)
  const parts = getZonedParts(date, zone)
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`
}

/** Kunci tanggal hari ini pada zona tertentu. */
export function todayKeyInTimezone(timeZone?: string, now: Date = new Date()): string {
  return dateKeyInTimezone(now, timeZone)
}

/** Jam (0–23) pada zona tertentu. */
export function zonedHour(value: DateInput, timeZone?: string): number {
  const date = parseDateValue(value)
  if (!date) return 0
  return getZonedParts(date, normalizeTimezone(timeZone)).hour
}

/** Tahun pada zona tertentu (dipakai penomoran dokumen). */
export function zonedYear(value: DateInput, timeZone?: string): number {
  const date = parseDateValue(value)
  if (!date) return new Date().getFullYear()
  return getZonedParts(date, normalizeTimezone(timeZone)).year
}

/** Awal bulan (tanggal 1, 00:00) pada zona tertentu sebagai instant UTC. */
export function startOfMonthInTimezone(
  year: number,
  monthNumber: number,
  timeZone?: string,
): Date {
  return zonedWallTimeToUtc(year, monthNumber - 1, 1, 0, 0, normalizeTimezone(timeZone))
}

/** Awal bulan berikutnya (batas eksklusif) pada zona tertentu. */
export function startOfNextMonthInTimezone(
  year: number,
  monthNumber: number,
  timeZone?: string,
): Date {
  return zonedWallTimeToUtc(year, monthNumber, 1, 0, 0, normalizeTimezone(timeZone))
}

/** Format `datetime-local` (`YYYY-MM-DDTHH:mm`) pada zona tertentu. */
export function toZonedDateTimeInput(value: DateInput, timeZone?: string): string {
  const date = parseDateValue(value)
  if (!date) return ''

  const parts = getZonedParts(date, normalizeTimezone(timeZone))
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

/** Format `YYYY-MM-DD` untuk input tanggal (tanpa pergeseran hari). */
export function toDateInput(value: DateInput, timeZone?: string): string {
  return dateKeyInTimezone(value, timeZone)
}

/**
 * Ubah nilai `datetime-local` (waktu dinding pada zona tenan) menjadi ISO UTC.
 * Nilai yang sudah membawa offset dibiarkan apa adanya.
 */
export function zonedInputToISOString(value: string, timeZone?: string): string | null {
  const text = value.trim()
  if (!text) return null

  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text)
  if (match) {
    const [, year, month, day, hour, minute, second] = match
    return zonedWallTimeToUtc(
      Number(year),
      Number(month) - 1,
      Number(day),
      Number(hour),
      Number(minute),
      normalizeTimezone(timeZone),
      second ? Number(second) : 0,
    ).toISOString()
  }

  return parseDateValue(text)?.toISOString() ?? null
}

/**
 * Ubah nilai `YYYY-MM-DD` menjadi ISO kanonik Payload (12:00Z) supaya tanggal
 * tampil sama di zona mana pun.
 */
export function dateOnlyToPayloadISOString(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim())
  if (!match) return null
  const [, year, month, day] = match
  return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12, 0, 0)).toISOString()
}

/** Heuristik nama field yang menyimpan tanggal + jam di dashboard. */
export function isDateTimeFieldName(name: string): boolean {
  return String(name).toLowerCase().includes('datetime') || name === 'date'
}
