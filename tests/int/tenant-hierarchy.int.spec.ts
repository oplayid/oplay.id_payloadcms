import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/webbuilder/site', () => ({
  RESERVED_SLUGS: new Set(['admin', 'api', 'dashboard', 'portal']),
  TENANT_SLUG_REGEX: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  isReservedPlatformHost: () => false,
  isValidTenantSlug: (value: unknown) => /^[a-z0-9-]+$/.test(String(value)),
  slugifyTenantName: (value: unknown) => String(value).toLowerCase(),
}))

import { terapkanBatasLayanan } from '@/access/serviceScope'
import { Tenants } from '@/collections/shared/Tenants'
import { getChildTenantOverview } from '@/lib/dashboard/childTenants'
import {
  backfillTenantHierarchy,
  getTenantDescendantIDs,
  tenantHierarchyReadWhere,
} from '@/lib/platform/tenantHierarchy'

type TenantRow = {
  id: string
  parent?: string | null
  ancestorIDs?: string[]
  name?: string
  slug?: string
  status?: string
  workspaceCategory?: string
  isRootPlatform?: boolean
  type?: string
}

const rows: TenantRow[] = [
  {
    id: 'root',
    parent: null,
    ancestorIDs: [],
    name: 'Penyedia SaaS',
    slug: 'platform',
    status: 'active',
    workspaceCategory: 'platform',
    isRootPlatform: true,
    type: 'platform',
  },
  {
    id: 'child-a',
    parent: 'root',
    ancestorIDs: ['root'],
    name: 'Firma A',
    slug: 'firma-a',
    status: 'active',
    workspaceCategory: 'law-firm',
  },
  {
    id: 'grandchild',
    parent: 'child-a',
    ancestorIDs: ['root', 'child-a'],
    name: 'LBH A',
    slug: 'lbh-a',
    status: 'active',
    workspaceCategory: 'obh-nonprofit',
  },
  {
    id: 'child-b',
    parent: 'root',
    ancestorIDs: ['root'],
    name: 'UMKM B',
    slug: 'umkm-b',
    status: 'suspended',
    workspaceCategory: 'umkm-catalog',
  },
]

function fakeFind({ collection, where }: { collection: string; where?: any }) {
  if (collection === 'pages') return { docs: [] }
  if (where?.or) return { docs: rows.filter((row) => row.isRootPlatform) }
  if (where?.parent?.in) {
    return { docs: rows.filter((row) => where.parent.in.includes(row.parent)) }
  }
  if (where?.parent?.equals !== undefined) {
    return { docs: rows.filter((row) => row.parent === where.parent.equals) }
  }
  if (where?.id?.in) {
    return { docs: rows.filter((row) => where.id.in.includes(row.id)) }
  }
  if (where?.slug?.equals) {
    return { docs: rows.filter((row) => row.slug === where.slug.equals) }
  }
  return { docs: rows }
}

const payload = {
  find: fakeFind,
  findByID: async ({ id }: { id: string }) => rows.find((row) => row.id === id) ?? null,
  count: async ({ collection }: { collection: string }) => ({
    totalDocs: collection === 'matters' ? 3 : collection === 'products' ? 2 : 1,
  }),
  logger: { warn: vi.fn(), error: vi.fn() },
}

const rootOwner = {
  id: 'user-1',
  role: 'member',
  tenants: [{ tenant: 'root', tenantRole: 'owner' }],
}

const childMember = {
  id: 'user-2',
  role: 'member',
  tenants: [{ tenant: 'child-a', tenantRole: 'member' }],
}

function fakeReq(user: unknown, tenant?: string): PayloadRequest {
  return {
    user,
    payload,
    context: {},
    headers: new Headers(tenant ? { 'payload-tenant': tenant } : undefined),
  } as unknown as PayloadRequest
}

type HookArgs = {
  data: Record<string, unknown>
  originalDoc?: Record<string, unknown> | null
  operation: 'create' | 'update'
  req: PayloadRequest
  context: Record<string, unknown>
}

