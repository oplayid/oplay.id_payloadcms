import type { PayloadRequest } from 'payload'
import { isSuperAdmin } from '@/access'
import { effectiveTenantRole } from '@/access/legal/roles'
import { relationID } from './ids'
import {
  readImpersonationToken,
  IMPERSONATION_SCOPES_KEY,
} from './impersonationTokens'

export { IMPERSONATION_COOKIE, IMPERSONATION_HEADER } from './impersonationTokens'

/**
 * Mode support superadmin ke tenant. Session hanya valid jika masih aktif,
 * belum kedaluwarsa, dan actor masih superadmin. Hasil di-cache di req.context
 * agar access control tidak meng-query DB berulang kali.
 */
export async function getActiveImpersonation(
  req: PayloadRequest,
  actor: unknown = req.user,
): Promise<any | null> {
  if (!isSuperAdmin(actor)) return null

  const token = readImpersonationToken(req.headers as never)
  if (!token) return null

  const actorID = relationID((actor as { id?: unknown } | null)?.id ?? actor)
  if (!actorID) return null

  req.context ??= {}
  const cacheKey = `__oplayImpersonation:${actorID}:${token}`
  if (Object.prototype.hasOwnProperty.call(req.context, cacheKey)) {
    return (req.context[cacheKey] as any | null) ?? null
  }

  try {
    const result = await req.payload.find({
      collection: 'impersonation-sessions',
      where: {
        and: [
          { token: { equals: token } },
          { actor: { equals: actorID } },
          { status: { equals: 'active' } },
          { expiresAt: { greater_than: new Date().toISOString() } },
        ],
      } as never,
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const session = result.docs[0] ?? null
    req.context[cacheKey] = session
    return session as any
  } catch {
    req.context[cacheKey] = null
    return null
  }
}

/** Tenant yang sedang dipakai: impersonasi bila ada, else tenant aktif biasa. */
export async function getEffectiveTenantID(req: PayloadRequest): Promise<string | null> {
  const session = await getActiveImpersonation(req)
  return relationID(session?.tenant) ?? null
}

/**
 * Suntik keanggotaan impersonasi ke dokumen user hasil `afterRead`. Payload
 * memakai hook ini juga untuk `req.user`, sehingga seluruh helper RBAC melihat
 * tenant support tanpa menulis data ke database.
 */
export async function applyImpersonationToUser<T extends Record<string, unknown>>(
  doc: T,
  req: PayloadRequest,
): Promise<T> {
  if (req.context?.skipImpersonationHydration === true) return doc
  if (!isSuperAdmin(doc)) return doc

  // Saat JWT strategy memuat user, `req.user` belum terisi. Gunakan dokumen
  // yang sedang dibaca sebagai actor agar sesi impersonasi tetap diterapkan.
  const session = await getActiveImpersonation(req, doc)
  const tenantID = relationID(session?.tenant)
  if (!tenantID) return doc

  const existingRows = Array.isArray(doc.tenants) ? [...doc.tenants] : []
  const alreadyOwner = existingRows.some((row) => {
    if (!row || typeof row !== 'object') return false
    const entry = row as Record<string, unknown>
    return (
      relationID(entry.tenant) === tenantID &&
      effectiveTenantRole(entry as never) === 'owner'
    )
  })
  return {
    ...doc,
    tenants: alreadyOwner
      ? existingRows
      : [...existingRows, { tenant: tenantID, tenantRole: 'owner' }],
    [IMPERSONATION_SCOPES_KEY]: Array.isArray(session.scopes)
      ? session.scopes.map(String)
      : ['platform'],
  }
}
