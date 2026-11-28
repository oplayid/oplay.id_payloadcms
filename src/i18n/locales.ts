export const APP_LOCALES = ['id', 'en'] as const

export type AppLocale = (typeof APP_LOCALES)[number]

export const DEFAULT_APP_LOCALE: AppLocale = 'id'

/** Sumber tunggal normalisasi locale untuk frontend, dashboard, dan API. */
export function normalizeAppLocale(value: unknown): AppLocale {
  return value === 'en' ? 'en' : DEFAULT_APP_LOCALE
}
