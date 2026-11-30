import type { PayloadRequest } from 'payload'

import { canRequestManageMatters } from '@/access/legal/roles'
import { translate } from '@/i18n/messages'
import { formatDateTimeID } from '@/lib/legal/formatters'
import { writeAuditLog, type AuditAction } from '@/lib/platform/audit'
import { relationID } from '@/lib/platform/ids'
import { resolveTenantEmailIdentity } from '@/lib/platform/tenantEmail'
import { getProtocolForHost, getServerURL } from '@/lib/webbuilder/urls'

import {
  PORTAL_GRANT_KEY,
  PORTAL_SESSION_COOKIE,
  PORTAL_SESSION_TTL_SECONDS,
  PORTAL_TOKEN_TTL_SECONDS,
  createPortalSession,
  generatePortalToken,
  hashPortalToken,
  readPortalSession,
  type PortalGrantScope,
} from './portalAccessTokens'

/**
 * Operasi pada grant portal klien. Semua jalur (endpoint REST, aksi dashboard,
 * dan resolver cookie) memakai helper ini agar satu aturan berlaku: grant hanya
 * aktif untuk satu perkara dan langsung mati saat perkara diarsipkan.
 */

export class PortalGrantError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.name = 'PortalGrantError'
    this.status = status
  }
}

type PayloadLike = any

export type PortalGrantDoc = {
  id: string
  tenant?: unknown
  matter?: unknown
  contact?: unknown
  tokenHash?: unknown
  expiresAt?: string | null
  tokenUsedAt?: string | null
  revokedAt?: string | null
  lastUsedAt?: string | null
  issuedBy?: unknown
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function asTimestamp(value: unknown): number | null {
  if (!value) return null
  const timestamp = new Date(String(value)).getTime()
  return Number.isFinite(timestamp) ? timestamp : null
}

function internalReq(req?: Partial<PayloadRequest>): Partial<PayloadRequest> {
  // Hook plugin multi-tenant masih menjalankan validasi field walaupun
  // `overrideAccess: true`. Permintaan sistem harus benar-benar tanpa user.
  return { ...(req ?? {}), user: null, payloadAPI: 'local' as const }
}

/**
 * Audit eksplisit untuk operasi sistem grant. Hook generik sengaja dilewati
 * (`skipPortalGrantAudit`) agar satu aksi tidak tercatat dua kali dan agar
 * aktor asli tetap tercatat pada penerbitan/pencabutan.
 */
async function writePortalAudit({
  payload,
  req,
  actor,
  action,
  grant,
  after,
}: {
  payload: PayloadLike
  req?: Partial<PayloadRequest>
  actor?: unknown
  action: AuditAction
  grant: PortalGrantDoc
  after?: unknown
}): Promise<void> {
  const auditReq = {
    ...(req ?? {}),
    payload,
    user: actor ?? req?.user ?? null,
    headers: req?.headers ?? new Headers(),
  } as PayloadRequest
  await writeAuditLog({
    action,
    tenant: grant.tenant,
    targetCollection: 'legal-portal-grants',
    targetID: grant.id,
    before: action === 'legal.portal-grant.revoked' ? grant : undefined,
    after: after ?? grant,
    req: auditReq,
  })
}

function canIssue(req: Partial<PayloadRequest> | undefined, actor: unknown): boolean {
  const request = req ?? ({ user: actor, headers: new Headers() } as PayloadRequest)
  return canRequestManageMatters({ ...request, user: actor })
}

async function loadMatter(
  payload: PayloadLike,
  id: string,
  req?: Partial<PayloadRequest>,
  actor?: unknown,
): Promise<Record<string, any> | null> {
  try {
    return (await payload.findByID({
      collection: 'matters',
      id,
      depth: 1,
      ...(actor ? { overrideAccess: false, user: actor, req } : { overrideAccess: true }),
    })) as Record<string, any> | null
  } catch {
    return null
  }
}

function matterStatus(matter: Record<string, any> | null | undefined): string {
  return asText(matter?.status).toLowerCase()
}

export function isPortalGrantActive(
  grant: PortalGrantDoc | null | undefined,
  now = Date.now(),
): boolean {
  if (!grant) return false
  if (grant.revokedAt) return false

  const expiresAt = asTimestamp(grant.expiresAt)
  if (expiresAt !== null && expiresAt <= now) return false

  const matter = grant.matter
  if (matter && typeof matter === 'object' && matterStatus(matter as Record<string, any>) === 'archived') {
    return false
  }

  return true
}

export async function revokePortalGrantsForMatter(
  payload: PayloadLike,
  matterID: string,
  req?: Partial<PayloadRequest>,
): Promise<number> {
  const result = await payload.find({
    collection: 'legal-portal-grants',
    where: { matter: { equals: matterID } },
    limit: 0,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })

  const revokedAt = new Date().toISOString()
  let revoked = 0
  for (const grant of (result?.docs ?? []) as PortalGrantDoc[]) {
    if (grant.revokedAt) continue
    await payload.update({
      collection: 'legal-portal-grants',
      id: grant.id,
      data: { revokedAt } as never,
      depth: 0,
      overrideAccess: true,
      context: { skipPortalGrantAudit: true },
      ...(req ? { req } : {}),
    })
    await writePortalAudit({
      payload,
      req,
      actor: req?.user,
      action: 'legal.portal-grant.revoked',
      grant,
      after: { id: grant.id, matter: grant.matter, revokedAt },
    })
    revoked += 1
  }
  return revoked
}

export async function revokePortalGrant(args: {
  payload: PayloadLike
  grantID: string
  req?: Partial<PayloadRequest>
  actor: unknown
}): Promise<void> {
  const { payload, grantID, req, actor } = args
  if (!canIssue(req, actor)) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalGrantRevokeDenied'), 403)
  }

  const grant = (await payload.findByID({
    collection: 'legal-portal-grants',
    id: grantID,
    depth: 0,
    overrideAccess: false,
    req,
    user: actor,
  })) as PortalGrantDoc | null

  if (!grant) throw new PortalGrantError(translate(req?.locale, 'errors.grantNotFound'), 404)
  if (grant.revokedAt) return

  const revokedAt = new Date().toISOString()
  // Wewenang sudah divalidasi lewat `canIssue` dan `findByID` di atas.
  // Field `revokedAt` sengaja ditutup dari REST/GraphQL, jadi tulisan internal ini
  // harus memakai overrideAccess agar tidak dibuang oleh access control field.
  await payload.update({
    collection: 'legal-portal-grants',
    id: grantID,
    data: { revokedAt } as never,
    depth: 0,
    overrideAccess: true,
    context: { skipPortalGrantAudit: true },
    req: internalReq(req),
  })
  await writePortalAudit({
    payload,
    req,
    actor,
    action: 'legal.portal-grant.revoked',
    grant,
    after: { id: grantID, matter: grant.matter, revokedAt },
  })
}

