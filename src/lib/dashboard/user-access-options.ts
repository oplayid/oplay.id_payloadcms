import {
  SERVICE_MODULES,
  assignableServiceRoles,
  assignableServiceScopes,
  getAssignableTenantRoles,
  getManagerBranchIDs,
  isSuperAdmin,
  isTenantOwner,
  type ServiceModule,
  type ServiceTenantInfo,
} from '@/access/legal/roles'
import type { DashboardTenantContext } from '@/lib/dashboardCrud'

export type UserAccessSelectOption = {
  value: string
  label: string
}

export type UserAccessOptions = {
  tenants: UserAccessSelectOption[]
  tenantRoles: Record<string, string[]>
  branchesByTenant: Record<string, UserAccessSelectOption[]>
  serviceRolesByTenant: Record<string, Record<ServiceModule, string[]>>
  serviceScopesByTenant: Record<string, string[]>
  moduleLabels: Record<ServiceModule, string>
}

const MODULE_LABELS: Record<ServiceModule, string> = {
  'web-builder': 'Web Builder',
  'legal-cases': 'Legal Management',
  'ecommerce-catalog': 'E-Commerce',
}

function optionID(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return String(value)
}

function optionLabel(record: Record<string, unknown>, fallback: string): string {
  return String(
    record.name ?? record.title ?? record.email ?? record.slug ?? fallback,
  )
}

/**
 * Opsi form pengguna dibangun dari hierarki actor dan data tenant nyata.
 * Komponen form hanya memilih dari daftar ini; hook Users tetap memvalidasi
 * ulang saat penyimpanan.
 */
export async function getUserAccessOptions(
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
): Promise<UserAccessOptions> {
  const [tenantResult, branchResult] = await Promise.all([
    payload.find({
      collection: 'tenants',
      depth: 0,
      limit: 0,
      pagination: false,
      sort: 'name',
      overrideAccess: false,
      req: context.req,
      user,
    }),
    payload.find({
      collection: 'branches',
      depth: 0,
      limit: 0,
      pagination: false,
      sort: 'name',
      overrideAccess: false,
      req: context.req,
      user,
    }),
  ])

  const tenants = (tenantResult?.docs ?? []) as Array<Record<string, unknown> & { id?: unknown }>
  const branches = (branchResult?.docs ?? []) as Array<Record<string, unknown> & { id?: unknown }>

  const tenantsOut: UserAccessSelectOption[] = []
  const tenantRoles: Record<string, string[]> = {}
  const branchesByTenant: Record<string, UserAccessSelectOption[]> = {}
  const serviceRolesByTenant: Record<string, Record<ServiceModule, string[]>> = {}
  const serviceScopesByTenant: Record<string, string[]> = {}

  for (const tenant of tenants) {
    const tenantID = optionID(tenant.id)
    if (!tenantID) continue

    const actorIsOwner = isSuperAdmin(user) || isTenantOwner(user, tenantID)
    const managerBranches = new Set(getManagerBranchIDs(user, tenantID))
    const tenantBranches = branches
      .filter((branch) => optionID(branch.tenant) === tenantID)
      .filter((branch) => {
        if (actorIsOwner) return true
        const branchID = optionID(branch.id)
        return Boolean(branchID && managerBranches.has(branchID))
      })
      .map((branch) => ({
        value: String(branch.id),
        label: optionLabel(branch, String(branch.id)),
      }))

    tenantsOut.push({ value: tenantID, label: optionLabel(tenant, tenantID) })
    tenantRoles[tenantID] = [
      ...getAssignableTenantRoles(user, tenantID, tenant as { hasMultipleBranches?: unknown }),
    ]
    branchesByTenant[tenantID] = tenantBranches
    serviceScopesByTenant[tenantID] = [...assignableServiceScopes(user, tenantID)]
    serviceRolesByTenant[tenantID] = Object.fromEntries(
      SERVICE_MODULES.map((serviceKey) => [
        serviceKey,
        assignableServiceRoles(user, serviceKey, tenant as ServiceTenantInfo),
      ]),
    ) as Record<ServiceModule, string[]>
  }

  return {
    tenants: tenantsOut,
    tenantRoles,
    branchesByTenant,
    serviceRolesByTenant,
    serviceScopesByTenant,
    moduleLabels: MODULE_LABELS,
  }
}
