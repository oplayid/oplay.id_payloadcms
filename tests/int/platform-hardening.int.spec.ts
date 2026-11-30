import { afterEach, describe, expect, it } from 'vitest'

import { superAdminFieldOnly, superAdminOnly } from '@/access'
import {
  getLegacyServiceRoleForRole,
  getUserServiceGrants,
  getUserTenantIDs,
  hasServiceRole,
} from '@/access/legal/roles'
import { AuditLogs } from '@/collections/platform/AuditLogs'
import { ImpersonationSessions } from '@/collections/platform/ImpersonationSessions'
import { Members } from '@/collections/shared/Members'
import { Users } from '@/collections/shared/Users'
import { LegalPortalGrants } from '@/collections/legal/LegalPortalGrants'
import { hasCronBearer, jobControlAccess } from '@/lib/platform/jobAccess'
import { evaluateSSOAdoption, getOIDCClientID } from '@/lib/ssoConfig'
import { canPreviewWebBuilder } from '@/lib/webbuilder/previewAccess'

type AccessArgs = { req: { user?: unknown; headers?: Headers } }
type AccessFn = (args: AccessArgs) => unknown | Promise<unknown>
type FieldAccessLike = {
  name?: string
  access?: {
    create?: (args: AccessArgs) => unknown
    update?: (args: AccessArgs) => unknown
  }
}

function accessFn(value: unknown): AccessFn {
  if (typeof value !== 'function') throw new Error('Access function tidak ditemukan')
  return value as AccessFn
}

const scopedSuperadmin = {
  id: 'u1',
  role: 'superadmin',
  __oplayImpersonationScopes: ['legal-cases'],
}
const normalSuperadmin = { id: 'u1', role: 'superadmin' }

describe('pengamanan control plane dan grant portal', () => {
  it('field control-plane tetap tertutup pada impersonasi scope terbatas', () => {
    const check = superAdminFieldOnly as unknown as (args: AccessArgs) => unknown

    expect(check({ req: { user: normalSuperadmin } })).toBe(true)
    expect(check({ req: { user: scopedSuperadmin } })).toBe(false)
  })

  it('TTL grant portal tidak bisa ditulis lewat REST/GraphQL', () => {
    const field = LegalPortalGrants.fields?.find(
      (candidate) => (candidate as FieldAccessLike)?.name === 'expiresAt',
    ) as FieldAccessLike | undefined

    expect(field?.access?.create?.({ req: {} })).toBe(false)
    expect(field?.access?.update?.({ req: {} })).toBe(false)
  })

  it('impersonasi scoped tidak membaca control plane', async () => {
    expect(superAdminOnly({ req: { user: normalSuperadmin } } as never)).toBe(true)
    expect(superAdminOnly({ req: { user: scopedSuperadmin } } as never)).toBe(false)

    for (const collection of [AuditLogs, ImpersonationSessions, Users]) {
      const read = accessFn(collection.access?.read)
      const admin = collection === Users ? accessFn(Users.access?.admin) : null

      expect(await read({ req: { user: normalSuperadmin } })).toBe(true)
      expect(await read({ req: { user: scopedSuperadmin } })).toBe(false)
      if (admin) {
        expect(await admin({ req: { user: scopedSuperadmin } })).toBe(false)
      }
    }
  })

  it('members ditolak untuk anonim bila tenant tidak bisa di-resolve', async () => {
    const read = accessFn(Members.access?.read)

    expect(await read({ req: { user: normalSuperadmin } })).toBe(true)
    expect(await read({ req: { user: scopedSuperadmin } })).toBe(true)

    // Hanya header tenant tanpa Host dikenal tidak boleh membuka data publik.
    expect(
      await read({
        req: {
          headers: new Headers({ 'payload-tenant': 'tenant-1' }),
          context: {},
          payload: { find: async () => ({ docs: [] }) },
        } as never,
      }),
    ).toBe(false)

    const hostReq = {
      headers: new Headers({ host: 'klien.example.test' }),
      context: {},
      payload: {
        find: async () => ({
          docs: [
            {
              id: 'tenant-1',
              status: 'active',
              enabledModules: ['web-builder'],
              customDomains: [{ domain: 'klien.example.test', verified: true }],
            },
          ],
        }),
      },
    } as never
    expect(await read({ req: hostReq })).toMatchObject({
      and: expect.arrayContaining([
        { tenant: { equals: 'tenant-1' } },
        { showOnWebsite: { equals: true } },
      ]),
    })
  })

  it('role platform member tidak memberi tenant atau grant otomatis', () => {
    const legacyMember = { id: 'legacy', role: 'member' }

    expect(getUserTenantIDs(legacyMember)).toEqual([])
    expect(getUserServiceGrants(legacyMember, 'web-builder')).toEqual([])
    expect(getUserServiceGrants(legacyMember, 'ecommerce-catalog')).toEqual([])
    expect(hasServiceRole(legacyMember, 'legal-cases', 'managing_partner')).toBe(false)

    // Web Builder/E-Commerce tidak punya peran staf yang bisa dipetakan.
    expect(getLegacyServiceRoleForRole('member', 'web-builder')).toBeNull()
    expect(getLegacyServiceRoleForRole('member', 'ecommerce-catalog')).toBeNull()
  })
})

