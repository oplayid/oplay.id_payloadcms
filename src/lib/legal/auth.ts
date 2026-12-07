import 'server-only'

import config from '@payload-config'
import { headers, cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { getClientProfileId } from '@/access/legal/roles'
import type { AppLocale } from '@/i18n/locales'
import { ADMIN_GATE_COOKIE, LOGIN_GATE_COOKIE } from '@/lib/authFlow'
import { DEFAULT_APP_TIMEZONE, resolveTenantTimezone } from '@/lib/datetime'
import {
  buildPayloadAuthHeaders,
  PAYLOAD_TOKEN_COOKIE,
} from '@/lib/legal/payloadAuthHeaders'
import { PORTAL_SESSION_COOKIE } from '@/lib/legal/portalAccessTokens'
import { resolvePortalSessionUser } from '@/lib/legal/portalGrants'
import { relationID } from '@/lib/platform/ids'

/**
 * Bentuk minimal pengguna yang dipakai antarmuka. Kami sengaja tidak mengimpor
 * tipe generated karena dapat tertinggal dari skema yang sedang dikembangkan.
 */
export type SessionUser = {
  clientProfile?: unknown
  email?: string
  id: string | number
  name?: string
  /** Identitas platform: superadmin | member | client. */
  role?: string
  /** Keanggotaan tenant + role tenant + role layanan Legal (row fields plugin). */
  tenants?: Array<{
    tenant?: unknown
    tenantRole?: string
    legalServiceRole?: string
  }>
  /** Alias lama untuk test doubles/migrasi. */
  tenantAccess?: Array<{
    tenant?: unknown
    role?: string
    legalServiceRole?: string
  }>
  legalServiceRole?: string
  [key: string]: unknown
}

/**
 * Klien Payload Local API. Karena skema sedang berkembang, kembalikan `any`
 * agar pemanggilan koleksi baru tidak bergantung pada payload-types.ts lama.
 */
export async function getPayloadClient(): Promise<any> {
  const payloadConfig = await config
  return getPayload({ config: payloadConfig })
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const payload = await getPayloadClient()
  const cookieStore = await cookies()

  // Cookie `payload-token` ditolak Payload saat request POST membawa Origin
  // custom domain/subdomain tenant, karena allowlist CSRF-nya hanya berisi
  // `serverURL` platform. Kirim token yang sama lewat Bearer agar server action
  // di domain tenant tetap mengenali sesi.
  const { user } = await payload.auth({
    headers: buildPayloadAuthHeaders(
      await headers(),
      cookieStore.get(PAYLOAD_TOKEN_COOKIE)?.value,
    ),
  })
  if (user) return user as SessionUser

  // Klien tanpa akun platform memakai cookie sesi grant. Sesi ini tetap
  // divalidasi ke koleksi grant pada tiap request, termasuk status perkara.
  const portalUser = await resolvePortalSessionUser(
    payload,
    cookieStore.get(PORTAL_SESSION_COOKIE)?.value,
  )
  return (portalUser as SessionUser | null | undefined) ?? null
}

export async function requireClientUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user || user.role !== 'client') {
    redirect('/login')
  }
  return user
}

export async function requireInternalUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) redirect('/login')
  if (user.role === 'client') redirect('/portal')
  return user
}

export async function requireWorkspaceUser(): Promise<SessionUser> {
  const user = await getSessionUser()
  if (!user) {
    redirect('/login')
  }
  if (user.role === 'client') {
    redirect('/portal')
  }
  return user
}

/**
 * Zona waktu tenant anggota pengguna (fallback `Asia/Jakarta`). Dipakai portal
 * klien yang tidak melewati dashboard context.
 */
export async function resolveUserTimezone(user: SessionUser): Promise<string> {
  const entry = user.tenants?.[0] ?? user.tenantAccess?.[0]
  const embedded = entry?.tenant
  if (embedded && typeof embedded === 'object') {
    return resolveTenantTimezone(embedded)
  }

  const tenantID = relationID(embedded)
  if (!tenantID) return DEFAULT_APP_TIMEZONE

  try {
    const payload = await getPayloadClient()
    const tenant = await payload.findByID({
      collection: 'tenants',
      id: tenantID,
      depth: 0,
      overrideAccess: false,
      user,
    })
    return resolveTenantTimezone(tenant)
  } catch {
    return DEFAULT_APP_TIMEZONE
  }
}

export async function getClientMatters(user: SessionUser, locale?: AppLocale) {
  const payload = await getPayloadClient()

  return payload.find({
    collection: 'matters',
    depth: 1,
    locale,
    overrideAccess: false,
    sort: '-createdAt',
    user,
    where: {
      client: { equals: getClientProfileId(user as any) },
    },
  })
}

export async function getClientInvoices(user: SessionUser, locale?: AppLocale) {
  const payload = await getPayloadClient()

  return payload.find({
    collection: 'invoices',
    depth: 1,
    limit: 100,
    locale,
    overrideAccess: false,
    sort: '-issueDate',
    user,
    where: {
      and: [
        { client: { equals: getClientProfileId(user as any) } },
        { status: { not_equals: 'draft' } },
      ],
    },
  })
}

export async function getClientDockets(user: SessionUser, locale?: AppLocale) {
  const payload = await getPayloadClient()

  return payload.find({
    collection: 'dockets',
    depth: 1,
    limit: 100,
    locale,
    overrideAccess: false,
    sort: 'startDateTime',
    user,
    where: {
      'matter.client': { equals: getClientProfileId(user as any) },
    },
  })
}

export async function logoutUser(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete('payload-token')
  cookieStore.delete(LOGIN_GATE_COOKIE)
  cookieStore.delete(ADMIN_GATE_COOKIE)
  cookieStore.delete(PORTAL_SESSION_COOKIE)
}
