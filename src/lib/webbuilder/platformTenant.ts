import { cache } from 'react'
import type { Payload } from 'payload'
import type { Tenant } from '@/payload-types'
import { getPayload } from 'payload'
import config from '@payload-config'
import { CACHE_TAGS, cacheQuery } from './contentCache'
import { ROOT_TENANT_WHERE } from './tenantIdentity'

/** Tenant platform (root) sebagai sumber default global favicon/SEO/theme. */
export type PlatformTenant = Tenant

async function queryPlatformTenant(): Promise<Tenant | null> {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 1,
    // depth 1 agar upload branding (logo/favicon) ter-populate menjadi objek media (punya url),
    // bukan hanya ID string.
    depth: 1,
    overrideAccess: true,
  })
  return (result.docs[0] as Tenant | undefined) ?? null
}

const cachedPlatformTenant = cacheQuery(
  {
    key: 'platform-tenant',
    tags: [CACHE_TAGS.tenants],
    revalidate: 300,
  },
  queryPlatformTenant,
)

/**
 * Ambil tenant platform (cached). Gunakan sebagai sumber default global
 * untuk favicon, SEO, dan theme preset default instance.
 */
export const getPlatformTenant = cache(async (): Promise<Tenant | null> => {
  try {
    return await cachedPlatformTenant()
  } catch {
    return null
  }
})

/** Versi untuk script/CLI yang sudah punya instance payload. */
export async function getPlatformTenantFromPayload(payload: Payload): Promise<Tenant | null> {
  const result = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 1,
    // depth 1 agar upload branding (logo/favicon) ter-populate menjadi objek media (punya url).
    depth: 1,
    overrideAccess: true,
  })
  return (result.docs[0] as Tenant | undefined) ?? null
}
