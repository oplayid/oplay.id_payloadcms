import 'server-only'

import { headers } from 'next/headers'

import type { Tenant } from '@/payload-types'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'

/**
 * Resolver tenant untuk permukaan publik. Host adalah satu-satunya sumber
 * kebenaran; cookie/header `payload-tenant` sengaja tidak dipakai.
 */
export async function resolvePublicTenant(): Promise<Tenant | null> {
  const headersList = await headers()
  const resolved = await resolveTenantByHost(headersList.get('host'))
  return resolved?.tenant ?? null
}

export function tenantHasModule(
  tenant: Tenant | null,
  module: 'web-builder' | 'legal-cases' | 'ecommerce-catalog',
): boolean {
  if (!tenant || tenant.status === 'suspended') return false
  if (tenant.isRootPlatform === true || tenant.type === 'platform') return true
  return Boolean(tenant.enabledModules?.includes(module))
}
