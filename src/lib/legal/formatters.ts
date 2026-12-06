import { normalizeAppLocale } from '@/i18n/locales'
import { getMessages } from '@/i18n/messages'
import {
  isDateOnlyValue,
  normalizeTimezone,
  parseDateValue,
  type DateInput,
} from '@/lib/datetime'

import { fieldLabel } from './dashboard'

type LocaleLike = string | null | undefined

function empty(locale?: LocaleLike): string {
  return getMessages(locale).common.empty
}

function intlLocale(locale?: LocaleLike): string {
  return normalizeAppLocale(locale) === 'en' ? 'en-US' : 'id-ID'
}

/**
 * Tanggal tanpa jam selalu diformat dalam UTC agar tanggal kalender tidak
 * bergeser; tanggal + jam memakai zona tenant (fallback `Asia/Jakarta`).
 */
function displayTimezone(value: DateInput, timeZone?: string): string {
  return isDateOnlyValue(value) ? 'UTC' : normalizeTimezone(timeZone)
}

export function formatIDR(value?: number | string | null, locale?: LocaleLike): string {
  const numericValue = typeof value === 'number' ? value : Number(value ?? 0)
  const amount = Number.isFinite(numericValue) ? numericValue : 0

  return new Intl.NumberFormat(intlLocale(locale), {
    currency: 'IDR',
    maximumFractionDigits: 0,
    style: 'currency',
  }).format(amount)
}

export function formatDateID(value?: DateInput, locale?: LocaleLike, timeZone?: string): string {
  const date = parseDateValue(value)
  if (!date) return empty(locale)

  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: 'long',
    timeZone: displayTimezone(value, timeZone),
    year: 'numeric',
  }).format(date)
}

export function formatDateTimeID(value?: DateInput, locale?: LocaleLike, timeZone?: string): string {
  const date = parseDateValue(value)
  if (!date) return empty(locale)

  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: 'long',
    timeZone: displayTimezone(value, timeZone),
    year: 'numeric',
  }).format(date)
}

export function statusLabel(value?: string | null, locale?: LocaleLike): string {
  if (value === null || value === undefined || String(value).trim() === '') return empty(locale)
  const key = String(value)
  const labels = getMessages(locale).legal.status as Record<string, string>
  return labels[key] ?? fieldLabel(key, locale)
}

export function matterTypeLabel(value?: string | null, locale?: LocaleLike): string {
  if (value === null || value === undefined || String(value).trim() === '') return empty(locale)
  const key = String(value)
  const labels = getMessages(locale).legal.matterType as Record<string, string>
  return labels[key] ?? fieldLabel(key, locale)
}

export function practiceAreaLabel(value?: string | null, locale?: LocaleLike): string {
  if (value === null || value === undefined || String(value).trim() === '') return empty(locale)
  const key = String(value)
  const labels = getMessages(locale).legal.practiceArea as Record<string, string>
  return labels[key] ?? fieldLabel(key, locale)
}