describe('hierarki tenant', () => {
  it('menemukan seluruh descendant tenant induk', async () => {
    const ids = await getTenantDescendantIDs({
      payload: payload as never,
      rootIDs: ['root'],
    })
    expect(ids).toEqual(['child-a', 'child-b', 'grandchild'])
  })

  it('owner induk melihat metadata child, anggota child tidak melihat sibling', async () => {
    const parentScope = await tenantHierarchyReadWhere({
      user: rootOwner as never,
      payload: payload as never,
      req: fakeReq(rootOwner),
    })
    expect(parentScope).toEqual({ id: { in: ['root', 'child-a', 'child-b', 'grandchild'] } })

    const memberScope = await tenantHierarchyReadWhere({
      user: childMember as never,
      payload: payload as never,
      req: fakeReq(childMember),
    })
    expect(memberScope).toEqual({ id: { in: ['child-a'] } })
  })

  it('impersonasi scoped hanya melihat tenant sesi dan turunannya', async () => {
    const scoped = {
      id: 'user-impersonation',
      role: 'superadmin',
      tenants: [{ tenant: 'child-a', tenantRole: 'owner' }],
      __oplayImpersonationScopes: ['legal-cases'],
    }
    const scope = await tenantHierarchyReadWhere({
      user: scoped as never,
      payload: payload as never,
      req: fakeReq(scoped),
    })
    expect(scope).toEqual({ id: { in: ['child-a', 'grandchild'] } })
  })

  it('hierarki tidak memberi akses dokumen layanan child', async () => {
    const result = await terapkanBatasLayanan({
      req: fakeReq(rootOwner, 'child-a'),
      module: 'legal-cases',
      accessKey: 'read',
      accessResult: true,
    })
    expect(result).toBe(false)
  })

  it('tenant baru tanpa induk eksplisit menjadi child tenant platform', async () => {
    const hook = Tenants.hooks?.beforeValidate?.[0] as unknown as (args: any) => Promise<any>
    expect(hook).toBeTypeOf('function')

    const result = await hook({
      data: { name: 'Klien Baru', slug: 'klien-baru', workspaceCategory: 'company-profile' },
      originalDoc: undefined,
      operation: 'create',
      req: fakeReq(rootOwner),
      context: {},
    })

    expect(result.parent).toBe('root')
    expect(result.ancestorIDs).toEqual(['root'])
  })

  it('field parent yang disuntik undefined tidak dianggap induk eksplisit', async () => {
    const hook = Tenants.hooks?.beforeValidate?.[0] as unknown as (args: any) => Promise<any>

    const result = await hook({
      data: { parent: undefined, name: 'Klien Baru', slug: 'klien-baru' },
      originalDoc: undefined,
      operation: 'create',
      req: fakeReq(rootOwner),
      context: {},
    })

    expect(result.parent).toBe('root')
    expect(result.ancestorIDs).toEqual(['root'])
  })

  it('tenant klien tidak boleh dibuat sebagai child tenant lain', async () => {
    const hook = Tenants.hooks?.beforeValidate?.[0] as unknown as (
      args: HookArgs,
    ) => Promise<Record<string, unknown>>

    await expect(
      hook({
        data: { parent: 'child-a', name: 'Tenant Tengah', slug: 'tenant-tengah' },
        originalDoc: undefined,
        operation: 'create',
        req: fakeReq(rootOwner),
        context: {},
      }),
    ).rejects.toThrow(/child tenant langsung/)
  })

  it('root platform tidak bisa dihapus', async () => {
    const canDelete = Tenants.access?.delete as unknown as (args: {
      req: PayloadRequest
      id: string
    }) => Promise<boolean>
    const superadmin = { id: 'user-9', role: 'superadmin', tenants: [] }

    await expect(canDelete({ req: fakeReq(superadmin), id: 'root' })).resolves.toBe(false)
    await expect(canDelete({ req: fakeReq(superadmin), id: 'child-a' })).resolves.toBe(true)
  })

  it('menolak induk yang merupakan descendant tenant itu sendiri', async () => {
    const hook = Tenants.hooks?.beforeValidate?.[0] as unknown as (args: any) => Promise<any>

    await expect(
      hook({
        data: { parent: 'grandchild', slug: 'firma-a' },
        originalDoc: rows.find((row) => row.id === 'child-a'),
        operation: 'update',
        req: fakeReq(rootOwner),
        context: {},
      }),
    ).rejects.toThrow(/Induk tenant tidak boleh berada di bawah tenant itu sendiri/)
  })

  it('ringkasan child hanya berisi agregat untuk owner induk', async () => {
    const overview = await getChildTenantOverview({
      payload: payload as never,
      user: rootOwner as never,
      context: {
        tenantID: 'root',
        branchID: null,
        blocked: false,
        locale: 'id',
        req: { headers: new Headers() },
      } as never,
    })

    expect(overview.available).toBe(true)
    expect(overview.total).toBe(3)
    expect(overview.items[0]).toMatchObject({
      id: 'child-a',
      activeMatters: 3,
      products: 2,
      pages: 1,
    })
    expect(overview.items[0]).not.toHaveProperty('docs')

    const memberOverview = await getChildTenantOverview({
      payload: payload as never,
      user: childMember as never,
      context: {
        tenantID: 'child-a',
        branchID: null,
        blocked: false,
        locale: 'id',
        req: { headers: new Headers() },
      } as never,
    })
    expect(memberOverview.available).toBe(false)

    const limitedSuperadmin = {
      id: 'user-3',
      role: 'superadmin',
      tenants: [],
      __oplayImpersonationScopes: ['web-builder'],
    }
    const limitedOverview = await getChildTenantOverview({
      payload: payload as never,
      user: limitedSuperadmin as never,
      context: {
        tenantID: 'root',
        branchID: null,
        blocked: false,
        locale: 'id',
        req: { headers: new Headers() },
      } as never,
    })
    expect(limitedOverview.available).toBe(false)
  })

  it('backfill hierarki idempoten dan menjadikan root sebagai akar', async () => {
    const legacy: TenantRow[] = [
      { id: 'root', name: 'Penyedia SaaS', slug: 'platform', status: 'active', isRootPlatform: true, type: 'platform' },
      { id: 'legacy-a', parent: undefined, name: 'Klien A', slug: 'klien-a', status: 'active' },
      { id: 'legacy-b', parent: 'legacy-a', name: 'Klien B', slug: 'klien-b', status: 'active' },
    ]

    const legacyPayload = {
      find: async ({ where }: { where?: any }) => {
        if (where?.or) return { docs: legacy.filter((row) => row.isRootPlatform) }
        if (where?.parent?.in) {
          return { docs: legacy.filter((row) => row.parent && where.parent.in.includes(row.parent)) }
        }
        return { docs: legacy }
      },
      findByID: async ({ id }: { id: string }) => legacy.find((row) => row.id === id) ?? null,
      update: async ({ id, data }: { id: string; data: Partial<TenantRow> }) => {
        const row = legacy.find((item) => item.id === id)
        if (row) Object.assign(row, data)
        return row
      },
      logger: { warn: vi.fn(), error: vi.fn() },
    }

    expect(await backfillTenantHierarchy(legacyPayload as never)).toBe(3)
    expect(legacy.find((row) => row.id === 'root')).toMatchObject({ parent: null, ancestorIDs: [] })
    expect(legacy.find((row) => row.id === 'legacy-a')).toMatchObject({
      parent: 'root',
      ancestorIDs: ['root'],
    })
    expect(legacy.find((row) => row.id === 'legacy-b')).toMatchObject({
      parent: 'legacy-a',
      ancestorIDs: ['root', 'legacy-a'],
    })

    expect(await backfillTenantHierarchy(legacyPayload as never)).toBe(0)
  })
})