describe('konfigurasi SSO', () => {
  const originalNextPublic = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID
  const originalClientID = process.env.OIDC_CLIENT_ID

  afterEach(() => {
    if (originalNextPublic === undefined) delete process.env.NEXT_PUBLIC_OIDC_CLIENT_ID
    else process.env.NEXT_PUBLIC_OIDC_CLIENT_ID = originalNextPublic
    if (originalClientID === undefined) delete process.env.OIDC_CLIENT_ID
    else process.env.OIDC_CLIENT_ID = originalClientID
  })

  it('membaca client ID dari dua nama env yang sama', () => {
    delete process.env.OIDC_CLIENT_ID
    process.env.NEXT_PUBLIC_OIDC_CLIENT_ID = 'client-publik'
    expect(getOIDCClientID()).toBe('client-publik')

    delete process.env.NEXT_PUBLIC_OIDC_CLIENT_ID
    process.env.OIDC_CLIENT_ID = 'client-server'
    expect(getOIDCClientID()).toBe('client-server')
  })

  it('adopsi privileged butuh opt-in terpisah', () => {
    const base = {
      ssoManaged: false,
      emailVerified: true,
      adoptExisting: true,
      adoptPrivileged: false,
    }

    expect(evaluateSSOAdoption({ ...base, adoptExisting: false })).toEqual({
      allowed: false,
      reason: 'disabled',
    })
    expect(evaluateSSOAdoption({ ...base, emailVerified: false })).toEqual({
      allowed: false,
      reason: 'unverified',
    })
    expect(evaluateSSOAdoption({ ...base, role: 'superadmin' })).toEqual({
      allowed: false,
      reason: 'privileged',
    })
    expect(
      evaluateSSOAdoption({ ...base, role: 'superadmin', adoptPrivileged: true }),
    ).toEqual({ allowed: true })
    expect(evaluateSSOAdoption({ ...base, role: 'member' })).toEqual({ allowed: true })
  })
})

describe('akses antarmuka job', () => {
  const originalCronSecret = process.env.CRON_SECRET

  afterEach(() => {
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET
    else process.env.CRON_SECRET = originalCronSecret
  })

  it('hanya superadmin penuh atau cron secret yang boleh mengontrol job', () => {
    delete process.env.CRON_SECRET

    expect(jobControlAccess({ req: { user: normalSuperadmin } })).toBe(true)
    expect(jobControlAccess({ req: { user: scopedSuperadmin } })).toBe(false)
    expect(jobControlAccess({ req: { user: { id: 'u2', role: 'member' } } })).toBe(false)

    process.env.CRON_SECRET = 'rahasia-cron'
    const authorized = {
      headers: new Headers({ authorization: 'Bearer rahasia-cron' }),
    }
    const unauthorized = {
      headers: new Headers({ authorization: 'Bearer salah' }),
    }

    expect(hasCronBearer(authorized)).toBe(true)
    expect(hasCronBearer(unauthorized)).toBe(false)
    expect(jobControlAccess({ req: authorized })).toBe(true)
    expect(jobControlAccess({ req: unauthorized })).toBe(false)
  })
})

describe('akses preview Web Builder', () => {
  const tenantOwner = {
    id: 'u2',
    role: 'member',
    tenants: [{ tenant: 'tenant-a', tenantRole: 'owner' }],
  }
  const plainMember = {
    id: 'u3',
    role: 'member',
    tenants: [{ tenant: 'tenant-a', tenantRole: 'member' }],
  }
  const scopedImpersonation = {
    id: 'u4',
    role: 'superadmin',
    tenants: [{ tenant: 'tenant-b', tenantRole: 'owner' }],
    __oplayImpersonationScopes: ['web-builder'],
  }
  const branchManager = {
    id: 'u5',
    role: 'member',
    tenants: [{ tenant: 'tenant-a', tenantRole: 'branch_manager', branch: 'branch-1' }],
  }

  it('hanya pengelola tenant yang boleh melihat draft', () => {
    expect(canPreviewWebBuilder(tenantOwner as never, 'tenant-a')).toBe(true)
    expect(canPreviewWebBuilder(tenantOwner as never, 'tenant-b')).toBe(false)
    expect(canPreviewWebBuilder(plainMember as never, 'tenant-a')).toBe(false)
    expect(canPreviewWebBuilder(null, 'tenant-a')).toBe(false)
  })

  it('pengelola cabang hanya preview cabangnya', () => {
    expect(canPreviewWebBuilder(branchManager as never, 'tenant-a', 'branch-1')).toBe(true)
    expect(canPreviewWebBuilder(branchManager as never, 'tenant-a', 'branch-2')).toBe(false)
    // Tanpa konteks cabang, wewenang cabang tidak boleh dianggap tenant-wide.
    expect(canPreviewWebBuilder(branchManager as never, 'tenant-a')).toBe(false)
  })

  it('impersonasi scoped hanya preview tenant sesinya', () => {
    expect(canPreviewWebBuilder(scopedImpersonation as never, 'tenant-b')).toBe(true)
    expect(canPreviewWebBuilder(scopedImpersonation as never, 'tenant-a')).toBe(false)
  })
})
