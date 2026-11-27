import 'server-only'

import config from '@payload-config'
import { headers, cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { getClientProfileId } from '@/access/legal/roles'
import { ADMIN_GATE_COOKIE, LOGIN_GATE_COOKIE } from '@/lib/authFlow'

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
  /** Keanggotaan tenant + role tenant + role per layanan (row fields plugin). */
  tenants?: Array<{
    tenant?: unknown
    tenantRole?: string
    webServiceRole?: string
    legalServiceRole?: string
    catalogServiceRole?: string
  }>
  /** Alias lama untuk test doubles/migrasi. */
  tenantAccess?: Array<{
    tenant?: unknown
    role?: string
    webServiceRole?: string
    legalServiceRole?: string
    catalogServiceRole?: string
  }>
  webServiceRole?: string
  legalServiceRole?: string
  catalogServiceRole?: string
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
  const { user } = await payload.auth({ headers: await headers() })
  return (user as SessionUser | null | undefined) ?? null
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

export async function getClientMatters(user: SessionUser) {
  const payload = await getPayloadClient()

  return payload.find({
    collection: 'matters',
    depth: 1,
    overrideAccess: false,
    sort: '-createdAt',
    user,
    where: {
      client: { equals: getClientProfileId(user as any) },
    },
  })
}

export async function getClientInvoices(user: SessionUser) {
  const payload = await getPayloadClient()

  return payload.find({
    collection: 'invoices',
    depth: 1,
    limit: 100,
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

export async function getClientDockets(user: SessionUser) {
  const payload = await getPayloadClient()

  return payload.find({
    collection: 'dockets',
    depth: 1,
    limit: 100,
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
}
