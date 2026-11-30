import type { PayloadRequest } from 'payload'

import {
  GRANTABLE_SERVICE_MODULES,
  SERVICE_BRANCH_FIELDS,
  SERVICE_ROLE_FIELDS,
  SERVICE_SCOPE_FIELDS,
  canManageTenant,
  effectiveTenantRole,
  type GrantableServiceModule,
} from '@/access/legal/roles'
import { relationID } from './ids'

type MembershipDoc = {
  id?: string
  user?: unknown
  tenant?: unknown
  tenantRole?: unknown
  branch?: unknown
  status?: unknown
}

type GrantDoc = {
  id?: string
  user?: unknown
  tenant?: unknown
  membership?: unknown
  module?: unknown
  role?: unknown
  scope?: unknown
  branch?: unknown
  status?: unknown
}

type MirrorRow = Record<string, unknown> & {
  tenant: string
  tenantRole: string
  branch: string | null
}

const NO_SKIP = {
  skipMembershipSync: true,
  skipMirrorSync: true,
  // Hook kanonik tetap mengaudit perubahan. Flag ini hanya mencegah rekursi
  // sinkronisasi; jangan mematikan jejak audit RBAC.
}

function key(tenantID: string, branchID: string | null, role: string): string {
  return `${tenantID}:${branchID ?? ''}:${role}`
}

function blankRow(tenantID: string, tenantRole: string, branchID: string | null): MirrorRow {
  const row: MirrorRow = {
    tenant: tenantID,
    tenantRole,
    branch: branchID,
  }
  for (const service of GRANTABLE_SERVICE_MODULES) {
    row[SERVICE_ROLE_FIELDS[service]] = 'none'
    row[SERVICE_SCOPE_FIELDS[service]] = 'tenant'
    row[SERVICE_BRANCH_FIELDS[service]] = null
  }
  return row
}

function isManagerRow(row: MirrorRow): boolean {
  return row.tenantRole === 'owner' || row.tenantRole === 'branch_manager'
}

/**
 * Bentuk `users.tenants[]` dari keanggotaan + grant yang sudah ternormalisasi.
 * Baris manager sengaja tidak mengandung role layanan: role padanan manager
 * dihitung otomatis oleh resolver berdasarkan `tenantRole`.
 */
export function buildMirrorRows(
  memberships: MembershipDoc[],
  grants: GrantDoc[],
): MirrorRow[] {
  const rows = new Map<string, MirrorRow>()

  for (const membership of memberships) {
    const tenantID = relationID(membership.tenant)
    if (!tenantID) continue
    const role = effectiveTenantRole(membership as never) ?? 'member'
    const branchID = relationID(membership.branch)
    const rowKey = key(tenantID, branchID, role)
    if (!rows.has(rowKey)) rows.set(rowKey, blankRow(tenantID, role, branchID))
  }

  const activeGrants = grants.filter(
    (grant) => grant.status === 'active' || grant.status === null || grant.status === undefined,
  )
  for (const grant of activeGrants) {
    const tenantID = relationID(grant.tenant)
    const roleValue = typeof grant.role === 'string' ? grant.role : ''
    const serviceKey = grant.module as GrantableServiceModule | undefined
    if (!tenantID || !serviceKey || !roleValue || roleValue === 'none') continue
    if (!(GRANTABLE_SERVICE_MODULES as readonly string[]).includes(serviceKey)) continue

    const scope = grant.scope === 'branch' ? 'branch' : 'tenant'
    const grantBranch = scope === 'branch' ? relationID(grant.branch) : null

    const candidates = [...rows.values()].filter(
      (row) => row.tenant === tenantID && !isManagerRow(row),
    )
    const target =
      (grantBranch
        ? candidates.find((row) => row.branch === grantBranch)
        : candidates.find((row) => row.branch === null)) ??
      candidates[0] ??
      blankRow(tenantID, 'member', grantBranch)

    if (!rows.has(key(target.tenant, target.branch, target.tenantRole))) {
      rows.set(key(target.tenant, target.branch, target.tenantRole), target)
    }
    target[SERVICE_ROLE_FIELDS[serviceKey]] = roleValue
    target[SERVICE_SCOPE_FIELDS[serviceKey]] = scope
    target[SERVICE_BRANCH_FIELDS[serviceKey]] = grantBranch
  }

  return [...rows.values()]
}

