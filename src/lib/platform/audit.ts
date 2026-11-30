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
  | 'legal.matter.changed'
  | 'legal.contact.changed'
  | 'legal.document.changed'
  | 'legal.activity.changed'
  | 'legal.docket.changed'
  | 'legal.invoice.changed'
  | 'legal.task.changed'
  | 'legal.expense.changed'
  | 'legal.retainer.changed'
  | 'legal.portal-grant.changed'
  | 'legal.portal-grant.issued'
  | 'legal.portal-grant.revoked'
  | 'legal.portal-grant.exchanged'

const REDACTED = '[REDACTED]'
const SENSITIVE_KEY_PARTS = [
  'password',
  'passwd',
  'secret',
  'token',
  'apikey',
  'privatekey',
  'credential',
  'authorization',
  'cookie',
  'session',
  'salt',
  'hash',
  'otp',
  'mfa',
]

/** Audit log boleh dibaca superadmin, tetapi tetap jangan menyimpan rahasia. */
export function redactForAudit(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined || typeof value !== 'object') return value
  if (depth > 8) return '[TRUNCATED]'

  if (Array.isArray(value)) {
    return value.map((item) => redactForAudit(item, depth + 1))
  }

  const output: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '')
    const sensitive =
      normalized === 'hash' ||
      SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part))
    output[key] = sensitive ? REDACTED : redactForAudit(nested, depth + 1)
  }
  return output
}

function auditJSON(value: unknown): string | null {
  if (value === undefined) return null
  return JSON.stringify(redactForAudit(value)) ?? null
}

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
        before: auditJSON(before),
        after: auditJSON(after),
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
