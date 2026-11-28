/**
 * Migrasi data lama -> model multi-domain / white-label.
 *
 * - `domain` dan `hosts[]` legacy dipindahkan ke `customDomains[]` bila
 *   benar-benar domain kustom klien.
 * - Subdomain platform tidak disimpan lagi; `<slug>.<domain platform>` otomatis
 *   dikenal dari `slug`.
 * - `type: 'platform'` diberi penanda baru `isRootPlatform: true`.
 *
 * Jalankan sekali setelah deploy:
 *   pnpm migrate:site
 *
 * Aman dijalankan berulang (idempotent).
 */
import { getPayload } from 'payload'
import config from '../payload.config'
import { ensurePlatformTenant } from '../lib/webbuilder/ensurePlatformTenant'
import {
  RESERVED_SLUGS,
  TENANT_SLUG_REGEX,
  isReservedPlatformHost,
  slugifyTenantName,
} from '../lib/webbuilder/site'
import {
  getTenantSubdomain,
  isValidCustomDomain,
  normalizeCustomDomain,
} from '../lib/webbuilder/tenantIdentity'
import { getPlatformHost, isPlatformSubdomain } from '../lib/webbuilder/urls'

type LegacyTenant = {
  id: string
  name?: string | null
  slug?: string | null
  type?: string | null
  status?: string | null
  isRootPlatform?: boolean | null
  domain?: string | null
  hosts?: Array<{ host?: string | null }> | null
  customDomains?: Array<{ domain?: string | null; verified?: boolean | null }> | null
  branding?: { brandName?: string | null } | null
}

type LegacyPage = {
  id: string
  slug: string
  tenant?: string | { id: string } | null
  domainType?: 'main' | 'subdomain' | null
  targetDomain?: string | null
}

function tenantIDFrom(page: LegacyPage): string | null {
  if (!page.tenant) return null
  return typeof page.tenant === 'object' ? page.tenant.id : page.tenant
}

function uniqueTenantSlug(
  candidate: string | null | undefined,
  name: string | null | undefined,
  used: Set<string>,
): string {
  const base =
    slugifyTenantName(candidate || name || 'tenant') ||
    `tenant-${Math.random().toString(36).slice(2, 8)}`
  let slug = base

  if (!TENANT_SLUG_REGEX.test(slug) || RESERVED_SLUGS.has(slug)) {
    slug = `${base}-site`.slice(0, 32).replace(/-+$/g, '')
  }

  let counter = 2
  while (used.has(slug) || RESERVED_SLUGS.has(slug)) {
    slug = `${base}-${counter}`.slice(0, 32).replace(/-+$/g, '')
    counter += 1
  }

  used.add(slug)
  return slug
}

