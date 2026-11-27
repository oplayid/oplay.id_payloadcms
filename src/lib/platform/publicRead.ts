import type { PayloadRequest, Where } from 'payload'

import { getRequestTenantID } from '@/access/legal/roles'
import {
  isValidTenantSlug,
  normalizeCustomDomain,
} from '@/lib/webbuilder/tenantIdentity'
import { getPlatformHosts, isPlatformHost, normalizeHost } from '@/lib/webbuilder/urls'

/**
 * Koleksi Web Builder yang memang konten publik. `guests` sengaja tidak
 * dimasukkan: data undangan dibuka lewat endpoint dengan kunci tamu, bukan
 * lewat REST/GraphQL anonim.
 */
const PUBLIC_WEB_COLLECTIONS = new Set(['pages', 'posts', 'events', 'members'])

type HostTenant = {
  id?: string | number
  isRootPlatform?: boolean | null
  status?: string | null
  slug?: string | null
  type?: string | null
  customDomains?: Array<{ domain?: string | null; verified?: boolean | null }> | null
  enabledModules?: unknown
}

function subdomainLabel(host: string): string | null {
  if (!host || isPlatformHost(host)) return null
  for (const platformHost of getPlatformHosts()) {
    if (!host.endsWith(`.${platformHost}`)) continue
    const label = host.slice(0, -(platformHost.length + 1)).split('.')[0]
    return isValidTenantSlug(label) ? label : null
  }
  return null
}

async function resolvePublicTenant(req: PayloadRequest): Promise<HostTenant | null> {
  const rawHost = req.headers?.get?.('host') ?? null
  const customHost = normalizeCustomDomain(rawHost)
  const host = normalizeHost(rawHost)
  const label = subdomainLabel(host)

  req.context ??= {}
  const cacheKey = `__oplayPublicTenant:${customHost || host || ''}`
  if (Object.prototype.hasOwnProperty.call(req.context, cacheKey)) {
    return (req.context[cacheKey] as HostTenant | null) ?? null
  }

  if (!customHost && !host) {
    req.context[cacheKey] = null
    return null
  }

  try {
    const clauses: Where[] = []
    if (customHost) clauses.push({ 'customDomains.domain': { equals: customHost } })
    if (label) clauses.push({ slug: { equals: label } })
    if (!customHost && !label && isPlatformHost(host)) {
      clauses.push({ isRootPlatform: { equals: true } })
      clauses.push({ type: { equals: 'platform' } })
    }
    if (clauses.length === 0) {
      req.context[cacheKey] = null
      return null
    }

    const result = await req.payload.find({
      collection: 'tenants' as never,
      where: { or: clauses } as never,
      limit: 20,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const docs = result.docs as unknown as HostTenant[]
    const active = docs.filter((doc) => doc.status !== 'suspended')

    const byDomain = customHost
      ? active.find((doc) =>
          doc.customDomains?.some(
            (entry) =>
              entry?.verified === true && normalizeCustomDomain(entry.domain) === customHost,
          ),
        )
      : null
    const bySlug = label ? active.find((doc) => doc.slug === label) : null
    const root = isPlatformHost(host)
      ? active.find((doc) => doc.isRootPlatform === true || doc.type === 'platform')
      : null

    const tenant = byDomain ?? bySlug ?? root ?? null
    req.context[cacheKey] = tenant
    return tenant
  } catch {
    req.context[cacheKey] = null
    return null
  }
}

const PUBLIC_CATALOG_COLLECTIONS = new Set(['products'])

async function resolvePublicTenantForRead(req: PayloadRequest): Promise<HostTenant | null> {
  const headerTenantID = getRequestTenantID(req)
  if (!headerTenantID) return resolvePublicTenant(req)

  req.context ??= {}
  const cacheKey = `__oplayPublicTenantByID:${headerTenantID}`
  if (Object.prototype.hasOwnProperty.call(req.context, cacheKey)) {
    return (req.context[cacheKey] as HostTenant | null) ?? null
  }
  try {
    const found = (await req.payload.findByID({
      collection: 'tenants' as never,
      id: headerTenantID,
      depth: 0,
      overrideAccess: true,
      req,
    })) as unknown as HostTenant
    req.context[cacheKey] = found ?? null
    return found ?? null
  } catch {
    req.context[cacheKey] = null
    return null
  }
}

function publicTenantModules(tenant: HostTenant): {
  tenantID: string
  modules: string[]
  isPlatformTenant: boolean
} | null {
  if (tenant.status === 'suspended') return null
  const tenantID = tenant.id ? String(tenant.id) : null
  if (!tenantID) return null

  const rawModules = tenant.enabledModules
  const modules = Array.isArray(rawModules)
    ? rawModules.map(String)
    : typeof rawModules === 'string'
      ? [rawModules]
      : []
  const isPlatformTenant = tenant.isRootPlatform === true || tenant.type === 'platform'
  return { tenantID, modules, isPlatformTenant }
}

/**
 * Pembaca anonim REST/GraphQL hanya boleh melihat konten Web Builder yang
 * sudah publish dan berada pada tenant yang modul Web Builder-nya aktif.
 * Local API frontend tetap memakai filter publish sendiri dengan
 * `overrideAccess: true`; helper ini menutup celah akses REST langsung.
 */
export async function publicWebReadWhere(
  req: PayloadRequest,
  collectionSlug: string,
): Promise<Where | false> {
  if (req.user) return false
  if (!PUBLIC_WEB_COLLECTIONS.has(collectionSlug)) return false

  const tenant = await resolvePublicTenantForRead(req)
  if (!tenant) return false
  const resolved = publicTenantModules(tenant)
  if (!resolved) return false
  if (!resolved.isPlatformTenant && !resolved.modules.includes('web-builder')) return false

  return {
    and: [
      { tenant: { equals: resolved.tenantID } },
      { _status: { equals: 'published' } },
      // Profil anggota yang disembunyikan tidak boleh terbaca lewat REST/GraphQL
      // anonim, termasuk endpoint /api/members yang dipakai blok publik.
      ...(collectionSlug === 'members'
        ? [{ showOnWebsite: { equals: true } } as Where]
        : []),
    ],
  }
}

/**
 * Katalog UMKM tidak punya status publish; satu-satunya penanda publik adalah
 * `showOnWebsite`. Tanpa helper ini, anonymous REST ditolak module gate sebelum
 * filter publik collection-level sempat diterapkan.
 */
export async function publicCatalogReadWhere(
  req: PayloadRequest,
  collectionSlug: string,
): Promise<Where | false> {
  if (req.user) return false
  if (!PUBLIC_CATALOG_COLLECTIONS.has(collectionSlug)) return false

  const tenant = await resolvePublicTenantForRead(req)
  if (!tenant) return false
  const resolved = publicTenantModules(tenant)
  if (!resolved) return false
  if (!resolved.isPlatformTenant && !resolved.modules.includes('ecommerce-catalog')) return false

  return {
    and: [
      { tenant: { equals: resolved.tenantID } },
      { showOnWebsite: { equals: true } },
    ],
  }
}