/** Source of truth (membership/grant) -> mirror `users.tenants[]`. */
export async function syncMembershipsToUser({
  userID,
  req,
}: {
  userID: string
  req: PayloadRequest
}): Promise<void> {
  if (req.context?.skipMembershipSync === true) return

  const [membershipResult, grantResult] = await Promise.all([
    req.payload.find({
      collection: 'tenant-memberships',
      where: { and: [{ user: { equals: userID } }, { status: { equals: 'active' } }] } as never,
      limit: 0,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    }),
    req.payload.find({
      collection: 'service-grants',
      where: { and: [{ user: { equals: userID } }, { status: { equals: 'active' } }] } as never,
      limit: 0,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    }),
  ])

  const rows = buildMirrorRows(
    membershipResult.docs as MembershipDoc[],
    grantResult.docs as GrantDoc[],
  )

  // Tulis langsung ke adapter database: proyeksi ini bukan input pengguna dan
  // tidak boleh memicu validasi/filterOptions field yang dipakai UI. Kegagalan
  // tetap menggagalkan transaksi induk karena JWT/plugin bergantung pada data ini.
  await req.payload.db.updateOne({
    collection: 'users',
    id: userID,
    data: { tenants: rows },
    req,
  })
}

/**
 * Migrasi sekali pakai: `users.tenants[]` lama -> source of truth baru.
 * Bukan bagian dari alur normal; proyektor normal selalu berjalan satu arah.
 */
