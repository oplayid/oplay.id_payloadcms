export const DASHBOARD_LOCALE_COOKIE = 'oplay-dashboard-locale'

export type DashboardLocale = 'id' | 'en'

export const DASHBOARD_LOCALES: readonly DashboardLocale[] = ['id', 'en']

export function normalizeDashboardLocale(value: unknown): DashboardLocale {
  return value === 'en' ? 'en' : 'id'
}