/** Subdomain lokal (`tenant.localhost`) tetap memakai http seperti host utama. */
function hostProtocol(host: string): 'http' | 'https' {
  const normalized = host.trim().toLowerCase().replace(/:\d+$/, '')
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) return 'http'
  return getProtocolForHost(normalized)
}

function magicLinkURL(baseURL: string, token: string): string {
  return `${baseURL.replace(/\/$/, '')}/api/legal-portal-grants/exchange?token=${encodeURIComponent(token)}`
}

export async function issueLegalPortalGrant(args: {
  payload: PayloadLike
  req?: Partial<PayloadRequest>
  actor: unknown
  matterID: string
}): Promise<{ grantID: string; email: string; expiresAt: string }> {
  const { payload, req, actor, matterID } = args

  if (!canIssue(req, actor)) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalGrantIssueDenied'), 403)
  }
  if (!matterID) throw new PortalGrantError(translate(req?.locale, 'errors.matterRequired'), 400)

  const matter = await loadMatter(payload, matterID, req, actor)
  if (!matter) throw new PortalGrantError(translate(req?.locale, 'errors.matterNotFound'), 404)
  if (matterStatus(matter) === 'archived') {
    throw new PortalGrantError(translate(req?.locale, 'errors.matterArchivedGrant'), 409)
  }

  const contactID = relationID(matter.client)
  if (!contactID) {
    throw new PortalGrantError(translate(req?.locale, 'errors.matterClientMissing'), 422)
  }

  const contact = (await payload.findByID({
    collection: 'contacts',
    id: contactID,
    depth: 0,
    ...(actor ? { overrideAccess: false, user: actor, req } : { overrideAccess: true }),
  })) as Record<string, any> | null

  const email = asText(contact?.email)
  if (!email) {
    throw new PortalGrantError(translate(req?.locale, 'errors.clientEmailMissing'), 422)
  }

  const tenantID = relationID(matter.tenant) ?? relationID(contact?.tenant)
  if (!tenantID) throw new PortalGrantError(translate(req?.locale, 'errors.matterTenantMissing'), 422)

  const rawToken = generatePortalToken()
  const expiresAt = new Date(Date.now() + PORTAL_TOKEN_TTL_SECONDS * 1000).toISOString()
  const grant = (await payload.create({
    collection: 'legal-portal-grants',
    data: {
      tenant: tenantID,
      matter: matterID,
      contact: contactID,
      tokenHash: hashPortalToken(rawToken),
      expiresAt,
      issuedBy: relationID(actor),
    } as never,
    depth: 0,
    overrideAccess: true,
    context: { skipPortalGrantAudit: true },
    req: internalReq(req),
  })) as PortalGrantDoc

  await writePortalAudit({
    payload,
    req,
    actor,
    action: 'legal.portal-grant.issued',
    grant,
    after: { id: grant.id, matter: matterID, contact: contactID, expiresAt },
  })

  let tenant: Record<string, any> | null = null
  try {
    tenant = (await payload.findByID({
      collection: 'tenants',
      id: tenantID,
      depth: 0,
      overrideAccess: true,
    })) as Record<string, any> | null
  } catch {
    tenant = null
  }

  // Import dinamis menjaga modul koleksi tetap bebas dari payload.config saat
  // registry layanan dimuat (mis. tes batas antar core).
  const { getTenantPrimaryHost } = await import('@/lib/webbuilder/site')
  const tenantHost = getTenantPrimaryHost(tenant as never)
  const baseURL = tenantHost ? `${hostProtocol(tenantHost)}://${tenantHost}` : getServerURL()
  const link = magicLinkURL(baseURL, rawToken)
  const locale = req?.locale
  const matterTitle =
    asText(matter.title) || translate(locale, 'email.portalGrant.fallbackMatterTitle')
  const expires = formatDateTimeID(expiresAt, locale)
  const identity = await resolveTenantEmailIdentity(payload, tenantID)

  await payload.sendEmail({
    to: email,
    subject: translate(locale, 'email.portalGrant.subject', { title: matterTitle }),
    text: [
      translate(locale, 'email.portalGrant.greeting'),
      '',
      translate(locale, 'email.portalGrant.body', { title: matterTitle }),
      translate(locale, 'email.portalGrant.cta'),
      link,
      '',
      translate(locale, 'email.portalGrant.expiry', { expires }),
      translate(locale, 'email.portalGrant.ignore'),
    ].join('\n'),
    html: [
      `<p>${translate(locale, 'email.portalGrant.html.greeting')}</p>`,
      `<p>${translate(locale, 'email.portalGrant.html.body', { title: escapeHTML(matterTitle) })}</p>`,
      `<p><a href="${escapeHTML(link)}">${translate(locale, 'email.portalGrant.html.cta')}</a></p>`,
      `<p>${translate(locale, 'email.portalGrant.html.expiry', { expires: escapeHTML(expires) })}</p>`,
      `<p>${translate(locale, 'email.portalGrant.html.ignore')}</p>`,
    ].join(''),
    ...(identity ?? {}),
  })

  return { grantID: String(grant.id), email, expiresAt }
}