async function main() {
  const payload = await getPayload({ config })
  const platform = await ensurePlatformTenant(payload)

  if (!platform) {
    throw new Error('Tenant platform tidak tersedia dan auto-seed dimatikan.')
  }

  const tenants = await payload.find({
    collection: 'tenants',
    limit: 5000,
    depth: 0,
    overrideAccess: true,
    pagination: false,
  })

  const usedSlugs = new Set<string>()
  for (const tenant of tenants.docs as LegacyTenant[]) {
    if (tenant.slug) usedSlugs.add(tenant.slug)
  }
  if (platform.slug) usedSlugs.add(platform.slug)

  const platformHost = getPlatformHost()
  const tenantByLegacyHost = new Map<string, string>()
  const tenantBySlug = new Map<string, string>()

  for (const tenant of tenants.docs as LegacyTenant[]) {
    const patch: Record<string, unknown> = {}
    const isPlatform = tenant.id === platform.id

    if (isPlatform) {
      patch.type = 'platform'
      patch.workspaceCategory = 'platform'
    } else if (!tenant.type || tenant.type === 'platform') {
      // Data lama memakai `type: 'platform'` sebagai penanda root. Karena root
      // sekarang ditentukan oleh tenant yang dipilih `ensurePlatformTenant`,
      // legacy root lain harus diturunkan agar tidak ada dua root aktif.
      patch.type = 'individual'
    }
    if (!tenant.status) patch.status = 'active'
    patch.isRootPlatform = isPlatform

    if (isPlatform) {
      if (!tenant.slug) patch.slug = platform.slug
    } else {
      // Slug milik tenant sendiri tidak boleh dianggap bentrok dengan dirinya.
      const availableSlugs = new Set(usedSlugs)
      if (tenant.slug) availableSlugs.delete(tenant.slug)
      const slug = uniqueTenantSlug(tenant.slug, tenant.name, availableSlugs)
      if (slug !== tenant.slug) patch.slug = slug
      usedSlugs.add(slug)
      tenantBySlug.set(slug, tenant.id)
    }

    if (!tenant.branding?.brandName && tenant.name) {
      patch.branding = { brandName: tenant.name }
    }

    const legacyHosts = [
      ...(tenant.customDomains || []).map((entry) => normalizeCustomDomain(entry.domain)),
      ...(tenant.hosts || []).map((entry) => normalizeCustomDomain(entry.host)),
      normalizeCustomDomain(tenant.domain),
    ]

    const customDomains: Array<{ domain: string; verified: boolean; isPrimary: boolean }> = []
    const seenHosts = new Set<string>()
    for (const host of legacyHosts) {
      if (!host || seenHosts.has(host)) continue
      if (!isValidCustomDomain(host)) continue
      if (isPlatformSubdomain(host) || isReservedPlatformHost(host)) continue
      seenHosts.add(host)
      customDomains.push({ domain: host, verified: true, isPrimary: customDomains.length === 0 })
    }

    // Root memakai domain utama dari env. Subdomain platform untuk tenant lain
    // otomatis berasal dari slug, jadi tidak perlu entri customDomains.
    patch.customDomains = isPlatform ? [] : customDomains

    if (isPlatform) {
      tenantByLegacyHost.set(platformHost, tenant.id)
    } else {
      const slug = String(patch.slug || tenant.slug || '')
      const subdomain = getTenantSubdomain(slug)
      if (subdomain) tenantByLegacyHost.set(subdomain, tenant.id)
    }
    for (const entry of customDomains) {
      tenantByLegacyHost.set(entry.domain, tenant.id)
    }

    if (Object.keys(patch).length > 0) {
      await payload.update({
        collection: 'tenants',
        id: tenant.id,
        data: patch,
        depth: 0,
        overrideAccess: true,
        context: { skipTenantValidation: true },
      })
      payload.logger.info(`Tenant diperbarui: ${tenant.name || tenant.id}`)
    }
  }

  const pages = await payload.find({
    collection: 'pages',
    limit: 10000,
    depth: 0,
    overrideAccess: true,
    pagination: false,
  })

  for (const page of pages.docs as LegacyPage[]) {
    let tenantID = tenantIDFrom(page)

    if (!tenantID) {
      if (page.domainType === 'subdomain' && page.targetDomain) {
        const targeted = page.targetDomain.toLowerCase()
        tenantID =
          tenantBySlug.get(targeted) ||
          [...tenantByLegacyHost.entries()].find(([host]) =>
            host.startsWith(`${targeted}.`),
          )?.[1] ||
          platform.id
      } else {
        tenantID = platform.id
      }
    }

    if (tenantIDFrom(page) === tenantID) {
      payload.logger.info(`Page sudah memiliki tenant: /${page.slug}`)
      continue
    }

    await payload.update({
      collection: 'pages',
      id: page.id,
      data: {
        tenant: tenantID,
        slug: page.slug,
      },
      depth: 0,
      overrideAccess: true,
      context: {
        skipSlugValidation: true,
        skipTenantValidation: true,
      },
    })

    payload.logger.info(`Page dimigrasikan: /${page.slug}`)
  }

  payload.logger.info('Migrasi selesai.')
  process.exit(0)
}

try {
  await main()
  process.exit(0)
} catch (error) {
  console.error(error)
  process.exit(1)
}
