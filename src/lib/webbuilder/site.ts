import { getPayload } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'
import { CACHE_TAGS, cacheQuery } from './contentCache'
import {
  DEFAULT_LOCALE,
  LOCALES,
  getPlatformHost,
  getProtocolForHost,
  getServerURL,
  isLocale,
  joinPath,
  localizePath,
  normalizeHost,
  normalizePagePath,
  type Locale,
} from './urls'

import { resolveTenantByHost } from './resolveTenantByHost'
import {
  RESERVED_SLUGS,
  RESERVED_SUBDOMAINS,
  ROOT_TENANT_WHERE,
  TENANT_SLUG_REGEX,
  getTenantSubdomain,
  normalizeCustomDomain,
  isReservedPlatformHost,
  isRootTenant,
  isValidTenantSlug,
  slugifyTenantName,
} from './tenantIdentity'

export {
  RESERVED_SLUGS,
  RESERVED_SUBDOMAINS,
  ROOT_TENANT_WHERE,
  TENANT_SLUG_REGEX,
  getTenantSubdomain,
  normalizeCustomDomain,
  isReservedPlatformHost,
  isRootTenant,
  isValidTenantSlug,
  slugifyTenantName,
}

export type SiteAccessMode = 'platform' | 'subpath' | 'subdomain' | 'custom-domain'

export type SiteContext = {
  tenant: Tenant
  /** platform/custom-domain/subpath/subdomain: cara host+path memetakan tenant. */
  access: SiteAccessMode
  locale: Locale
  /** Segmen path halaman relatif terhadap site (tanpa locale & tanpa handle). */
  pageSegments: string[]
  pagePath: string
  /** Prefix publik site. Hanya dipakai untuk akses subpath. */
  basePath: string
  /** Host yang dipakai request (sudah dinormalisasi). */
  host: string
  /** Semua segmen request setelah locale dilepas. */
  segments: string[]
}

type TenantWithSiteFields = Tenant & {
  slug?: string | null
  type?: 'platform' | 'individual' | 'corporate' | null
  status?: 'active' | 'suspended' | null
  isRootPlatform?: boolean | null
  customDomains?: Array<{
    domain?: string | null
    verified?: boolean | null
    isPrimary?: boolean | null
  }> | null
  defaultLayoutMode?: 'inherit' | 'canvas' | 'bare' | null
  favicon?: string | null
  themePreset?: string | null
}

export function splitLocale(segments: string[]): { locale: Locale; segments: string[] } {
  const first = segments[0]
  if (isLocale(first)) {
    return { locale: first, segments: segments.slice(1) }
  }

  return { locale: DEFAULT_LOCALE, segments }
}

export function getTenantBasePath(tenant: TenantWithSiteFields | null | undefined): string {
  if (!tenant || isRootTenant(tenant) || !tenant.slug) return ''
  return `/${tenant.slug}`
}

/**
 * Host publik utama tenant: custom domain terverifikasi, lalu subdomain default
 * `<slug>.<platformHost>`. Root platform memakai host dari env dan tidak
 * punya host turunan.
 */
export function getTenantPrimaryHost(
  tenant: TenantWithSiteFields | null | undefined,
): string | null {
  if (!tenant || isRootTenant(tenant)) return null

  const domains = (tenant.customDomains || []).filter(
    (entry) => entry.domain && entry.verified === true,
  )
  const primary = domains.find((entry) => entry.isPrimary) || domains[0]
  if (primary?.domain) return normalizeCustomDomain(primary.domain)

  return getTenantSubdomain(tenant.slug) || null
}

/**
 * Base URL publik utama tenant. Custom domain terverifikasi diutamakan, lalu
 * subdomain default `<slug>.<domain platform>`, terakhir subpath.
 */
export function getTenantPublicBaseURL(
  tenant: TenantWithSiteFields | null | undefined,
  locale: Locale = DEFAULT_LOCALE,
): string {
  if (!tenant) return `${getServerURL()}/${locale === DEFAULT_LOCALE ? '' : locale}`.replace(/\/$/, '')

  const host = getTenantPrimaryHost(tenant)
  if (host) {
    return `${getProtocolForHost(host)}://${host}`
  }

  const basePath = getTenantBasePath(tenant)
  const platform = `${getServerURL()}${basePath}`
  if (locale === DEFAULT_LOCALE) return platform.replace(/\/$/, '')
  return `${platform}/${locale}`.replace(/\/$/, '')
}

export function buildPublicPath(
  tenant: TenantWithSiteFields | null | undefined,
  pagePath: string,
  locale: Locale = DEFAULT_LOCALE,
): string {
  return localizePath(pagePath, getTenantBasePath(tenant), locale)
}

async function queryPlatformTenant(): Promise<TenantWithSiteFields | null> {
  const payload = await getPayload({ config })

  const { docs } = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  return (docs[0] as TenantWithSiteFields | undefined) || null
}