function escapeHTML(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export async function exchangePortalToken(args: {
  payload: PayloadLike
  token: string
  host: string | null
  req?: Partial<PayloadRequest>
}): Promise<{ grant: PortalGrantDoc; session: string; matterID: string }> {
  const { payload, token, host, req } = args
  const rawToken = asText(token)
  if (!rawToken) throw new PortalGrantError(translate(req?.locale, 'errors.portalLinkInvalid'), 400)

  const tokenHash = hashPortalToken(rawToken)
  const result = await payload.find({
    collection: 'legal-portal-grants',
    where: { tokenHash: { equals: tokenHash } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const candidate = (result?.docs?.[0] as PortalGrantDoc | undefined) ?? null
  if (!isPortalGrantActive(candidate)) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalLinkExpired'), 401)
  }
  if (candidate!.tokenUsedAt) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalLinkUsed'), 401)
  }

  const tenantID = relationID(candidate!.tenant)
  const matterID = relationID(candidate!.matter)
  const contactID = relationID(candidate!.contact)
  if (!tenantID || !matterID || !contactID) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalGrantIncomplete'), 401)
  }

  // Tautan hanya boleh ditukar pada host milik tenant/root platform. Untuk
  // tenant ber-subpath, root platform adalah host sah karena resolver host
  // tidak mengenali segmen path sebagai tenant.
  const { resolveTenantByHost } = await import('@/lib/webbuilder/resolveTenantByHost')
  const resolvedHost = await resolveTenantByHost(host)
  if (!resolvedHost) throw new PortalGrantError(translate(req?.locale, 'errors.portalHostUnknown'), 403)
  if (
    resolvedHost.match !== 'root-platform' &&
    String(resolvedHost.tenant.id) !== tenantID
  ) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalHostMismatch'), 403)
  }

  const matter = (candidate!.matter && typeof candidate!.matter === 'object'
    ? candidate!.matter
    : await loadMatter(payload, matterID)) as Record<string, any> | null
  if (!matter || matterStatus(matter) === 'archived' || relationID(matter.client) !== contactID) {
    throw new PortalGrantError(translate(req?.locale, 'errors.matterUnavailable'), 401)
  }

  // Klaim token bersifat atomik: dua request bersamaan tidak boleh sama-sama
  // mendapat sesi. `find` di atas hanya untuk validasi; penentu pemenang ada
  // pada update bersyarat di database.
  const now = new Date().toISOString()
  const claimed = (await payload.db.updateOne({
    collection: 'legal-portal-grants' as never,
    where: {
      and: [
        { id: { equals: String(candidate!.id) } },
        { tokenHash: { equals: tokenHash } },
        { tokenUsedAt: { exists: false } },
        { revokedAt: { exists: false } },
      ],
    } as never,
    data: { tokenUsedAt: now, lastUsedAt: now },
    returning: true,
    req: internalReq(req) as never,
  })) as PortalGrantDoc | null

  if (!claimed) {
    throw new PortalGrantError(translate(req?.locale, 'errors.portalLinkUsed'), 401)
  }

  await writePortalAudit({
    payload,
    req,
    actor: req?.user,
    action: 'legal.portal-grant.exchanged',
    grant: claimed,
    after: { id: claimed.id, matter: matterID, tenant: tenantID, tokenUsedAt: now },
  })

  const session = createPortalSession({
    grantID: String(claimed.id),
    matterID,
    tenantID,
  })

  return { grant: claimed, session, matterID }
}

