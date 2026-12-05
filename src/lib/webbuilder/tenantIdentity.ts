import { getPlatformHost, getPlatformHosts, isPlatformHost, normalizeHost } from './urls'

/**
 * Identitas tenant yang dipakai bersama resolver host, skema Tenants, dan
 * migrasi. Modul ini sengaja tidak mengimpor Payload supaya bisa dipakai dari
 * kode server maupun skrip CLI tanpa menciptakan siklus import. Field root
 * menggunakan penanda baru `isRootPlatform` dengan fallback ke `type: 'platform'`.
 */

/** Slug yang tidak boleh dipakai sebagai handle tenant. */
export const RESERVED_SLUGS = new Set([
  '_next',
  'acara',
  'admin',
  'api',
  'app',
  'anggota',
  'articles',
  'artikel',
  'assets',
  'auth',
  'beranda',
  'blog',
  'callback',
  'cdn',
  'company',
  'contact',
  'dashboard',
  'docs',
  'documentation',
  'en',
  'event',
  'favicon.ico',
  'files',
  'ftp',
  'help',
  'home',
  'harga',
  'id',
  'images',
  'karir',
  'legal',
  'llms.txt',
  'login',
  'mail',
  'manifest.webmanifest',
  'media',
  'my-route',
  'news',
  'oauth',
  'oplay',
  'payload',
  'portal',
  'preview',
  'pricing',
  'privacy',
  'profil',
  'profile',
  'register',
  'robots.txt',
  'signup',
  'sitemap.xml',
  'sso',
  'static',
  'status',
  'support',
  'tentang',
  'terms',
  'tim',
  'to',
  'undangan',
  'uploads',
  'www',
])

/**
 * Label subdomain pertama yang tidak boleh dipakai tenant di bawah domain
 * platform (mis. `admin.oplay.id`, `api.oplay.id`).
 */
export const RESERVED_SUBDOMAINS = new Set([
  '_next',
  'admin',
  'api',
  'app',
  'assets',
  'auth',
  'cdn',
  'dashboard',
  'files',
  'ftp',
  'mail',
  'media',
  'oauth',
  'payload',
  'preview',
  'register',
  'signup',
  'sso',
  'static',
  'status',
  'uploads',
  'www',
])

export const TENANT_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])$/

export function isValidTenantSlug(slug: string | undefined | null): slug is string {
  return Boolean(slug && TENANT_SLUG_REGEX.test(slug) && !RESERVED_SLUGS.has(slug))
}

/** Host yang tidak boleh dipakai tenant non-platform. */
export function isReservedPlatformHost(host: string): boolean {
  const normalized = normalizeHost(host)
  if (!normalized) return true
  if (isPlatformHost(normalized)) return true

  for (const platform of getPlatformHosts()) {
    if (!normalized.endsWith(`.${platform}`)) continue
    const prefix = normalized.slice(0, -(platform.length + 1))
    const firstLabel = prefix.split('.')[0]
    if (firstLabel && RESERVED_SUBDOMAINS.has(firstLabel)) return true
  }

  return false
}

export function slugifyTenantName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '')
}

/**
 * Normalisasi custom domain. Berbeda dengan `normalizeHost`, prefix `www.`
 * sengaja dipertahankan karena `domain.com` dan `www.domain.com` adalah dua
 * entri yang berbeda di `customDomains`.
 */
export function normalizeCustomDomain(host: string | undefined | null): string {
  if (!host) return ''

  return host
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(',')[0]
    .replace(/:\d+$/, '')
    .replace(/\.$/, '')
}

const CUSTOM_DOMAIN_REGEX =
  /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/

export function isValidCustomDomain(host: string | undefined | null): host is string {
  const normalized = normalizeCustomDomain(host)
  return Boolean(normalized && CUSTOM_DOMAIN_REGEX.test(normalized))
}

/** Subdomain default tenant: `<slug>.<domain platform>`. */
export function getTenantSubdomain(slug: string | undefined | null): string {
  if (!isValidTenantSlug(slug)) return ''
  return `${slug}.${getPlatformHost()}`
}

export type RootLikeTenant = {
  id?: string | number | null
  type?: string | null
  isRootPlatform?: boolean | null
}

/** Kompatibel dengan tenant lama yang memakai `type: 'platform'`. */
export function isRootTenant(tenant: RootLikeTenant | null | undefined): boolean {
  return Boolean(tenant?.isRootPlatform === true || tenant?.type === 'platform')
}

/** Klausa where untuk tenant root, mencakup data lama dan data baru. */
export const ROOT_TENANT_WHERE = {
  or: [
    { isRootPlatform: { equals: true } },
    { type: { equals: 'platform' } },
  ],
} as const
