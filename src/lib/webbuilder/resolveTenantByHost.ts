import { getPayload } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'

import { CACHE_TAGS, cacheQuery } from './contentCache'
import { isValidTenantSlug, normalizeCustomDomain, ROOT_TENANT_WHERE } from './tenantIdentity'
import { getPlatformHosts, isPlatformHost, normalizeHost } from './urls'

/**
 * Resolver host -> tenant, satu-satunya source of truth untuk identitas domain.
 *
 * Urutan:
 * 1. `customDomains[].domain` yang terverifikasi.
 * 2. Subdomain platform: `<slug>.<platformHost>` (slug default tenant).
 * 3. Root platform / localhost tanpa subdomain -> `isRootPlatform` (fallback ke
 *    tenant platform lama atau tenant pertama).
 *
 * Host yang tidak cocok mengembalikan null; pemanggil yang membutuhkan halaman
 * publik menerjemahkannya menjadi 404.
 */
export type TenantHostMatch = 'custom-domain' | 'platform-subdomain' | 'root-platform'

export type ResolvedTenantByHost = {
  tenant: Tenant
  /** Host yang sudah dinormalisasi (port dibuang, huruf kecil). */
  host: string
  match: TenantHostMatch
}

type CustomDomainEntry = {
  domain?: string | null
  verified?: boolean | null
  isPrimary?: boolean | null
}

type HostTenant = Tenant & {
  isRootPlatform?: boolean | null
  status?: string | null
  customDomains?: CustomDomainEntry[] | null
}

function isActive(tenant: HostTenant): boolean {
  return tenant.status !== 'suspended'
}

function isCustomDomainMatch(tenant: HostTenant, host: string): boolean {
  return Boolean(
    tenant.customDomains?.some(
      (entry) => entry?.verified === true && normalizeCustomDomain(entry.domain) === host,
    ),
  )
}

/** Ambil label subdomain pertama yang mungkin menjadi slug tenant. */
function subdomainLabel(host: string): string | null {
  if (isPlatformHost(host)) return null

  for (const platformHost of getPlatformHosts()) {
    if (!host.endsWith(`.${platformHost}`)) continue
    const prefix = host.slice(0, -(platformHost.length + 1))
    const label = prefix.split('.')[0]
    return isValidTenantSlug(label) ? label : null
  }

  return null
}

async function queryByCustomDomain(host: string): Promise<HostTenant | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'tenants',
    where: { 'customDomains.domain': { equals: host } },
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })

  const matches = (docs as HostTenant[]).filter(
    (tenant) => isActive(tenant) && isCustomDomainMatch(tenant, host),
  )
  return (
    matches.find((tenant) =>
      tenant.customDomains?.some(
        (entry) => entry?.isPrimary && normalizeCustomDomain(entry.domain) === host,
      ),
    ) ||
    matches[0] ||
    null
  )
}

async function queryBySlug(slug: string): Promise<HostTenant | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'tenants',
    where: {
      and: [
        { slug: { equals: slug } },
        { status: { not_equals: 'suspended' } },
        { isRootPlatform: { not_equals: true } },
        { type: { not_equals: 'platform' } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  return (docs[0] as HostTenant | undefined) || null
}

async function queryRootTenant(): Promise<HostTenant | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })

  const roots = (docs as HostTenant[]).filter(isActive)
  return roots.find((tenant) => tenant.isRootPlatform === true) || roots[0] || null
}

async function queryFirstTenant(): Promise<HostTenant | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'tenants',
    where: { status: { not_equals: 'suspended' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    sort: 'createdAt',
  })

  return (docs[0] as HostTenant | undefined) || null
}

const cachedCustomDomain = cacheQuery(
  { key: 'tenant-by-custom-domain', tags: [CACHE_TAGS.tenants] },
  queryByCustomDomain,
)
const cachedSlug = cacheQuery(
  { key: 'tenant-by-subdomain-slug', tags: [CACHE_TAGS.tenants] },
  queryBySlug,
)
const cachedRoot = cacheQuery(
  { key: 'root-tenant', tags: [CACHE_TAGS.tenants] },
  queryRootTenant,
)
const cachedFirst = cacheQuery(
  { key: 'first-tenant', tags: [CACHE_TAGS.tenants] },
  queryFirstTenant,
)

export async function findPlatformTenantByHost(): Promise<Tenant | null> {
  return (await cachedRoot()) || (await cachedFirst())
}

export async function resolveTenantByHost(
  rawHost?: string | null,
): Promise<ResolvedTenantByHost | null> {
  // Host header dapat membawa port; custom domain mempertahankan `www.` agar
  // entri apex dan www tidak saling menimpa.
  const customHost = normalizeCustomDomain(rawHost)
  if (customHost) {
    const byDomain = await cachedCustomDomain(customHost)
    if (byDomain) return { tenant: byDomain, host: customHost, match: 'custom-domain' }
  }

  const host = normalizeHost(rawHost) || getPlatformHosts()[0] || 'localhost'
  const label = subdomainLabel(host)
  if (label) {
    const bySlug = await cachedSlug(label)
    if (bySlug) return { tenant: bySlug, host, match: 'platform-subdomain' }
  }

  if (isPlatformHost(host)) {
    const root = (await cachedRoot()) || (await cachedFirst())
    if (root) return { tenant: root, host, match: 'root-platform' }
  }

  return null
}