export async function syncUserAccessRows({
  userID,
  entries,
  req,
  context,
  strict = true,
}: {
  userID: string
  entries: unknown[]
  req: PayloadRequest
  context?: Record<string, unknown>
  /** Migrasi lama boleh melanjutkan walau satu baris gagal; dashboard tidak. */
  strict?: boolean
}): Promise<void> {
  if (req.context?.skipMirrorSync === true) return
  const syncContext: Record<string, unknown> = { ...NO_SKIP, ...(context ?? {}) }
  // `createLocalReq` menyalin `context` ke objek `req` yang sama. Pakai req
  // tersendiri untuk operasi kanonik agar flag DI DALAM tidak mengubah req
  // pemanggil; proyeksi tetap dibangun ulang sekali di akhir fungsi ini.
  const canonicalReq = { ...req, context: syncContext } as PayloadRequest

  const desiredMemberships = new Map<
    string,
    { tenant: string; tenantRole: string; branch: string | null }
  >()
  const desiredGrants = new Map<
    string,
    {
      tenant: string
      module: GrantableServiceModule
      role: string
      scope: 'tenant' | 'branch'
      branch: string | null
    }
  >()

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const tenantID = relationID(row.tenant)
    if (!tenantID) continue
    const role = effectiveTenantRole(row as never) ?? 'member'
    const branchID = relationID(row.branch)

    const mKey = key(tenantID, branchID, role)
    if (!desiredMemberships.has(mKey)) {
      desiredMemberships.set(mKey, { tenant: tenantID, tenantRole: role, branch: branchID })
    }

    if (role === 'owner' || role === 'branch_manager') continue
    for (const service of GRANTABLE_SERVICE_MODULES) {
      const roleValue = row[SERVICE_ROLE_FIELDS[service]]
      if (typeof roleValue !== 'string' || !roleValue || roleValue === 'none') continue
      const gKey = `${tenantID}:${service}`
      if (desiredGrants.has(gKey)) continue
      const scope = row[SERVICE_SCOPE_FIELDS[service]] === 'branch' ? 'branch' : 'tenant'
      desiredGrants.set(gKey, {
        tenant: tenantID,
        module: service,
        role: roleValue,
        scope,
        branch: scope === 'branch' ? relationID(row[SERVICE_BRANCH_FIELDS[service]]) : null,
      })
    }
  }

  const [existingMemberships, existingGrants] = await Promise.all([
    canonicalReq.payload.find({
      collection: 'tenant-memberships',
      where: { user: { equals: userID } } as never,
      limit: 0,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req: canonicalReq,
    }),
    canonicalReq.payload.find({
      collection: 'service-grants',
      where: { user: { equals: userID } } as never,
      limit: 0,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req: canonicalReq,
    }),
  ])

  const assignedBy = relationID(req.user?.id) ?? undefined

  for (const doc of existingMemberships.docs as MembershipDoc[]) {
    const tenantID = relationID(doc.tenant)
    if (!tenantID) continue
    const mKey = key(
      tenantID,
      relationID(doc.branch),
      effectiveTenantRole(doc as never) ?? 'member',
    )
    if (desiredMemberships.has(mKey)) continue
    // Jangan menghapus keanggotaan di luar wewenang actor. Migrasi lama memakai
    // context skip validation dan boleh membersihkan semua baris basi.
    if (
      syncContext.skipMembershipValidation !== true &&
      !canManageTenant(req.user, tenantID, relationID(doc.branch))
    ) {
      continue
    }
    await canonicalReq.payload.delete({
      collection: 'tenant-memberships',
      id: String(doc.id),
      overrideAccess: true,
      req: canonicalReq,
      context: syncContext,
    })
  }

  for (const [mKey, value] of desiredMemberships) {
    const match = (existingMemberships.docs as MembershipDoc[]).find((doc) => {
      const tenantID = relationID(doc.tenant)
      if (!tenantID) return false
      return (
        key(tenantID, relationID(doc.branch), effectiveTenantRole(doc as never) ?? 'member') ===
        mKey
      )
    })
    const data = {
      user: userID,
      tenant: value.tenant,
      tenantRole: value.tenantRole,
      branch: value.branch ?? undefined,
      status: 'active',
      assignedBy,
    }
    try {
      if (match?.id) {
        await canonicalReq.payload.update({
          collection: 'tenant-memberships',
          id: String(match.id),
          data: data as never,
          depth: 0,
          overrideAccess: true,
          req: canonicalReq,
          context: syncContext,
        })
      } else {
        await canonicalReq.payload.create({
          collection: 'tenant-memberships',
          data: data as never,
          depth: 0,
          overrideAccess: true,
          req: canonicalReq,
          context: syncContext,
        })
      }
    } catch (error) {
      if (strict) throw error
      req.payload.logger.warn(
        `Gagal menyinkronkan membership ${mKey}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  for (const doc of existingGrants.docs as GrantDoc[]) {
    const tenantID = relationID(doc.tenant)
    const serviceKey = doc.module as GrantableServiceModule | undefined
    if (!tenantID || !serviceKey) continue
    if (desiredGrants.has(`${tenantID}:${serviceKey}`)) continue
    if (
      syncContext.skipGrantValidation !== true &&
      !canManageTenant(req.user, tenantID, relationID(doc.branch))
    ) {
      continue
    }
    await canonicalReq.payload.delete({
      collection: 'service-grants',
      id: String(doc.id),
      overrideAccess: true,
      req: canonicalReq,
      context: syncContext,
    })
  }

  // Grant selalu terikat ke membership aktif. Query ulang karena membership
  // baru saja dibuat pada loop di atas, sehingga `existingMemberships` sudah
  // basi dan tidak bisa dipakai sebagai sumber ID.
  const refreshedMemberships = await canonicalReq.payload.find({
    collection: 'tenant-memberships',
    where: { and: [{ user: { equals: userID } }, { status: { equals: 'active' } }] } as never,
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req: canonicalReq,
  })
  const membershipForGrant = (tenant: string, branch: string | null): string | null => {
    const docs = refreshedMemberships.docs as MembershipDoc[]
    return (
      docs.find(
        (doc) =>
          relationID(doc.tenant) === tenant &&
          (branch ? relationID(doc.branch) === branch : relationID(doc.branch) === null),
      ) ?? docs.find((doc) => relationID(doc.tenant) === tenant)
    )?.id ?? null
  }

  for (const [gKey, value] of desiredGrants) {
    const membershipID = membershipForGrant(value.tenant, value.branch)
    if (!membershipID) continue

    const match = (existingGrants.docs as GrantDoc[]).find(
      (doc) =>
        `${relationID(doc.tenant) ?? ''}:${String(doc.module ?? '')}` === gKey,
    )
    const data = {
      user: userID,
      tenant: value.tenant,
      membership: membershipID,
      module: value.module,
      role: value.role,
      scope: value.scope,
      branch: value.branch ?? undefined,
      status: 'active',
      assignedBy,
    }
    try {
      if (match?.id) {
        await canonicalReq.payload.update({
          collection: 'service-grants',
          id: String(match.id),
          data: data as never,
          depth: 0,
          overrideAccess: true,
          req: canonicalReq,
          context: syncContext,
        })
      } else {
        await canonicalReq.payload.create({
          collection: 'service-grants',
          data: data as never,
          depth: 0,
          overrideAccess: true,
          req: canonicalReq,
          context: syncContext,
        })
      }
    } catch (error) {
      if (strict) throw error
      req.payload.logger.warn(
        `Gagal menyinkronkan grant ${gKey}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  // Tulis ke sumber kebenaran dulu, lalu bangun ulang proyeksi sekali saja.
  if (req.context?.skipMirrorSync !== true) {
    await syncMembershipsToUser({ userID, req })
  }
}

/** Nama lama dipakai script migrasi sekali pakai. */
export const migrateLegacyTenantsToMemberships = syncUserAccessRows
