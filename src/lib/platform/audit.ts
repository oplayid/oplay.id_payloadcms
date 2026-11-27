import type { PayloadRequest } from 'payload'
import { clientIPFromHeaders } from '@/lib/webbuilder/rateLimit'
import { relationID } from './ids'

export type AuditAction =
  | 'tenant.create'
  | 'tenant.update'
  | 'tenant.delete'
  | 'user.tenants.sync'
  | 'membership.create'
  | 'membership.update'
  | 'membership.delete'
  | 'grant.create'
  | 'grant.update'
  | 'grant.delete'
  | 'impersonation.start'
  | 'impersonation.revoke'

export type AuditInput = {
  action: AuditAction
  tenant?: unknown
  targetCollection?: string
  targetID?: unknown
  before?: unknown
  after?: unknown
  req: PayloadRequest
}

/**
 * Audit log ditulis system dengan `overrideAccess: true` dan tetap memakai
 * `req` agar berada dalam transaksi yang sama dengan operasi utama.
 */
export async function writeAuditLog({
  action,
  tenant,
  targetCollection,
  targetID,
  before,
  after,
  req,
}: AuditInput): Promise<void> {
  if (req.context?.skipAuditLog === true) return

  const actor = relationID(req.user?.id)
  const headers = req.headers as Headers | undefined
  const ip = headers ? clientIPFromHeaders(headers) : null

  try {
    await req.payload.create({
      collection: 'audit-logs',
      data: {
        action,
        actor: actor ?? undefined,
        tenant: relationID(tenant) ?? undefined,
        targetCollection: targetCollection ?? null,
        targetID: relationID(targetID),
        before: before === undefined ? null : JSON.stringify(before) ?? null,
        after: after === undefined ? null : JSON.stringify(after) ?? null,
        ip,
        userAgent: headers?.get?.('user-agent') || null,
      } as never,
      req,
      overrideAccess: true,
      context: { skipAuditLog: true },
    })
  } catch (error) {
    req.payload.logger.warn(
      `Gagal menulis audit log ${action}: ${error instanceof Error ? error.message : String(error)}`,
    )
  }
}
