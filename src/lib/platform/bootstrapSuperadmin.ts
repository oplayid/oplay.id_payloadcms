import { randomBytes } from 'node:crypto'

import type { Payload } from 'payload'
import type { Tenant } from '@/payload-types'

import { getOIDCClientID } from '@/lib/ssoConfig'
import { syncMembershipsToUser } from './membershipMirror'

const EMAIL_ENV = 'BOOTSTRAP_SUPERADMIN_EMAIL'
const PASSWORD_ENV = 'BOOTSTRAP_SUPERADMIN_PASSWORD'
const DISABLE_ENV = 'BOOTSTRAP_SUPERADMIN_DISABLED'
const GLOBAL_SLUG = 'platform-bootstrap'

type BootstrapMarker = {
  completedAt?: string | null
  superadminEmail?: string | null
  method?: 'created' | 'promoted' | 'existing' | null
}

type BootstrapUser = {
  id: string | number
  role?: string | null
}

function normalizedEmail(value: string | undefined): string | null {
  const email = value?.trim().toLowerCase()
  return email && email.includes('@') ? email : null
}

async function readMarker(payload: Payload): Promise<BootstrapMarker> {
  return (await payload.findGlobal({
    slug: GLOBAL_SLUG as never,
    depth: 0,
    overrideAccess: true,
  })) as BootstrapMarker
}

async function writeMarker(
  payload: Payload,
  superadminEmail: string,
  method: NonNullable<BootstrapMarker['method']>,
): Promise<void> {
  await payload.updateGlobal({
    slug: GLOBAL_SLUG as never,
    data: {
      completedAt: new Date().toISOString(),
      superadminEmail,
      method,
    } as never,
    depth: 0,
    overrideAccess: true,
  })
}

/**
 * Menjaga keanggotaan `owner` tenant platform memakai jalur kanonik yang sama
 * dengan `pnpm assign:saas-owner` (tenant-memberships -> users.tenants[]).
 */
async function ensurePlatformOwner(
  payload: Payload,
  user: BootstrapUser,
  tenant: Tenant,
): Promise<void> {
  const existing = await payload.find({
    collection: 'tenant-memberships' as never,
    where: {
      and: [
        { user: { equals: String(user.id) } },
        { tenant: { equals: String(tenant.id) } },
        { tenantRole: { equals: 'owner' } },
      ],
    } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const req = {
    payload,
    user,
    context: { skipAuditLog: false, skipMirrorSync: true },
    headers: new Headers(),
  } as never

  const membershipContext = {
    skipMembershipValidation: true,
    skipMirrorSync: true,
  } as never

  const current = existing.docs[0] as unknown as { id?: string | number } | undefined
  if (current?.id) {
    await payload.update({
      collection: 'tenant-memberships' as never,
      id: current.id,
      data: { status: 'active' } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: membershipContext,
    })
  } else {
    await payload.create({
      collection: 'tenant-memberships' as never,
      data: {
        user: String(user.id),
        tenant: String(tenant.id),
        tenantRole: 'owner',
        status: 'active',
        assignedBy: String(user.id),
      } as never,
      depth: 0,
      overrideAccess: true,
      req,
      context: membershipContext,
    })
  }

  await syncMembershipsToUser({ userID: String(user.id), req })
}

/**
 * Bootstrap superadmin sekali pakai untuk instalasi dengan database kosong.
 *
 * Env yang dipakai:
 * - BOOTSTRAP_SUPERADMIN_EMAIL: wajib untuk mengaktifkan bootstrap.
 * - BOOTSTRAP_SUPERADMIN_PASSWORD: opsional. Tanpa ini akun ditandai SSO dan
 *   password lokalnya acak; login memakai Pocket ID dengan email yang sama.
 * - BOOTSTRAP_SUPERADMIN_DISABLED=true: mematikan tanpa menghapus env.
 *
 * Penanda tersimpan di global `platform-bootstrap`, sehingga bootstrap tidak
 * pernah terulang walaupun env masih tertinggal di Coolify.
 */
export async function bootstrapFirstSuperadmin(
  payload: Payload,
  platformTenant?: Tenant | null,
): Promise<void> {
  if (process.env[DISABLE_ENV] === 'true') return

  const email = normalizedEmail(process.env[EMAIL_ENV])
  if (!email) return

  try {
    const marker = await readMarker(payload)
    if (marker.completedAt) return

    const found = await payload.find({
      collection: 'users',
      where: { and: [{ email: { equals: email } }] } as never,
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })

    let user = found.docs[0] as BootstrapUser | undefined
    let method: NonNullable<BootstrapMarker['method']>

    if (user) {
      if (user.role === 'superadmin') {
        await writeMarker(payload, email, 'existing')
        return
      }

      user = (await payload.update({
        collection: 'users',
        id: user.id,
        data: { role: 'superadmin' } as never,
        depth: 0,
        overrideAccess: true,
      })) as BootstrapUser
      method = 'promoted'
    } else {
      const allUsers = await payload.find({
        collection: 'users',
        limit: 0,
        depth: 0,
        pagination: false,
        overrideAccess: true,
      })

      if (allUsers.docs.length > 0) {
        console.warn(
          `[bootstrap] Melewati bootstrap: sudah ada user tetapi ${email} tidak ditemukan. ` +
            `Periksa ${EMAIL_ENV} atau gunakan pnpm promote:superadmin.`,
        )
        return
      }

      const localPassword = process.env[PASSWORD_ENV]?.trim()
      const hasSSO = Boolean(getOIDCClientID())

      if (!localPassword && !hasSSO) {
        console.warn(
          `[bootstrap] Akun ${email} dibuat tanpa password lokal dan SSO tidak aktif. ` +
            `Set ${PASSWORD_ENV} atau OIDC_* agar akun bisa login.`,
        )
      }

      user = (await payload.create({
        collection: 'users',
        data: {
          email,
          password: localPassword || `${randomBytes(24).toString('base64url')}Aa1!`,
          role: 'superadmin',
          ssoManaged: !localPassword,
        } as never,
        depth: 0,
        overrideAccess: true,
      })) as BootstrapUser
      method = 'created'
    }

    if (platformTenant) {
      await ensurePlatformOwner(payload, user, platformTenant)
    }

    await writeMarker(payload, email, method)

    console.info(
      `[bootstrap] Superadmin ${email} siap (${method}). ` +
        `Hapus ${EMAIL_ENV}/${PASSWORD_ENV} dari environment setelah ini.`,
    )
  } catch (error) {
    console.error('[bootstrap] Gagal menyiapkan superadmin awal:', error)
  }
}
