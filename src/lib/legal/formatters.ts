import { normalizeAppLocale } from '@/i18n/locales'
import { getMessages } from '@/i18n/messages'

import { fieldLabel } from './dashboard'

type DateInput = string | number | Date | null | undefined
type LocaleLike = string | null | undefined

function empty(locale?: LocaleLike): string {
  return getMessages(locale).common.empty
}

function intlLocale(locale?: LocaleLike): string {
  return normalizeAppLocale(locale) === 'en' ? 'en-US' : 'id-ID'
}

function toDate(value: DateInput): Date | null {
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

  // Tanggal tanpa waktu (YYYY-MM-DD) sebaiknya tidak bergeser karena timezone.
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text)
  const date = new Date(isDateOnly ? `${text}T00:00:00` : text)

  return Number.isNaN(date.getTime()) ? null : date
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

export function formatDateID(value?: DateInput, locale?: LocaleLike): string {
  const date = toDate(value)
  if (!date) return empty(locale)

  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function formatDateTimeID(value?: DateInput, locale?: LocaleLike): string {
  const date = toDate(value)
  if (!date) return empty(locale)

  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: 'long',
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
