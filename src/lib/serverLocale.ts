import 'server-only'

import { cookies, headers } from 'next/headers'

import { DASHBOARD_LOCALE_COOKIE } from '@/lib/dashboardLocale'
import { normalizeAppLocale, type AppLocale } from '@/i18n/locales'

/** Locale pilihan pengguna, dipakai dashboard, portal, dan metadata root layout. */
export async function getServerAppLocale(): Promise<AppLocale> {
  const cookieStore = await cookies()
  const stored = cookieStore.get(DASHBOARD_LOCALE_COOKIE)?.value
  if (stored !== undefined) return normalizeAppLocale(stored)

  return normalizeAppLocale((await headers()).get('x-locale'))
}
