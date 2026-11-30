'use client'

import { useSyncExternalStore } from 'react'

import { DASHBOARD_LOCALE_COOKIE } from '@/lib/dashboardLocale'

import { normalizeAppLocale, type AppLocale } from './locales'

const noopSubscribe = () => () => {}

function readLocaleCookie(): AppLocale {
  const entry = document.cookie
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${DASHBOARD_LOCALE_COOKIE}=`))
  return normalizeAppLocale(entry?.split('=')[1])
}

/** Locale aktif untuk komponen klien; server selalu merender fallback `id`. */
export function useAppLocale(): AppLocale {
  return useSyncExternalStore(noopSubscribe, readLocaleCookie, () => 'id' as AppLocale)
}
