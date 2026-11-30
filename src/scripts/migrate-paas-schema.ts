/**
 * Backfill lapisan SaaS tanpa billing:
 *
 * - Mengisi `tenants.entitlements` dengan default yang membuka fitur lama.
 * - Membangun `tenant-memberships` dan `service-grants` dari
 *   `users.tenants[]` yang sudah ada.
 * - Mirror `users.tenants[]` tetap dipertahankan untuk multiTenantPlugin.
 * - Menyusun `tenants.parent`/`ancestorIDs` dengan root platform sebagai akar.
 *
 * Aman dijalankan berulang. Jalankan setelah `pnpm migrate:user-roles`.
 */
import 'dotenv/config'

import { getPayload } from 'payload'

import config from '../payload.config'
import { DEFAULT_ENTITLEMENTS } from '../lib/platform/entitlements'
import { migrateLegacyTenantsToMemberships } from '../lib/platform/membershipMirror'
import { backfillTenantHierarchy } from '../lib/platform/tenantHierarchy'

/** Perbaikan idempoten untuk tenant yang dibuat saat hook lama masih menolak cabang. */
async function ensureDefaultBranches(payload: any): Promise<number> {
  const internalReq = {
    payload,
    user: null,
    payloadAPI: 'local',
    context: { skipAuditLog: true },
    headers: new Headers(),
  } as never

  const tenants = await payload.find({
    collection: 'tenants',
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let created = 0

  for (const tenant of tenants.docs as Array<Record<string, unknown> & { id: string }>) {
    const existing = await payload.find({
      collection: 'branches',
      where: { and: [{ tenant: { equals: tenant.id } }, { isMainBranch: { equals: true } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req: internalReq,
    })
    if (existing.docs.length > 0) continue

    await payload.create({
      collection: 'branches',
      data: {
        tenant: tenant.id,
        name: 'Kantor Pusat',
        slug: 'kantor-pusat',
        isMainBranch: true,
      } as never,
      overrideAccess: true,
      req: internalReq,
    })
    created += 1
  }

  return created
}

async function main() {
  const payload = await getPayload({ config })
  const branchesCreated = await ensureDefaultBranches(payload)
  if (branchesCreated > 0) {
    console.log(`Cabang default diperbaiki: ${branchesCreated} tenant.`)
  }

  const hierarchyUpdated = await backfillTenantHierarchy(payload)
  if (hierarchyUpdated > 0) {
    console.log(`Hierarki tenant diperbaiki: ${hierarchyUpdated} tenant.`)
  }

  const superadmin = await payload.find({
    collection: 'users',
    where: { role: { equals: 'superadmin' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const actor = superadmin.docs[0] ?? null
  if (!actor) {
    console.warn('Tidak ada superadmin; migrasi dibatalkan.')
    return
  }

  const req = {
    payload,
    user: actor,
    context: { skipAuditLog: true },
    headers: new Headers(),
  } as never

  const tenants = await payload.find({
    collection: 'tenants',
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let tenantsUpdated = 0
  for (const tenant of tenants.docs as unknown as Array<Record<string, unknown> & { id: string }>) {
    if (tenant.entitlements) continue
    await payload.update({
      collection: 'tenants',
      id: tenant.id,
      data: { entitlements: DEFAULT_ENTITLEMENTS } as never,
      depth: 0,
      overrideAccess: true,
      context: { skipTenantValidation: true, skipAuditLog: true } as never,
    })
    tenantsUpdated += 1
  }

  const users = await payload.find({
    collection: 'users',
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  let usersSynced = 0
  for (const user of users.docs as unknown as Array<Record<string, unknown> & { id: string }>) {
    const entries = Array.isArray(user.tenants) ? user.tenants : []
    if (entries.length === 0) continue
    await migrateLegacyTenantsToMemberships({
      userID: user.id,
      entries,
      req: req as never,
      strict: false,
      context: {
        skipMembershipValidation: true,
        skipGrantValidation: true,
        skipAuditLog: true,
      },
    })
    usersSynced += 1
  }

  console.log(
    `SaaS schema migration selesai: ${tenantsUpdated} tenant diberi entitlement default, ` +
      `${hierarchyUpdated} tenant disusun hierarkinya, ` +
      `${usersSynced} user disinkronkan ke membership/grant.`,
  )
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
