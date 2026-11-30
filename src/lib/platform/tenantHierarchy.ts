import type { AccessResult, Payload, PayloadRequest } from 'payload'

import type { User } from '@/payload-types'

import {
  effectiveTenantRole,
  getEntryTenantID,
  getTenantAccessEntries,
  isSuperAdmin,
} from '@/access/legal/roles'
import { relationID } from '@/lib/platform/ids'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import { ROOT_TENANT_WHERE } from '@/lib/webbuilder/tenantIdentity'

/**
 * Hierarki tenant dipakai untuk governance, bukan untuk menimpa authorization.
 * Owner tenant induk boleh melihat/mengelola struktur child, tetapi akses penuh
 * ke dokumen layanan child tetap melalui tenant-memberships/service-grants atau
 * sesi impersonasi yang diaudit.
 */

const MAX_DEPTH = 32
const HIERARCHY_CONTEXT = {
  skipTenantValidation: true,
  skipHierarchySync: true,
  skipAuditLog: true,
} as const

type HierarchyHost = {
  payload: Payload
  req?: PayloadRequest
}

type TenantLike = {
  id?: string | number | null
  parent?: unknown
  ancestorIDs?: unknown[] | null
  isRootPlatform?: boolean | null
  type?: string | null
  status?: string | null
  enabledModules?: unknown
}

function contextOf(req?: PayloadRequest): Record<string, unknown> {
  if (!req) return {}
  req.context ??= {}
  return req.context as Record<string, unknown>
}

/** Menerima dokumen tenant maupun nilai relationship `parent` itu sendiri. */
export function getTenantParentID(tenant: unknown): string | null {
  if (tenant === null || tenant === undefined) return null
  if (typeof tenant !== 'object') return relationID(tenant)
  if ('parent' in tenant) return relationID((tenant as TenantLike).parent)

  // Objek relasi Payload hanya berisi id (opsional collection/relationTo).
  // Objek dengan field lain adalah dokumen tenant yang belum punya `parent`.
  const relationshipKeys = new Set(['id', 'collection', 'relationTo'])
  return Object.keys(tenant).every((key) => relationshipKeys.has(key)) ? relationID(tenant) : null
}

export function tenantAncestorIDs(tenant: unknown): string[] {
  if (!tenant || typeof tenant !== 'object') return []
  const ids = (tenant as TenantLike).ancestorIDs
  return Array.isArray(ids) ? ids.map((value) => String(value)).filter(Boolean) : []
}

/** ID tenant platform/root yang aktif. Kompatibel dengan `type: 'platform'` lama. */
export async function getRootPlatformTenantID({
  payload,
  req,
}: HierarchyHost): Promise<string | null> {
  const cache = contextOf(req)
  const cacheKey = '__oplayRootTenantID'
  if (Object.prototype.hasOwnProperty.call(cache, cacheKey)) {
    return (cache[cacheKey] as string | null) ?? null
  }

  const result = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 20,
    depth: 0,
    sort: 'createdAt',
    overrideAccess: true,
    req,
  })
  const active = (result.docs as TenantLike[]).find((doc) => doc.status !== 'suspended')
  const id = active?.id ? String(active.id) : null
  cache[cacheKey] = id
  return id
}

/**
 * Rantai induk dari sebuah tenant, tanpa memasukkan tenant itu sendiri.
 * Dihentikan pada MAX_DEPTH untuk mencegah loop pada data lama yang rusak.
 */
