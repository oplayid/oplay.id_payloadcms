import { cache } from 'react'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import type { Tenant } from '@/payload-types'

import { getThemeData } from './getTheme'
import { mediaUrl, type MediaLike } from './mediaUrl'
import { getPlatformTenant } from './platformTenant'
import { resolveTenantByHost } from './resolveTenantByHost'
import { themeRefValue } from './themeRef'
import { themeBrandColors } from './themeBranding'

export { brandingStyle, themeBrandColors } from './themeBranding'

/** Bentuk branding yang aman dikirim ke Server/Client Component. */
export type TenantBranding = {
  brandName: string
  /** Nama platform induk, dipakai kredit opsional saat white-label. */
  platformName: string
  logoLight: string
  logoDark: string
  favicon: string
  primaryColor: string
  accentColor: string
  hidePlatformCredit: boolean
}

type BrandingTenant = Tenant & {
  name?: string | null
  favicon?: unknown
  branding?: {
    brandName?: string | null
    logoLight?: MediaLike | null
    logoDark?: MediaLike | null
    favicon?: MediaLike | null
    hidePlatformCredit?: boolean | null
  } | null
}

function firstURL(...values: unknown[]): string {
  for (const value of values) {
    // ID media (query depth 0) bukan URL; lewati agar fallback berikutnya dipakai.
    if (typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value.trim())) continue
    const url = mediaUrl(value as MediaLike)
    if (url) return url
  }
  return ''
}

/**
 * Branding tenant dengan fallback ke tenant platform/root. Logo dan favicon
 * sudah di-resolve ke URL sehingga bisa dipakai langsung oleh komponen.
 */
export async function getTenantBranding(tenant?: BrandingTenant | null): Promise<TenantBranding> {
  const platform = (await getPlatformTenant()) as BrandingTenant | null
  const own = tenant?.branding || null
  const fallback = platform?.branding || null
  const theme = await getThemeData(themeRefValue(tenant?.themePreset))

  return {
    brandName:
      own?.brandName?.trim() ||
      fallback?.brandName?.trim() ||
      tenant?.name?.trim() ||
      platform?.name?.trim() ||
      'Platform',
    platformName:
      fallback?.brandName?.trim() || platform?.name?.trim() || 'Autonomous Engine',
    logoLight: firstURL(own?.logoLight, fallback?.logoLight),
    logoDark: firstURL(own?.logoDark, fallback?.logoDark, own?.logoLight, fallback?.logoLight),
    favicon: firstURL(own?.favicon, fallback?.favicon),
    // Warna merek mengikuti tema yang dipilih tenant; tenant tidak menginput HEX.
    ...themeBrandColors(theme),
    hidePlatformCredit: Boolean(own?.hidePlatformCredit ?? fallback?.hidePlatformCredit ?? false),
  }
}

/** Metadata favicons yang dipakai lintas layout. */
export function brandingIcons(branding: TenantBranding) {
  return branding.favicon ? { icon: branding.favicon, shortcut: branding.favicon } : undefined
}

/**
 * Branding tenant sesuai host request. `cache()` memastikan layout dan
 * `generateMetadata` dalam satu request tidak mengulang query yang sama.
 */
export const getRequestBranding = cache(async () => {
  const headersList = await headers()
  const resolved = await resolveTenantByHost(headersList.get('host'))
  const branding = await getTenantBranding(resolved?.tenant)
  return { branding, resolved }
})

/** Metadata dasar untuk /login dan dashboard white-label. */
export function brandingMetadata({
  branding,
  title,
  description,
}: {
  branding: TenantBranding
  title: string
  description: string
}): Metadata {
  return {
    title: { default: title, template: `%s | ${branding.brandName}` },
    description,
    applicationName: branding.brandName,
    icons: brandingIcons(branding),
  }
}