async function queryTenantBySlug(slug: string): Promise<TenantWithSiteFields | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'tenants',
    where: {
      and: [
        { slug: { equals: slug } },
        { isRootPlatform: { not_equals: true } },
        { type: { not_equals: 'platform' } },
        { status: { not_equals: 'suspended' } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  return (docs[0] as TenantWithSiteFields | undefined) || null
}

async function queryTenantByHost(host: string): Promise<TenantWithSiteFields | null> {
  const resolved = await resolveTenantByHost(host)
  if (!resolved || resolved.match === 'root-platform') return null
  return resolved.tenant as TenantWithSiteFields
}

async function queryTenantByID(id: string): Promise<TenantWithSiteFields | null> {
  const payload = await getPayload({ config })

  try {
    const doc = (await payload.findByID({
      collection: 'tenants',
      id,
      depth: 0,
      overrideAccess: true,
    })) as TenantWithSiteFields | null

    return doc || null
  } catch {
    return null
  }
}

const cachedPlatformTenant = cacheQuery(
  { key: 'platform-tenant', tags: [CACHE_TAGS.tenants] },
  queryPlatformTenant,
)

const cachedTenantBySlug = cacheQuery(
  { key: 'tenant-by-slug', tags: [CACHE_TAGS.tenants] },
  queryTenantBySlug,
)

const cachedTenantByHost = cacheQuery(
  { key: 'tenant-by-host', tags: [CACHE_TAGS.tenants] },
  queryTenantByHost,
)

const cachedTenantByID = cacheQuery({ key: 'tenant-by-id', tags: [CACHE_TAGS.tenants] }, queryTenantByID)

export async function findPlatformTenant(): Promise<TenantWithSiteFields | null> {
  return cachedPlatformTenant()
}

export async function findTenantBySlug(slug: string): Promise<TenantWithSiteFields | null> {
  if (!slug || RESERVED_SLUGS.has(slug)) return null
  return cachedTenantBySlug(slug)
}

export async function findTenantByHost(host: string): Promise<TenantWithSiteFields | null> {
  // Jangan memakai `normalizeHost` di sini: resolver perlu `www.` untuk custom
  // domain, sementara `normalizeHost` sengaja membuang prefix tersebut.
  if (!String(host || '').trim()) return null
  return cachedTenantByHost(host)
}

export async function findTenantByID(id: string): Promise<TenantWithSiteFields | null> {
  if (!id) return null
  return cachedTenantByID(id)
}

/**
 * Resolusi request -> tenant + path halaman.
 *
 * Aturan:
 * 1. `<domain terverifikasi>/...` -> tenant sesuai `customDomains[].domain`
 * 2. `<slug>.<domain platform>/...` -> tenant (subdomain default dari slug)
 * 3. `<domain platform>/<slug>/...` -> site tenant (subpath, kompatibilitas lama)
 * 4. `<domain platform>/...` -> halaman tenant root/platform
 * 5. host tidak dikenal / domain belum terverifikasi -> null (404)
 *
 * Resolusi host delegrasikan ke `resolveTenantByHost`; semua pemanggil memakai
 * urutan yang sama sehingga canonical, sitemap, dan halaman tidak bisa
 * berbeda pendapat tentang identitas tenant.
 */
export async function resolveSiteContext({
  host,
  segments,
}: {
  host: string | null | undefined
  segments: string[]
}): Promise<SiteContext | null> {
  const resolvedHost = await resolveTenantByHost(host)
  if (!resolvedHost) return null

  const normalizedHost = resolvedHost.host
  const { locale, segments: cleanSegments } = splitLocale(segments.filter(Boolean))

  if (resolvedHost.match === 'root-platform') {
    const platform = resolvedHost.tenant as TenantWithSiteFields
    const first = cleanSegments[0]
    if (first && !RESERVED_SLUGS.has(first)) {
      const tenantBySlug = await findTenantBySlug(first)
      if (tenantBySlug) {
        const pageSegments = cleanSegments.slice(1)
        return {
          tenant: tenantBySlug,
          access: 'subpath',
          locale,
          pageSegments,
          pagePath: joinPath(...pageSegments),
          basePath: getTenantBasePath(tenantBySlug),
          host: normalizedHost,
          segments: cleanSegments,
        }
      }
    }

    return {
      tenant: platform,
      access: 'platform',
      locale,
      pageSegments: cleanSegments,
      pagePath: joinPath(...cleanSegments),
      basePath: '',
      host: normalizedHost,
      segments: cleanSegments,
    }
  }

  const tenant = resolvedHost.tenant as TenantWithSiteFields
  return {
    tenant,
    access: resolvedHost.match === 'custom-domain' ? 'custom-domain' : 'subdomain',
    locale,
    pageSegments: cleanSegments,
    pagePath: joinPath(...cleanSegments),
    basePath: '',
    host: normalizedHost,
    segments: cleanSegments,
  }
}

export function getSiteBasePathFromSegments(segments: string[]): string {
  const first = segments.filter(Boolean)[0]
  if (!first || isLocale(first) || RESERVED_SLUGS.has(first)) return ''
  return `/${first}`
}

export { LOCALES, DEFAULT_LOCALE, getPlatformHost, getServerURL, normalizeHost, normalizePagePath }