export async function getTenantAncestorIDs({
  payload,
  tenantID,
  req,
}: HierarchyHost & { tenantID: string | null | undefined }): Promise<string[]> {
  if (!tenantID) return []

  const cache = contextOf(req)
  const cacheKey = `__oplayTenantAncestors:${tenantID}`
  if (Object.prototype.hasOwnProperty.call(cache, cacheKey)) {
    return [...((cache[cacheKey] as string[] | undefined) ?? [])]
  }

  const ancestors: string[] = []
  const seen = new Set<string>([String(tenantID)])
  let current = String(tenantID)

  for (let depth = 0; depth < MAX_DEPTH; depth += 1) {
    const doc = (await payload.findByID({
      collection: 'tenants',
      id: current,
      depth: 0,
      overrideAccess: true,
      req,
    })) as TenantLike | null
    const parentID = getTenantParentID(doc)
    if (!parentID || seen.has(parentID)) break
    seen.add(parentID)
    ancestors.push(parentID)
    current = parentID
  }

  const rootFirst = ancestors.reverse()
  cache[cacheKey] = rootFirst
  return [...rootFirst]
}

/** Semua descendant dari satu atau beberapa tenant induk. */
export async function getTenantDescendantIDs({
  payload,
  rootIDs,
  req,
}: HierarchyHost & { rootIDs: string[] }): Promise<string[]> {
  const roots = [...new Set(rootIDs.map(String).filter(Boolean))]
  if (roots.length === 0) return []

  const cache = contextOf(req)
  const cacheKey = `__oplayTenantDescendants:${[...roots].sort().join(',')}`
  if (Object.prototype.hasOwnProperty.call(cache, cacheKey)) {
    return [...((cache[cacheKey] as string[] | undefined) ?? [])]
  }

  const collected = new Set<string>()
  const visited = new Set<string>(roots)
  let frontier = roots

  for (let depth = 0; depth < MAX_DEPTH && frontier.length > 0; depth += 1) {
    const result = await payload.find({
      collection: 'tenants',
      where: { parent: { in: frontier } } as never,
      limit: 500,
      depth: 0,
      pagination: false,
      overrideAccess: true,
      req,
    })

    const next: string[] = []
    for (const doc of result.docs as TenantLike[]) {
      const id = doc.id ? String(doc.id) : null
      if (!id || visited.has(id)) continue
      visited.add(id)
      collected.add(id)
      next.push(id)
    }
    frontier = next
  }

  const ids = [...collected]
  cache[cacheKey] = ids
  return [...ids]
}

/** Apakah user adalah owner eksplisit pada tenant yang diberikan. */
export function userOwnsTenant(
  user: User | null | undefined,
  tenantID: string | null | undefined,
): boolean {
  if (!user || !tenantID) return false
  return getTenantAccessEntries(user).some((entry) => {
    if (getEntryTenantID(entry) !== String(tenantID)) return false
    return effectiveTenantRole(entry) === 'owner'
  })
}

/**
 * Batas baca koleksi `tenants`: superadmin penuh melihat semua, owner tenant
 * induk melihat dirinya + descendant, anggota biasa hanya tenant anggotanya.
 * Sesi impersonasi scoped mengikuti tenant yang disuntikkan ke user, bukan
 * wewenang control plane superadmin.
 */
export async function tenantHierarchyReadWhere({
  user,
  payload,
  req,
}: HierarchyHost & { user: User | null | undefined }): Promise<AccessResult> {
  if (!user) return false
  if (isSuperAdmin(user) && impersonationAllowsControlPlane(user)) return true

  const own = getTenantAccessEntries(user)
    .map((entry) => getEntryTenantID(entry))
    .filter((id): id is string => Boolean(id))

  if (own.length === 0) return false

  const governed = own.filter((id) => userOwnsTenant(user, id))
  const descendants = governed.length > 0
    ? await getTenantDescendantIDs({ payload, rootIDs: governed, req })
    : []

  return { id: { in: [...new Set([...own, ...descendants])] } }
}

/**
 * Validasi induk tenant: tidak boleh diri sendiri, tidak boleh child dari
 * tenant yang sedang diubah, tidak boleh tenant root, dan tidak boleh loop.
 */
