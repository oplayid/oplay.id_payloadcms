import { cache, type CSSProperties } from 'react'
import { headers } from 'next/headers'
import type { Metadata } from 'next'
import type { Tenant } from '@/payload-types'

import { mediaUrl, type MediaLike } from './mediaUrl'
import { getPlatformTenant } from './platformTenant'
import { resolveTenantByHost } from './resolveTenantByHost'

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
    primaryColor?: string | null
    accentColor?: string | null
    hidePlatformCredit?: boolean | null
  } | null
}

const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX_COLOR.test(value.trim()) ? value.trim() : fallback
}

function firstURL(...values: unknown[]): string {
  for (const value of values) {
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
    favicon: firstURL(own?.favicon, fallback?.favicon, tenant?.favicon, platform?.favicon),
    primaryColor: color(own?.primaryColor, color(fallback?.primaryColor, '#2563eb')),
    accentColor: color(own?.accentColor, color(fallback?.accentColor, '#f59e0b')),
    hidePlatformCredit: Boolean(own?.hidePlatformCredit ?? fallback?.hidePlatformCredit ?? false),
  }
}

/** CSS variable untuk login, dashboard, dan situs publik. */
export function brandingStyle(branding: TenantBranding): CSSProperties {
  return {
    '--brand-primary': branding.primaryColor,
    '--brand-accent': branding.accentColor,
    '--brand-primary-contrast': '#ffffff',
    '--theme-primary': branding.primaryColor,
    '--theme-primary-hover': darken(branding.primaryColor),
    '--theme-primary-text': '#ffffff',
    '--theme-accent': branding.accentColor,
    '--theme-accent-hover': darken(branding.accentColor),
    '--theme-ring': branding.primaryColor,
  } as CSSProperties
}

/** Metadata favicons yang dipakai lintas layout. */
export function brandingIcons(branding: TenantBranding) {
  return branding.favicon ? { icon: branding.favicon, shortcut: branding.favicon } : undefined
}

function darken(hex: string, amount = 0.14): string {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex)
  if (!match) return hex
  const value = match[1]
  const expanded =
    value.length === 3
      ? value
          .split('')
          .map((char) => char + char)
          .join('')
      : value
  const channels = [0, 2, 4].map((offset) =>
    Math.max(0, Math.round(parseInt(expanded.slice(offset, offset + 2), 16) * (1 - amount))),
  )
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`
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
