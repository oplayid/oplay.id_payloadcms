import type { AppLocale } from '../locales'
import { normalizeAppLocale } from '../locales'
import {
  catalog,
  idMessages,
  type Messages,
} from '../catalog'

export {
  catalog,
  catalog as messages,
  enMessages,
  idMessages,
  type Messages,
} from '../catalog'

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
  const value = resolve(catalog[normalized], key)
  const fallback = resolve(idMessages, key)
  const template = typeof value === 'string' ? value : typeof fallback === 'string' ? fallback : key
  return interpolate(template, variables)
}

/** Katalog aktif untuk locale tertentu, berguna untuk pemetaan label statis. */
export function getMessages(locale: unknown): Messages {
  return catalog[normalizeAppLocale(locale)]
}

/** Label Payload `{ id, en }` yang sumbernya tetap satu katalog. */
export function localizedLabel(key: MessageKey): Record<AppLocale, string> {
  return {
    id: translate('id', key),
    en: translate('en', key),
  }
}
