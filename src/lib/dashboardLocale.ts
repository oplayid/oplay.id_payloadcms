import {
  APP_LOCALES,
  DEFAULT_APP_LOCALE,
  normalizeAppLocale,
  type AppLocale,
} from '@/i18n/locales'

export const DASHBOARD_LOCALE_COOKIE = 'oplay-dashboard-locale'

export type DashboardLocale = AppLocale

export const DASHBOARD_LOCALES: readonly DashboardLocale[] = APP_LOCALES

export { DEFAULT_APP_LOCALE as DEFAULT_DASHBOARD_LOCALE }

export function normalizeDashboardLocale(value: unknown): DashboardLocale {
  return normalizeAppLocale(value)
}
