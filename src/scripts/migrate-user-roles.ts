/**
 * Backfill model RBAC hierarki baru.
 *
 * - `Users.role` disederhanakan menjadi `superadmin | member | client`.
 * - `users.tenants[].tenantRole`: `owner` (manager utama/domain utama),
 *   `branch_manager` (manager cabang/subdomain), atau `member`. Alias legacy
 *   `manager` dipetakan ke `branch_manager`.
 * - Role Web Builder lama dipetakan ke `editor`, E-Commerce ke `marketing`.
 *   Legal mempertahankan role staf yang sudah ada; tenant Legal lama diberi
 *   kategori organisasi dari `workspaceCategory` (default `lawfirm`).
 * - Role layanan padanan manager tidak ditulis ulang pada baris staf. Role itu
 *   otomatis melekat pada baris owner/branch_manager agar tidak tumpang tindih.
 * - Grant manager utama/superadmin berscope tenant; grant manager cabang
 *   berscope cabang dan diisi dari `branch`/`branches` baris tenant.
 *
 * Jalankan sekali setelah deploy:
 *   pnpm migrate:user-roles
 *
 * Aman dijalankan berulang: field yang sudah terisi tidak ditimpa.
 */
import { getPayload } from 'payload'

import {
  getLegacyServiceRoleForRole,
  isManagerAssignableServiceRole,
  legacyTenantRole,
  normalizeLegalOrganizationType,
  SERVICE_BRANCH_FIELDS,
  SERVICE_MODULES,
  SERVICE_ROLE_FIELDS,
  SERVICE_ROLE_VALUES,
  SERVICE_SCOPE_FIELDS,
  type ServiceModule,
  type TenantRole,
} from '../access/legal/roles'
import config from '../payload.config'

type TenantRow = {
  tenant?: unknown
  tenantRole?: string | null
  branch?: unknown
  branches?: unknown
  webServiceRole?: string | null
  legalServiceRole?: string | null
  catalogServiceRole?: string | null
  webServiceScope?: string | null
  legalServiceScope?: string | null
  catalogServiceScope?: string | null
  webServiceBranch?: unknown
  legalServiceBranch?: unknown
  catalogServiceBranch?: unknown
  id?: string | null
}

type LegacyUser = {
  id: string
  email?: string
  role?: string
  tenants?: TenantRow[] | null
  webServiceRole?: string | null
  legalServiceRole?: string | null
  catalogServiceRole?: string | null
}

function tenantID(entry: TenantRow): string | null {
  const value = entry?.tenant
  if (!value || typeof value !== 'object') {
    return value ? String(value) : null
  }
  const id = (value as { id?: unknown }).id
  return id ? String(id) : null
}

function relationID(value: unknown): string | null {
  if (!value) return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id ? String(id) : null
  }
  return String(value)
}

function tenantBranchID(entry: TenantRow): string | null {
  const branches = Array.isArray(entry.branches) ? entry.branches : [entry.branches]
  return relationID(entry.branch) ?? branches.map(relationID).find(Boolean) ?? null
}

function platformRole(role: string | undefined): 'superadmin' | 'member' | 'client' {
  if (role === 'superadmin') return 'superadmin'
  if (role === 'client') return 'client'
  return 'member'
}

function normalizeServiceRole(
  module: ServiceModule,
  value: string | null | undefined,
  legacyPlatformRole: string | undefined,
): string {
  const allowed = SERVICE_ROLE_VALUES[module] as readonly string[]
  const usable = (candidate: string | null | undefined) =>
    Boolean(
      candidate &&
        candidate !== 'none' &&
        allowed.includes(candidate) &&
        isManagerAssignableServiceRole(module, candidate),
    )

  if (typeof value === 'string' && usable(value)) return value

  const legacy = getLegacyServiceRoleForRole(legacyPlatformRole, module)
  if (usable(legacy)) return legacy as string
  return 'none'
}

