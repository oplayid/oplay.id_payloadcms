import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/webbuilder/site', () => ({
  RESERVED_SLUGS: ['admin', 'api', 'dashboard', 'portal'],
  TENANT_SLUG_REGEX: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  isReservedPlatformHost: () => false,
  isValidTenantSlug: (value: unknown) => /^[a-z0-9-]+$/.test(String(value)),
  slugifyTenantName: (value: unknown) => String(value).toLowerCase(),
}))

import { Tenants } from '@/collections/shared/Tenants'

/**
 * Hook plugin multi-tenant tetap menjalankan validasi field walaupun
 * `overrideAccess: true`. Tes ini memastikan req internal benar-benar tanpa
 * user sehingga tenant baru yang belum ada di anggota superadmin tetap
 * mendapat cabang "Kantor Pusat".
 */
describe('cabang default tenant', () => {
  it('dibuat lewat req internal tanpa user walaupun pembuatnya superadmin', async () => {
    const hook = Tenants.hooks?.afterChange?.[0] as unknown as (args: any) => Promise<void>
    expect(hook).toBeTypeOf('function')

    const created: Array<{ collection: string; data: Record<string, unknown> }> = []
    const error = vi.fn()
    const payload = {
      find: async ({ req }: { req?: any }) => {
        if (req?.user) throw new Error('The following field is invalid: tenant')
        return { docs: [] }
      },
      create: async ({
        collection,
        data,
        req,
      }: {
        collection: string
        data: Record<string, unknown>
        req?: any
      }) => {
        if (req?.user) throw new Error('The following field is invalid: tenant')
        created.push({ collection, data })
        return { id: 'branch-1', ...data }
      },
      logger: { error },
    }

    const req = {
      user: {
        id: 'superadmin-1',
        role: 'superadmin',
        tenants: [{ tenant: 'tenant-lama', tenantRole: 'member' }],
      },
      headers: new Headers({ 'payload-tenant': 'tenant-lama' }),
      payload,
      payloadAPI: 'local',
      context: { skipAuditLog: true },
    }

    await hook({
      collection: Tenants,
      context: req.context,
      doc: { id: 'tenant-baru', slug: 'tenant-baru' },
      operation: 'create',
      previousDoc: undefined,
      req,
    })

    expect(error).not.toHaveBeenCalled()
    expect(created).toEqual([
      {
        collection: 'branches',
        data: {
          tenant: 'tenant-baru',
          name: 'Kantor Pusat',
          slug: 'kantor-pusat',
          isMainBranch: true,
        },
      },
    ])
  })
})
