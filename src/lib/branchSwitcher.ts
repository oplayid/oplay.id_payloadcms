import 'server-only'

import config from '@payload-config'
import { getPayload, type Where } from 'payload'

import {
  canSwitchBranch,
  getUserAccessibleBranchIDs,
} from '@/access/legal/roles'

import type { DashboardTenantContext } from './dashboardCrud'

export type BranchOption = {
  id: string
  label: string
  main?: boolean
  current?: boolean
}

/**
 * Opsi switcher cabang. Superadmin/owner melihat semua cabang tenant plus
 * opsi "Semua cabang"; manager cabang hanya melihat cabang yang ditugaskan.
 */
export async function getBranchSwitcherOptions(
  user: unknown,
  context: DashboardTenantContext,
): Promise<BranchOption[]> {
  if (context.blocked || !context.tenantID) return []
  if (!canSwitchBranch(user, context.tenantID)) return []

  const accessible = getUserAccessibleBranchIDs(user, context.tenantID)
  const payload = await getPayload({ config })
  const where: Where = { tenant: { equals: context.tenantID } }

  let docs: any[] = []
  try {
    const result = await payload.find({
      collection: 'branches',
      where,
      limit: 100,
      depth: 0,
      sort: 'name',
      overrideAccess: false,
      user: user as never,
      req: context.req,
    })
    docs = result?.docs ?? []
  } catch {
    return []
  }

  const options: BranchOption[] =
    accessible === null
      ? [{ id: '', label: 'Semua cabang', main: true, current: !context.branchID }]
      : []

  for (const doc of docs) {
    const id = String(doc?.id ?? '')
    if (!id) continue
    if (accessible !== null && !accessible.includes(id)) continue

    const city = typeof doc.city === 'string' && doc.city.trim() ? doc.city.trim() : ''
    options.push({
      id,
      label: city ? `${String(doc.name ?? id)} · ${city}` : String(doc.name ?? id),
      main: Boolean(doc.isMainBranch),
      current: id === context.branchID,
    })
  }

  return options
}
