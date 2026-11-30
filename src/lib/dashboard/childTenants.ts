import type { Payload, Where } from 'payload'

import { isSuperAdmin } from '@/access/legal/roles'
import type { DashboardTenantContext } from '@/lib/dashboardCrud'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import {
  getRootPlatformTenantID,
  getTenantDescendantIDs,
  userOwnsTenant,
} from '@/lib/platform/tenantHierarchy'

/**
 * Ringkasan child tenant untuk owner tenant induk. Hanya metadata dan jumlah
 * dokumen yang dikembalikan; isi dokumen layanan tetap memakai access control.
 */

export type ChildTenantSummary = {
  id: string
  name: string
  slug: string
  status: string
  workspaceCategory: string
  activeMatters: number
  products: number
  pages: number
}

export type ChildTenantOverview = {
  available: boolean
  total: number
  items: ChildTenantSummary[]
}

type AccessUserLike = {
  id?: string | number
  role?: string | null
  tenants?: unknown
}

type CountCollection = 'matters' | 'products' | 'pages'
type CountKey = 'activeMatters' | 'products' | 'pages'

const COUNT_COLLECTIONS: Array<{ collection: CountCollection; key: CountKey }> = [
  { collection: 'matters', key: 'activeMatters' },
  { collection: 'products', key: 'products' },
  { collection: 'pages', key: 'pages' },
]

export async function getChildTenantOverview({
  payload,
  user,
  context,
  limit = 8,
}: {
  payload: Payload
  user: AccessUserLike | null
  context: DashboardTenantContext
  limit?: number
}): Promise<ChildTenantOverview> {
  const empty: ChildTenantOverview = { available: false, total: 0, items: [] }
  if (!user) return empty

  // Sesi impersonasi dengan scope terbatas tidak boleh melihat ringkasan child
  // walaupun helper impersonasi menyuntik peran owner ke `req.user`.
  if (!impersonationAllowsControlPlane(user)) return empty

  const canControlPlane = isSuperAdmin(user as never)
  const rootID =
    context.tenantID && userOwnsTenant(user as never, context.tenantID)
      ? context.tenantID
      : canControlPlane
        ? await getRootPlatformTenantID({ payload })
        : null

  if (!rootID) return empty
  if (!canControlPlane && !userOwnsTenant(user as never, rootID)) return empty

  const childIDs = await getTenantDescendantIDs({ payload, rootIDs: [rootID] })
  if (childIDs.length === 0) return { available: true, total: 0, items: [] }

  const tenants = await payload.find({
    collection: 'tenants',
    where: { id: { in: childIDs } },
    limit: Math.min(Math.max(limit, 1), 50),
    depth: 0,
    pagination: false,
    sort: '-updatedAt',
    overrideAccess: true,
  })

  const items: ChildTenantSummary[] = []
  for (const tenant of tenants.docs as unknown as Array<Record<string, unknown>>) {
    const id = tenant?.id ? String(tenant.id) : null
    if (!id) continue

    const summary: ChildTenantSummary = {
      id,
      name: String(tenant.name ?? id),
      slug: String(tenant.slug ?? ''),
      status: String(tenant.status ?? 'active'),
      workspaceCategory: String(tenant.workspaceCategory ?? ''),
      activeMatters: 0,
      products: 0,
      pages: 0,
    }

    for (const { collection, key } of COUNT_COLLECTIONS) {
      try {
        const where: Where = { tenant: { equals: id } }
        if (collection === 'matters') {
          where.status = { not_equals: 'archived' }
        }
        const result = await payload.count({
          collection,
          where,
          overrideAccess: true,
        })
        summary[key] = Number(result?.totalDocs ?? 0)
      } catch {
        summary[key] = 0
      }
    }

    items.push(summary)
  }

  return { available: true, total: childIDs.length, items }
}
