import type { AppLocale } from '../locales'
import { normalizeAppLocale } from '../locales'
import { enMessages } from './en'
import { idMessages } from './id'

/** Struktur katalog Bahasa Indonesia adalah sumber kebenaran tipe. */
export type Messages = typeof idMessages

export const messages: Record<AppLocale, Messages> = {
  id: idMessages,
  en: enMessages,
}

type MessagePath<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string
    ? `${Prefix}${K}`
    : T[K] extends object
      ? MessagePath<T[K], `${Prefix}${K}.`>
      : never
}[keyof T & string]

export type MessageKey = MessagePath<Messages>

type MessageVariables = Record<string, string | number>

function resolve(source: Messages, path: string): unknown {
  return path.split('.').reduce<unknown>((current, segment) => {
    if (!current || typeof current !== 'object') return undefined
    return (current as Record<string, unknown>)[segment]
  }, source)
}

function interpolate(template: string, variables?: MessageVariables): string {
  if (!variables) return template
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = variables[key]
    return value === undefined ? `{${key}}` : String(value)
  })
}

/** Terjemahkan kunci katalog. Locale tidak dikenal selalu jatuh ke `id`. */
export function translate(
  locale: unknown,
  key: MessageKey,
  variables?: MessageVariables,
): string {
  const normalized = normalizeAppLocale(locale)
  const value = resolve(messages[normalized], key)
  const fallback = resolve(idMessages, key)
  const template = typeof value === 'string' ? value : typeof fallback === 'string' ? fallback : key
  return interpolate(template, variables)
}

/** Katalog aktif untuk locale tertentu, berguna untuk pemetaan label statis. */
export function getMessages(locale: unknown): Messages {
  return messages[normalizeAppLocale(locale)]
}
