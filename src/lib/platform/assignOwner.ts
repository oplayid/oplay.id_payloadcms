import type { Payload, PayloadRequest } from 'payload'

import { relationID } from '@/lib/platform/ids'

import { syncMembershipsToUser } from './membershipMirror'

/**
 * Penetapan owner tenant lewat jalur kanonik `tenant-memberships`.
 *
 * Model operasional yang dipakai:
 * - actor selalu superadmin (control plane);
 * - target owner boleh `member` untuk tenant klien, atau `superadmin` untuk
 *   tenant root/internal;
 * - target `client` ditolak karena akun portal tidak mengelola workspace.
 *
 * Helper ini dipakai script CLI `pnpm assign:saas-owner` dan bisa diuji tanpa
 * membuka koneksi database.
 */

type UserLike = {
  id?: string | number | null
  email?: string | null
  role?: string | null
}

type TenantLike = {
  id?: string | number | null
  slug?: string | null
}

export type AssignTenantOwnerResult = {
  userID: string
  tenantID: string
  membershipID: string
  actorID: string
  role: string
  created: boolean
}

type SyncMemberships = (args: { userID: string; req: PayloadRequest }) => Promise<void>

function normalizedEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase()
  return email && email.includes('@') ? email : null
}

function normalizedRef(value: string | null | undefined): string | null {
  const ref = value?.trim()
  return ref || null
}

async function findUserByEmail(payload: Payload, email: string): Promise<UserLike | null> {
  const result = await payload.find({
    collection: 'users',
    where: { email: { equals: email } } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (result.docs[0] as UserLike | undefined) ?? null
}

async function resolveActor(
  payload: Payload,
  actorEmail: string | null | undefined,
): Promise<UserLike> {
  if (actorEmail) {
    const email = normalizedEmail(actorEmail)
    if (!email) throw new Error('Email actor superadmin tidak valid.')
    const actor = await findUserByEmail(payload, email)
    if (relationID(actor?.id) === null || actor?.role !== 'superadmin') {
      throw new Error(`Superadmin dengan email ${email} tidak ditemukan. Gunakan --by=<email>.`)
    }
    return actor
  }

  const bootstrapEmail = normalizedEmail(process.env.BOOTSTRAP_SUPERADMIN_EMAIL)
  if (bootstrapEmail) {
    const actor = await findUserByEmail(payload, bootstrapEmail)
    if (relationID(actor?.id) !== null && actor?.role === 'superadmin') return actor
  }

  const result = await payload.find({
    collection: 'users',
    where: { role: { equals: 'superadmin' } } as never,
    limit: 20,
    depth: 0,
    sort: 'createdAt',
    overrideAccess: true,
  })
  const actor = (result.docs as UserLike[]).find(
    (candidate) => relationID(candidate.id) !== null && candidate.role === 'superadmin',
  )
  if (!actor) {
    throw new Error(
      'Tidak ada superadmin yang dapat dipakai sebagai actor. Gunakan --by=<email> atau jalankan pnpm promote:superadmin.',
    )
  }
  return actor
}

async function findTenant(payload: Payload, ref: string): Promise<TenantLike | null> {
  const result = await payload.find({
    collection: 'tenants',
    where: {
      or: [{ id: { equals: ref } }, { slug: { equals: ref } }],
    } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (result.docs[0] as TenantLike | undefined) ?? null
}

export async function assignTenantOwner({
  payload,
  email,
  tenantRef,
  actorEmail,
  sync = syncMembershipsToUser,
}: {
  payload: Payload
  email: string
  tenantRef: string
  actorEmail?: string | null
  sync?: SyncMemberships
}): Promise<AssignTenantOwnerResult> {
  const targetEmail = normalizedEmail(email)
  const ref = normalizedRef(tenantRef)
  if (!targetEmail) throw new Error('Gunakan --email=<email owner>.')
  if (!ref) throw new Error('Gunakan --tenant=<id atau slug tenant>.')

  const actor = await resolveActor(payload, actorEmail)
  const actorID = relationID(actor.id)
  if (actorID === null) throw new Error('Actor superadmin tidak memiliki ID.')

  const user = await findUserByEmail(payload, targetEmail)
  const userID = relationID(user?.id)
  if (userID === null) {
    throw new Error(`User dengan email ${targetEmail} tidak ditemukan.`)
  }

  const role = String(user?.role ?? 'member')
  if (role === 'client') {
    throw new Error(
      'Akun client portal tidak boleh menjadi owner tenant. Gunakan akun internal ber-role member.',
    )
  }
  if (role !== 'member' && role !== 'superadmin') {
    throw new Error(
      `Role platform "${role}" tidak dikenal. Owner tenant harus ber-role member atau superadmin.`,
    )
  }

  const tenant = await findTenant(payload, ref)
  const tenantID = relationID(tenant?.id)
  if (tenantID === null) throw new Error(`Tenant ${ref} tidak ditemukan.`)

  const req = {
    payload,
    user: actor,
    context: { skipAuditLog: false, skipMirrorSync: true },
    headers: new Headers(),
  } as unknown as PayloadRequest

  const membershipContext = {
    skipMembershipValidation: true,
    skipMirrorSync: true,
  } as never

  const existing = await payload.find({
    collection: 'tenant-memberships' as never,
    where: {
      and: [
        { user: { equals: userID } },
        { tenant: { equals: tenantID } },
        { tenantRole: { equals: 'owner' } },
      ],
    } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const current = existing.docs[0] as unknown as { id?: string | number } | undefined
  let membershipID: string
  let created = false

  if (current?.id !== undefined && current.id !== null) {
    membershipID = String(current.id)
    await payload.update({
      collection: 'tenant-memberships' as never,
      id: membershipID,
      data: { status: 'active' } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: membershipContext,
    })
  } else {
    const createdMembership = (await payload.create({
      collection: 'tenant-memberships' as never,
      data: {
        user: userID,
        tenant: tenantID,
        tenantRole: 'owner',
        status: 'active',
        assignedBy: actorID,
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: membershipContext,
    })) as unknown as { id: string }
    membershipID = String(createdMembership.id)
    created = true
  }

  await sync({ userID, req })

  return { userID, tenantID, membershipID, actorID, role, created }
}
