'use server'

import { cookies } from 'next/headers'

import {
  DASHBOARD_LOCALE_COOKIE,
  normalizeDashboardLocale,
} from '@/lib/dashboardLocale'

/** Pilih locale yang dipakai seluruh query Local API pada dashboard layanan. */
export async function setDashboardLocaleAction(locale: string): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(DASHBOARD_LOCALE_COOKIE, normalizeDashboardLocale(locale), {
    httpOnly: false,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
}