async function main() {
  const payload = await getPayload({ config })

  // Kompatibel dengan tenant root lama yang hanya memakai `type: 'platform'`.
  const platform = await payload.find({
    collection: 'tenants',
    where: {
      or: [
        { isRootPlatform: { equals: true } },
        { type: { equals: 'platform' } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const defaultTenantID = platform.docs[0]?.id ? String(platform.docs[0].id) : null

  // Backfill kategori organisasi untuk tenant Legal yang sudah ada. Kategori
  // workspace lama dipakai bila jelas (OBH/nonprofit -> LBH/OBH); selain itu
  // struktur lama (managing partner/senior associate/finance) adalah lawfirm.
  const legalTenants = await payload.find({
    collection: 'tenants',
    where: { enabledModules: { contains: 'legal-cases' } } as never,
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let tenantsBackfilled = 0
  for (const tenant of legalTenants.docs) {
    const raw = tenant as unknown as Record<string, unknown>
    if (raw.legalOrganizationType) continue
    const organizationType =
      normalizeLegalOrganizationType(raw.workspaceCategory) ?? 'lawfirm'
    await payload.update({
      collection: 'tenants',
      id: tenant.id,
      data: { legalOrganizationType: organizationType } as never,
      depth: 0,
      overrideAccess: true,
    })
    tenantsBackfilled += 1
  }

  const users = await payload.find({
    collection: 'users',
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })

  let migrated = 0
  let skipped = 0

  for (const doc of users.docs as LegacyUser[]) {
    const rows: TenantRow[] = Array.isArray(doc.tenants)
      ? doc.tenants.map((row) => ({ ...row }))
      : []
    let tenantIDs = rows.map(tenantID).filter((id): id is string => Boolean(id))

    if (tenantIDs.length === 0) {
      if (!defaultTenantID) {
        console.warn(`Lewati ${doc.email ?? doc.id}: tidak ada tenant default.`)
        skipped += 1
        continue
      }
      tenantIDs = [defaultTenantID]
    }

    const tenantRole: TenantRole = legacyTenantRole(doc) ?? 'member'
    const nextRows: TenantRow[] = tenantIDs.map((id) => {
      const existing = rows.find((row) => tenantID(row) === id) ?? { tenant: id }
      const next: TenantRow = { ...existing, tenant: id }
      const assignedRole =
        next.tenantRole === 'manager' ? 'branch_manager' : next.tenantRole || tenantRole
      next.tenantRole = assignedRole
      if (assignedRole === 'branch_manager' && !tenantBranchID(next) && tenantBranchID(existing)) {
        next.branch = tenantBranchID(existing)
      }

      const branchID = tenantBranchID(next)
      const isBranchScoped = assignedRole === 'branch_manager'

      for (const service of SERVICE_MODULES) {
        const roleField = SERVICE_ROLE_FIELDS[service]
        const roleValue =
          typeof next[roleField] === 'string' && next[roleField] !== ''
            ? next[roleField]
            : (doc as Record<string, unknown>)[roleField]
        next[roleField] = normalizeServiceRole(
          service,
          typeof roleValue === 'string' ? roleValue : null,
          doc.role,
        )

        const scopeField = SERVICE_SCOPE_FIELDS[service]
        const branchField = SERVICE_BRANCH_FIELDS[service]
        const validScope = next[scopeField] === 'branch' || next[scopeField] === 'tenant'
        const scope = validScope ? next[scopeField] : isBranchScoped ? 'branch' : 'tenant'
        next[scopeField] = scope
        next[branchField] = scope === 'branch' ? branchID ?? relationID(next[branchField]) : null
      }
      return next
    })

    const nextRole = platformRole(doc.role)
    const changed =
      nextRole !== doc.role || JSON.stringify(nextRows) !== JSON.stringify(rows)

    if (!changed) {
      skipped += 1
      continue
    }

    await payload.update({
      collection: 'users',
      id: doc.id,
      data: {
        role: nextRole,
        tenants: nextRows,
      } as never,
      depth: 0,
      overrideAccess: true,
      // Migrasi menulis data legacy sebelum validasi hierarki baru diterapkan.
      context: { skipTenantAssignmentValidation: true } as never,
    })
    migrated += 1
  }

  console.log(
    `RBAC migration selesai: ${tenantsBackfilled} tenant Legal dikategorikan, ` +
      `${migrated} user diperbarui, ${skipped} user tanpa perubahan.`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
