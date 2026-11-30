import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

import { DEFAULT_APP_LOCALE } from '@/i18n/locales'
import { translate } from '@/i18n/messages'
import type { Where } from 'payload'

/**
 * Tiket akses portal Legal untuk klien tanpa akun platform.
 *
 * Token email hanya disimpan sebagai hash. Cookie sesi memakai payload terenkripsi
 * dengan PAYLOAD_SECRET dan tetap divalidasi ke koleksi grant pada setiap request,
 * sehingga pencabutan/pengarsipan langsung berlaku.
 */

export const PORTAL_SESSION_COOKIE = 'oplay-portal-session'
export const PORTAL_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60
export const PORTAL_SESSION_TTL_SECONDS = 12 * 60 * 60

const SESSION_KIND = 'legal-portal-session'
const ALGORITHM = 'aes-256-gcm'

export type PortalGrantScope = {
  grantID: string
  matterID: string
  tenantID: string
  contactID: string
  sessionID: string
}

export type PortalSessionPayload = {
  kind: typeof SESSION_KIND
  grantID: string
  matterID: string
  tenantID: string
  sessionID: string
  exp: number
}

function secretKey(): Buffer {
  const secret = (process.env.PAYLOAD_SECRET || '').trim()
  if (!secret) throw new Error(translate(DEFAULT_APP_LOCALE, 'errors.portalSecretMissing'))
  return createHash('sha256').update(secret).digest()
}

export function generatePortalToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashPortalToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

export function createPortalSession(input: {
  grantID: string
  matterID: string
  tenantID: string
  sessionID?: string
  ttlSeconds?: number
}): string {
  const value: PortalSessionPayload = {
    kind: SESSION_KIND,
    grantID: input.grantID,
    matterID: input.matterID,
    tenantID: input.tenantID,
    sessionID: input.sessionID ?? randomBytes(16).toString('base64url'),
    exp: Date.now() + (input.ttlSeconds ?? PORTAL_SESSION_TTL_SECONDS) * 1000,
  }

  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGORITHM, secretKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(Buffer.from(JSON.stringify(value), 'utf8')),
    cipher.final(),
  ])

  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.')
}

export function readPortalSession(raw: string | null | undefined): PortalSessionPayload | null {
  if (!raw) return null

  const parts = String(raw).split('.')
  if (parts.length !== 3) return null

  try {
    const decipher = createDecipheriv(
      ALGORITHM,
      secretKey(),
      Buffer.from(parts[0]!, 'base64url'),
    )
    decipher.setAuthTag(Buffer.from(parts[1]!, 'base64url'))
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(parts[2]!, 'base64url')),
      decipher.final(),
    ])
    const value = JSON.parse(decrypted.toString('utf8')) as PortalSessionPayload
    if (
      value.kind !== SESSION_KIND ||
      !value.grantID ||
      !value.matterID ||
      !value.tenantID ||
      !value.sessionID ||
      !value.exp ||
      value.exp < Date.now()
    ) {
      return null
    }
    return value
  } catch {
    return null
  }
}

function relationID(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const record = value as { id?: unknown; _id?: unknown }
    const id = record.id ?? record._id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return String(value)
}

/** Field sementara yang disuntikkan ke user sintetis oleh resolver sesi portal. */
export const PORTAL_GRANT_KEY = '__oplayPortalGrant'

export function portalGrantScope(user: unknown): PortalGrantScope | null {
  const value = (user as Record<string, unknown> | null)?.[PORTAL_GRANT_KEY] as
    | Partial<PortalGrantScope>
    | undefined
  if (!value) return null

  const grantID = relationID(value.grantID)
  const matterID = relationID(value.matterID)
  const tenantID = relationID(value.tenantID)
  const contactID = relationID(value.contactID)
  const sessionID = relationID(value.sessionID)
  if (!grantID || !matterID || !tenantID || !contactID || !sessionID) return null

  return { grantID, matterID, tenantID, contactID, sessionID }
}

/** Status yang masih boleh melihat portal; arsip langsung memutus akses. */
export const CLIENT_ACTIVE_MATTER_STATUS: Where = { status: { not_equals: 'archived' } }
export const CLIENT_ACTIVE_RELATED_STATUS: Where = { 'matter.status': { not_equals: 'archived' } }

/** Klausa tambahan untuk koleksi yang memiliki relasi `matter`. */
export function portalGrantRelatedClauses(user: unknown): Where[] {
  const scope = portalGrantScope(user)
  if (!scope) return []
  return [{ matter: { equals: scope.matterID } } as Where]
}

/** Gabungan klausa portal untuk koleksi yang memiliki relasi `matter`. */
export function clientPortalRelatedWhere(user: unknown, ownClause: Where): Where {
  return {
    and: [ownClause, CLIENT_ACTIVE_RELATED_STATUS, ...portalGrantRelatedClauses(user)],
  }
}
