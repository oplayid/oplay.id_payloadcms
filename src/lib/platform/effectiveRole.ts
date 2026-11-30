import type { Payload } from 'payload'

import {
  GRANTABLE_SERVICE_MODULES,
  isSuperAdmin,
  serviceRoleLevel,
  type ServiceModule,
} from '@/access/legal/roles'
import { roleLabel } from '@/lib/legal/dashboard'
import { relationID } from '@/lib/platform/ids'

/**
 * Label peran "final" yang ditampilkan di dashboard.
 *
 * Berbeda dengan `users.role`, label ini dihitung dari sumber kebenaran
 * (`tenant-memberships` + `service-grants`) pada tenant/cabang yang sedang
 * dibuka. Ini hanya untuk tampilan; tidak mengubah wewenang.
 */
type RoleUser = {
  id?: string | number | null
  role?: string | null
}

type EffectiveRoleArgs = {
  payload: Payload
  user: RoleUser | null | undefined
  tenantID?: string | null
  branchID?: string | null
  enabledModules?: readonly string[] | null
  locale?: string | null
}

type EffectiveTenantRole = 'owner' | 'branch_manager' | 'member'

const MODULE_FALLBACK: readonly ServiceModule[] = [
  'web-builder',
  'legal-cases',
  'ecommerce-catalog',
]

function normalizeTenantRole(value: unknown): EffectiveTenantRole | null {
  if (value === 'owner') return 'owner'
  if (value === 'branch_manager' || value === 'manager') return 'branch_manager'
  if (value === 'member') return 'member'
  return null
}

function moduleRank(service: unknown, enabledModules: readonly string[]): number {
  const activeIndex = enabledModules.findIndex((entry) => entry === service)
  if (activeIndex >= 0) return activeIndex

  const fallbackIndex = MODULE_FALLBACK.findIndex((entry) => entry === service)
  return enabledModules.length + (fallbackIndex >= 0 ? fallbackIndex : MODULE_FALLBACK.length)
}

export async function effectiveRoleLabel({
  payload,
  user,
  tenantID: rawTenantID,
  branchID: rawBranchID,
  enabledModules,
  locale,
}: EffectiveRoleArgs): Promise<string> {
  if (!user) return roleLabel('staff', locale)

  const tenantID = relationID(rawTenantID)
  const branchID = relationID(rawBranchID)
  const userID = relationID(user.id)
  const modules = enabledModules ?? []

  if (!tenantID || !userID) {
    return roleLabel(isSuperAdmin(user) ? 'superadmin' : 'member', locale)
  }

  const where = {
    and: [
      { user: { equals: userID } },
      { tenant: { equals: tenantID } },
      { status: { equals: 'active' } },
    ],
  }

  const [tenant, memberships, grants] = await Promise.all([
    payload
      .findByID({
        collection: 'tenants' as never,
        id: tenantID,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null),
    payload
      .find({
        collection: 'tenant-memberships' as never,
        where: where as never,
        depth: 0,
        limit: 50,
        overrideAccess: true,
      })
      .then((result) => result.docs)
      .catch(() => []),
    payload
      .find({
        collection: 'service-grants' as never,
        where: where as never,
        depth: 0,
        limit: 100,
        overrideAccess: true,
      })
      .then((result) => result.docs)
      .catch(() => []),
  ])

  const membershipRows = (memberships as Array<Record<string, unknown>>).filter(
    (row) => String(row.status ?? 'active') === 'active',
  )
  const owner = membershipRows.find(
    (row) => normalizeTenantRole(row.tenantRole) === 'owner',
  )
  const branchManager = branchID
    ? membershipRows.find(
        (row) =>
          normalizeTenantRole(row.tenantRole) === 'branch_manager' &&
          relationID(row.branch) === branchID,
      )
    : undefined
  const plainMember = membershipRows.find((row) => {
    if (normalizeTenantRole(row.tenantRole) !== 'member') return false
    const rowBranch = relationID(row.branch)
    return !rowBranch || rowBranch === branchID
  })

  const membership = owner ?? branchManager ?? plainMember
  const tenantRole = normalizeTenantRole(membership?.tenantRole)

  if (tenantRole === 'owner') {
    const tenantRow = tenant as { isRootPlatform?: unknown; workspaceCategory?: unknown } | null
    const isRoot =
      tenantRow?.isRootPlatform === true || tenantRow?.workspaceCategory === 'platform'
    if (isRoot && isSuperAdmin(user)) return roleLabel('platform_owner', locale)
    return roleLabel('owner', locale)
  }

  if (tenantRole === 'branch_manager') return roleLabel('branch_manager', locale)

  const grantRows = (grants as Array<Record<string, unknown>>).filter((row) => {
    if (String(row.status ?? 'active') !== 'active') return false
    // Web Builder/E-Commerce tidak punya grant staf. Baris lama untuk keduanya
    // tidak boleh mengubah label peran pengguna.
    if (!(GRANTABLE_SERVICE_MODULES as readonly string[]).includes(String(row.module ?? ''))) {
      return false
    }
    if (row.scope === 'tenant') return true
    if (!branchID) return false
    return relationID(row.branch) === branchID
  })

  const ranked = grantRows
    .map((row) => {
      const role = String(row.role ?? 'none')
      const service = String(row.module ?? '') as ServiceModule
      return {
        label: roleLabel(role, locale),
        level: role === 'none' ? -1 : (serviceRoleLevel(service, role) ?? -1),
        moduleRank: moduleRank(service, modules),
      }
    })
    .filter((entry) => entry.level >= 0 && Boolean(entry.label))
    .sort((a, b) => b.level - a.level || a.moduleRank - b.moduleRank)

  if (ranked.length > 0) return ranked[0].label

  if (isSuperAdmin(user)) return roleLabel('superadmin', locale)
  return roleLabel('member', locale)
}
