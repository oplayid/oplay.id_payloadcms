import type { Payload } from 'payload'
import type { Tenant } from '@/payload-types'
import { ROOT_TENANT_WHERE } from './tenantIdentity'

/**
 * Memastikan tenant platform (root) selalu ada. Identitas global (branding, SEO,
 * favicon, default theme) dikelola dari tenant ini di admin, bukan hardcode.
 *
 * Root platform memakai domain utama dari `PLATFORM_DOMAIN` / `SERVER_URL`.
 * Tenant lain otomatis mendapat subdomain `<slug>.<domain platform>` dan juga
 * tetap bisa diakses lewat subpath.
 */
export async function ensurePlatformTenant(payload: Payload): Promise<Tenant | null> {
  if (process.env.PLATFORM_AUTO_SEED === 'false') return null

  const existing = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  if (existing.docs[0]) {
    const root = existing.docs[0] as Tenant & {
      ancestorIDs?: unknown[] | null
      parent?: unknown
    }
    if (root.parent == null && !root.ancestorIDs?.length) return root

    return (await payload.update({
      collection: 'tenants',
      id: root.id,
      data: {
        parent: null,
        ancestorIDs: [],
      } as never,
      depth: 0,
      overrideAccess: true,
      context: { skipTenantValidation: true, skipHierarchySync: true },
    })) as Tenant
  }

  const slug = (process.env.PLATFORM_TENANT_SLUG || 'platform').toLowerCase()

  const bySlug = await payload.find({
    collection: 'tenants',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  if (bySlug.docs[0]) {
    return (await payload.update({
      collection: 'tenants',
      id: bySlug.docs[0].id,
      data: {
        type: 'platform',
        isRootPlatform: true,
        // Perusahaan penyelenggara platform ikut menjadi tenant pertama.
        workspaceCategory: 'platform',
        status: 'active',
        defaultLayoutMode: 'canvas',
        customDomains: [],
        parent: null,
        ancestorIDs: [],
      } as never,
      depth: 0,
      overrideAccess: true,
      context: { skipTenantValidation: true },
    })) as Tenant
  }

  return (await payload.create({
    collection: 'tenants',
    data: {
      name: process.env.PLATFORM_NAME || slug,
      slug,
      type: 'platform',
      isRootPlatform: true,
      // Dogfooding: identitas/branding perusahaan dikelola sebagai tenant pertama.
      workspaceCategory: 'platform',
      status: 'active',
      defaultLayoutMode: 'canvas',
      customDomains: [],
      parent: null,
      ancestorIDs: [],
      branding: {
        brandName: process.env.PLATFORM_NAME || slug,
      },
    },
    depth: 0,
    overrideAccess: true,
  })) as Tenant
}