export function portalSessionCookie(value: string, host: string | null): string {
  const normalizedHost = String(host || '').split(',')[0].trim()
  const secure = hostProtocol(normalizedHost) === 'https' ? 'Secure; ' : ''
  return `${PORTAL_SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${PORTAL_SESSION_TTL_SECONDS}; ${secure}`
}

export async function resolvePortalSessionUser(
  payload: PayloadLike,
  rawSession: string | null | undefined,
): Promise<Record<string, unknown> | null> {
  const session = readPortalSession(rawSession)
  if (!session) return null

  let grant: PortalGrantDoc | null = null
  try {
    grant = (await payload.findByID({
      collection: 'legal-portal-grants',
      id: session.grantID,
      depth: 1,
      overrideAccess: true,
    })) as PortalGrantDoc | null
  } catch {
    return null
  }

  if (!isPortalGrantActive(grant)) return null

  const tenantID = relationID(grant!.tenant)
  const matterID = relationID(grant!.matter)
  const contactID = relationID(grant!.contact)
  if (
    tenantID !== session.tenantID ||
    matterID !== session.matterID ||
    !tenantID ||
    !matterID ||
    !contactID
  ) {
    return null
  }

  const matter = (grant!.matter && typeof grant!.matter === 'object'
    ? grant!.matter
    : await loadMatter(payload, matterID)) as Record<string, any> | null
  if (!matter || matterStatus(matter) === 'archived' || relationID(matter.client) !== contactID) {
    return null
  }

  let contact: Record<string, any> | null = null
  try {
    contact = (await payload.findByID({
      collection: 'contacts',
      id: contactID,
      depth: 0,
      overrideAccess: true,
    })) as Record<string, any> | null
  } catch {
    return null
  }
  if (!contact || relationID(contact.tenant) !== tenantID) return null

  const now = Date.now()
  const lastUsedAt = asTimestamp(grant!.lastUsedAt)
  if (lastUsedAt === null || now - lastUsedAt > 5 * 60 * 1000) {
    try {
      await payload.update({
        collection: 'legal-portal-grants',
        id: grant!.id,
        data: { lastUsedAt: new Date(now).toISOString() } as never,
        depth: 0,
        overrideAccess: true,
        context: { skipPortalGrantAudit: true },
      })
    } catch {
      // Update statistic must never block a valid session.
    }
  }

  const scope: PortalGrantScope = {
    grantID: String(grant!.id),
    matterID,
    tenantID,
    contactID,
    sessionID: session.sessionID,
  }

  return {
    id: `portal:${scope.grantID}:${scope.sessionID}`,
    collection: 'users',
    role: 'client',
    name: asText(contact.fullName) || undefined,
    email: asText(contact.email) || undefined,
    clientProfile: contactID,
    tenants: [{ tenant: tenantID, tenantRole: 'member' }],
    [PORTAL_GRANT_KEY]: scope,
  }
}