export async function assertValidTenantParent({
  payload,
  tenantID,
  parentID,
  isRoot,
  req,
}: HierarchyHost & {
  tenantID?: string | null
  parentID: string | null
  isRoot: boolean
}): Promise<void> {
  if (!parentID) return

  const { APIError } = await import('payload')
  if (isRoot) {
    throw new APIError('Tenant platform/root tidak boleh memiliki tenant induk.', 400)
  }
  if (tenantID && parentID === String(tenantID)) {
    throw new APIError('Tenant tidak boleh menjadi induk dari dirinya sendiri.', 400)
  }

  const parent = (await payload.findByID({
    collection: 'tenants',
    id: parentID,
    depth: 0,
    overrideAccess: true,
    req,
  })) as TenantLike | null

  if (!parent) {
    throw new APIError('Tenant induk tidak ditemukan.', 400)
  }
  if (parent.status === 'suspended') {
    throw new APIError('Tenant induk sedang ditangguhkan.', 400)
  }

  const lineage = [parentID, ...(await getTenantAncestorIDs({ payload, tenantID: parentID, req }))]
  if (tenantID && lineage.includes(String(tenantID))) {
    throw new APIError('Induk tenant tidak boleh berada di bawah tenant itu sendiri.', 400)
  }
}

/**
 * Hitung ulang `ancestorIDs` seluruh descendant setelah induk berubah.
 * Memakai overrideAccess + context flag karena ini pemerbaian struktur internal.
 */
export async function refreshDescendantAncestors({
  payload,
  parentID,
  ancestorIDs,
  req,
}: HierarchyHost & { parentID: string; ancestorIDs: string[] }): Promise<void> {
  const queue: Array<{ id: string; ancestors: string[] }> = [
    { id: parentID, ancestors: [...ancestorIDs] },
  ]

  for (let depth = 0; depth < MAX_DEPTH && queue.length > 0; depth += 1) {
    const batch = queue.splice(0, 25)
    for (const node of batch) {
      const result = await payload.find({
        collection: 'tenants',
        where: { parent: { equals: node.id } } as never,
        limit: 500,
        depth: 0,
        pagination: false,
        overrideAccess: true,
        req,
      })

      for (const child of result.docs as TenantLike[]) {
        const childID = child.id ? String(child.id) : null
        if (!childID) continue
        const nextAncestors = [...node.ancestors, node.id]
        await payload.update({
          collection: 'tenants',
          id: childID,
          data: { ancestorIDs: nextAncestors } as never,
          depth: 0,
          overrideAccess: true,
          req,
          context: HIERARCHY_CONTEXT,
        })
        queue.push({ id: childID, ancestors: nextAncestors })
      }
    }
  }
}

/**
 * Backfill idempoten: root tetap menjadi akar, tenant lama tanpa induk menjadi
 * child root, dan `ancestorIDs` dihitung ulang dari relasi `parent` yang ada.
 */
export async function backfillTenantHierarchy(payload: Payload): Promise<number> {
  const rootID = await getRootPlatformTenantID({ payload })
  if (!rootID) return 0

  const req = {
    payload,
    user: null,
    payloadAPI: 'local',
    context: HIERARCHY_CONTEXT,
    headers: new Headers(),
  } as unknown as PayloadRequest

  const tenants = await payload.find({
    collection: 'tenants',
    limit: 0,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })

  let updated = 0
  for (const tenant of tenants.docs as TenantLike[]) {
    const id = tenant.id ? String(tenant.id) : null
    if (!id) continue

    const currentParentID = getTenantParentID(tenant)
    const nextParentID = id === rootID ? null : currentParentID || rootID
    const ancestorIDs = nextParentID
      ? [...(await getTenantAncestorIDs({ payload, tenantID: nextParentID, req })), nextParentID]
      : []

    const unchanged =
      id === rootID
        ? tenant.parent === null && tenantAncestorIDs(tenant).length === 0
        : currentParentID === nextParentID &&
          JSON.stringify(tenantAncestorIDs(tenant)) === JSON.stringify(ancestorIDs)
    if (unchanged) continue

    await payload.update({
      collection: 'tenants',
      id,
      data: { parent: nextParentID, ancestorIDs } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: HIERARCHY_CONTEXT,
    })
    updated += 1
  }

  return updated
}
