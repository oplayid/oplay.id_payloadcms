import { describe, expect, it } from 'vitest'

import { tenantContentScopeForUser, userHasTenantAccess } from '@/access'
import { Products } from '@/collections/ecommerce/Products'
import { Branches } from '@/collections/shared/Branches'
import { Members } from '@/collections/shared/Members'
import {
  canAssignMembershipRole,
  canAssignServiceGrant,
  getRequestEnabledModules,
  getTenantRole,
  getUserServiceGrants,
  isRequestTenantManager,
} from '@/access/legal/roles'
import { hasWhiteLabelFeature } from '@/lib/platform/entitlements'
import {
  legalOrganizationTypeForTenantCategory,
  TENANT_CATEGORIES,
  tenantEntityGroupFor,
} from '@/lib/platform/tenantKinds'
import {
  IMPERSONATION_HEADER,
  applyImpersonationToUser,
} from '@/lib/platform/impersonation'
import {
  IMPERSONATION_SCOPES_KEY,
  impersonationAllowsControlPlane,
} from '@/lib/platform/impersonationTokens'
import { buildMirrorRows } from '@/lib/platform/membershipMirror'
import { publicWebReadWhere } from '@/lib/platform/publicRead'

const TENANT = 'tenant-a'
const BRANCH = 'branch-a'

const superadmin = { role: 'superadmin', tenants: [] }
const owner = {
  role: 'member',
  tenants: [{ tenant: TENANT, tenantRole: 'owner' }],
}
const branchManager = {
  role: 'member',
  tenants: [{ tenant: TENANT, tenantRole: 'branch_manager', branch: BRANCH }],
}
const multiBranchTenant = { hasMultipleBranches: true, enabledModules: ['legal-cases'] }
const lawfirmTenant = {
  hasMultipleBranches: true,
  enabledModules: ['legal-cases'],
  legalOrganizationType: 'lawfirm',
}
const legalAidTenant = {
  hasMultipleBranches: true,
  enabledModules: ['legal-cases'],
  legalOrganizationType: 'legal-aid',
}

type NamedField = {
  name?: unknown
  access?: unknown
  fields?: unknown
  tabs?: unknown
}

function collectNamedFields(input: unknown): NamedField[] {
  if (!Array.isArray(input)) return []
  const fields: NamedField[] = []
  for (const entry of input) {
    if (!entry || typeof entry !== 'object') continue
    const field = entry as NamedField
    fields.push(field)
    fields.push(...collectNamedFields(field.fields))
    if (Array.isArray(field.tabs)) {
      for (const tab of field.tabs) {
        if (tab && typeof tab === 'object') {
          fields.push(...collectNamedFields((tab as NamedField).fields))
        }
      }
    }
  }
  return fields
}

function fieldReadAccess(field: NamedField | undefined): ((args: { req: unknown }) => unknown) | null {
  const access = field?.access
  if (!access || typeof access !== 'object') return null
  const read = (access as { read?: unknown }).read
  return typeof read === 'function'
    ? (read as (args: { req: unknown }) => unknown)
    : null
}

describe('SaaS schema helpers', () => {
  it('membatasi scope tenant untuk superadmin tanpa keanggotaan eksplisit', () => {
    expect(userHasTenantAccess(superadmin as never, TENANT)).toBe(false)
    expect(tenantContentScopeForUser(superadmin as never)).toBe(false)
    // Akses menulis struktur (control plane) berbeda dari akses data tenant.
    expect(isRequestTenantManager({ user: superadmin, headers: new Headers() })).toBe(true)

    expect(userHasTenantAccess(owner as never, TENANT)).toBe(true)
    expect(tenantContentScopeForUser(owner as never)).toEqual({ tenant: { in: [TENANT] } })
    expect(
      isRequestTenantManager({
        user: owner,
        headers: new Headers({ 'payload-tenant': TENANT }),
      }),
    ).toBe(true)
  })

  it('menegaskan hierarki keanggotaan tenant', () => {
    expect(
      canAssignMembershipRole(superadmin, {
        tenantID: TENANT,
        tenantRole: 'owner',
        tenantInfo: multiBranchTenant,
      }),
    ).toBe(true)
    expect(
      canAssignMembershipRole(owner, {
        tenantID: TENANT,
        tenantRole: 'branch_manager',
        branchID: BRANCH,
        tenantInfo: multiBranchTenant,
      }),
    ).toBe(true)
    expect(
      canAssignMembershipRole(branchManager, {
        tenantID: TENANT,
        tenantRole: 'branch_manager',
        branchID: BRANCH,
        tenantInfo: multiBranchTenant,
      }),
    ).toBe(false)
    expect(
      canAssignMembershipRole(branchManager, {
        tenantID: TENANT,
        tenantRole: 'member',
        branchID: BRANCH,
        tenantInfo: multiBranchTenant,
      }),
    ).toBe(true)
    expect(
      canAssignMembershipRole(branchManager, {
        tenantID: TENANT,
        tenantRole: 'member',
        branchID: 'branch-b',
        tenantInfo: multiBranchTenant,
      }),
    ).toBe(false)
    expect(
      canAssignMembershipRole(owner, {
        tenantID: TENANT,
        tenantRole: 'branch_manager',
        branchID: BRANCH,
        tenantInfo: { ...multiBranchTenant, hasMultipleBranches: false },
      }),
    ).toBe(false)
  })

  it('memvalidasi grant layanan terhadap kategori dan cabang', () => {
    expect(
      canAssignServiceGrant(superadmin, {
        tenantID: TENANT,
        module: 'legal-cases',
        role: 'senior_associate',
        scope: 'tenant',
        tenantInfo: lawfirmTenant,
      }),
    ).toEqual({ ok: true })
    expect(
      canAssignServiceGrant(superadmin, {
        tenantID: TENANT,
        module: 'legal-cases',
        role: 'pengacara_publik',
        scope: 'tenant',
        tenantInfo: lawfirmTenant,
      }).ok,
    ).toBe(false)
    expect(
      canAssignServiceGrant(superadmin, {
        tenantID: TENANT,
        module: 'legal-cases',
        role: 'managing_partner',
        scope: 'tenant',
        tenantInfo: lawfirmTenant,
      }).ok,
    ).toBe(false)
    expect(
      canAssignServiceGrant(branchManager, {
        tenantID: TENANT,
        module: 'legal-cases',
        role: 'paralegal',
        scope: 'branch',
        branchID: BRANCH,
        tenantInfo: legalAidTenant,
      }),
    ).toEqual({ ok: true })
    expect(
      canAssignServiceGrant(branchManager, {
        tenantID: TENANT,
        module: 'legal-cases',
        role: 'paralegal',
        scope: 'branch',
        branchID: 'branch-b',
        tenantInfo: legalAidTenant,
      }).ok,
    ).toBe(false)
  })

  it('membangun mirror users.tenants tanpa role padanan manager', () => {
    const rows = buildMirrorRows(
      [
        {
          user: 'user-1',
          tenant: TENANT,
          tenantRole: 'owner',
          status: 'active',
        },
        {
          user: 'user-1',
          tenant: TENANT,
          tenantRole: 'member',
          status: 'active',
        },
      ],
      [
        {
          user: 'user-1',
          tenant: TENANT,
          module: 'legal-cases',
          role: 'pengacara_publik',
          scope: 'tenant',
          status: 'active',
        },
        {
          user: 'user-1',
          tenant: TENANT,
          module: 'web-builder',
          role: 'editor',
          scope: 'tenant',
          status: 'active',
        },
      ],
    )

    expect(rows).toHaveLength(2)
    const ownerRow = rows.find((row) => row.tenantRole === 'owner')
    const memberRow = rows.find((row) => row.tenantRole === 'member')
    expect(ownerRow?.legalServiceRole).toBe('none')
    expect(memberRow?.legalServiceRole).toBe('pengacara_publik')
    // Grant Web lama tidak lagi ditulis ke proyeksi `users.tenants[]`.
    expect(ownerRow).not.toHaveProperty('webServiceRole')
    expect(memberRow).not.toHaveProperty('webServiceRole')
    expect(memberRow).not.toHaveProperty('catalogServiceRole')
  })

  it('menyuntik keanggotaan impersonasi dan membatasi scopes layanan', async () => {
    const tenant = {
      id: TENANT,
      status: 'active',
      enabledModules: ['web-builder', 'legal-cases'],
    }
    let findWhere: unknown = null
    const payload = {
      find: async (args: { where?: unknown }) => {
        findWhere = args.where
        return {
          docs: [{ tenant: TENANT, status: 'active', scopes: ['web-builder'] }],
        }
      },
      findByID: async () => tenant,
    }
    const req = {
      user: { id: 'actor-1', role: 'superadmin' },
      headers: new Headers({ [IMPERSONATION_HEADER]: 'session-token' }),
      context: {},
      payload,
    } as never

    const user = { id: 'actor-1', role: 'superadmin', tenants: [] }
    const hydrated = await applyImpersonationToUser(user, req)

    expect(JSON.stringify(findWhere)).toContain('actor-1')
    expect(hydrated.tenants).toEqual([{ tenant: TENANT, tenantRole: 'owner' }])
    expect(getTenantRole(hydrated, TENANT)).toBe('owner')
    expect(getTenantRole(user, TENANT)).toBeNull()
    expect(getUserServiceGrants(hydrated, 'web-builder', TENANT)).toHaveLength(1)
    expect(getUserServiceGrants(hydrated, 'legal-cases', TENANT)).toEqual([])
    expect(impersonationAllowsControlPlane(user)).toBe(true)
    expect(impersonationAllowsControlPlane(hydrated)).toBe(false)
    expect(
      impersonationAllowsControlPlane({
        ...hydrated,
        [IMPERSONATION_SCOPES_KEY]: ['platform'],
      }),
    ).toBe(true)

    const scopedReq = {
      user: hydrated,
      headers: new Headers({ [IMPERSONATION_HEADER]: 'session-token' }),
      context: {},
      payload,
    } as never
    expect(await getRequestEnabledModules(scopedReq)).toEqual(['web-builder'])
  })

  it('membuka baca anonim hanya untuk Web Builder published', async () => {
    const tenant = {
      id: TENANT,
      status: 'active',
      enabledModules: ['web-builder'],
      customDomains: [{ domain: 'klien.example.test', verified: true }],
    }
    const makeReq = (doc: unknown, host: string | null = 'klien.example.test') =>
      ({
        user: null,
        context: {},
        headers: new Headers(host ? { host } : {}),
        payload: {
          find: async () => ({ docs: [doc] }),
          findByID: async () => doc,
        },
      }) as never

    const req = makeReq(tenant)
    const expected = {
      and: [{ tenant: { equals: TENANT } }, { _status: { equals: 'published' } }],
    }
    expect(await publicWebReadWhere(req, 'pages')).toEqual(expected)
    expect(await publicWebReadWhere(req, 'posts')).toEqual(expected)
    expect(await publicWebReadWhere(req, 'members')).toEqual({
      and: [
        { tenant: { equals: TENANT } },
        { _status: { equals: 'published' } },
        { showOnWebsite: { equals: true } },
      ],
    })
    expect(await publicWebReadWhere(req, 'guests')).toBe(false)
    // Acara undangan memuat data tamu/rekening; hanya lewat kunci undangan.
    expect(await publicWebReadWhere(req, 'events')).toBe(false)
    expect(await publicWebReadWhere(req, 'matters')).toBe(false)

    expect(
      await publicWebReadWhere(
        makeReq({ ...tenant, enabledModules: [] }),
        'pages',
      ),
    ).toBe(false)

    // Header `payload-tenant` tidak boleh memilih tenant untuk pembaca anonim.
    const headerOnlyReq = {
      user: null,
      context: {},
      headers: new Headers({ 'payload-tenant': TENANT }),
      payload: {
        find: async () => ({ docs: [] }),
        findByID: async () => tenant,
      },
    } as never
    expect(await publicWebReadWhere(headerOnlyReq, 'pages')).toBe(false)

    const spoofedReq = {
      user: null,
      context: {},
      headers: new Headers({
        host: 'klien.example.test',
        'payload-tenant': 'tenant-lain',
      }),
      payload: { find: async () => ({ docs: [tenant] }) },
    } as never
    expect(await publicWebReadWhere(spoofedReq, 'pages')).toEqual(expected)
  })

  it('menyembunyikan data pribadi anggota dari pembaca anonim', async () => {
    const fields = collectNamedFields(Members.fields)
    for (const name of ['email', 'phone', 'address']) {
      const field = fields.find((candidate) => candidate.name === name)
      expect(field, `field ${name} harus ada`).toBeDefined()
      const read = fieldReadAccess(field)
      expect(read, `field ${name} harus punya access.read`).not.toBeNull()
      expect(await read?.({ req: { user: null } })).toBe(false)
      expect(await read?.({ req: { user: { id: 'user-a' } } })).toBe(true)
    }
  })

  it('membatasi REST publik untuk produk dan cabang yang tidak ditampilkan', async () => {
    const publicWhere = { showOnWebsite: { equals: true } }
    const makeReq = (user: unknown) =>
      ({
        user,
        context: {},
        headers: new Headers({ host: 'klien.example.test' }),
        payload: {
          find: async () => ({
            docs: [
              {
                id: TENANT,
                status: 'active',
                enabledModules: ['web-builder'],
                customDomains: [{ domain: 'klien.example.test', verified: true }],
              },
            ],
          }),
        },
      }) as never
    const readWhere = async (config: typeof Products | typeof Branches, req: never) => {
      const read = (config.access as { read?: unknown })?.read
      expect(typeof read).toBe('function')
      return (read as (args: { req: never }) => unknown)({ req })
    }

    expect(await readWhere(Products, makeReq(null))).toEqual(publicWhere)
    expect(await readWhere(Branches, makeReq(null))).toEqual({
      and: [{ tenant: { equals: TENANT } }, publicWhere],
    })
    // Tanpa Host yang dikenal, cabang anonim ditolak.
    expect(
      await readWhere(
        Branches,
        {
          user: null,
          context: {},
          headers: new Headers({ 'payload-tenant': TENANT }),
          payload: { find: async () => ({ docs: [] }) },
        } as never,
      ),
    ).toBe(false)
    expect(await readWhere(Products, makeReq({ id: 'user-a' }))).toBe(true)
    expect(await readWhere(Branches, makeReq({ id: 'user-a' }))).toBe(true)
  })

  it('mengklasifikasikan tenant SaaS white-label dan dogfooding', () => {
    expect(TENANT_CATEGORIES.map((entry) => entry.value)).toEqual([
      'platform',
      'law-firm',
      'obh-nonprofit',
      'umkm-catalog',
      'company-profile',
    ])
    expect(tenantEntityGroupFor('platform')).toBe('platform')
    expect(tenantEntityGroupFor('law-firm')).toBe('legal-entity')
    expect(tenantEntityGroupFor('obh-nonprofit')).toBe('legal-entity')
    expect(tenantEntityGroupFor('umkm-catalog')).toBe('business-entity')
    expect(tenantEntityGroupFor('company-profile')).toBe('business-entity')
    expect(legalOrganizationTypeForTenantCategory('law-firm')).toBe('lawfirm')
    expect(legalOrganizationTypeForTenantCategory('obh-nonprofit')).toBe('legal-aid')
    expect(legalOrganizationTypeForTenantCategory('company-profile')).toBeNull()
  })

  it('menghormati entitlement white-label dengan fallback aman untuk data lama', () => {
    expect(hasWhiteLabelFeature({}, 'customDomain')).toBe(true)
    expect(
      hasWhiteLabelFeature(
        { entitlements: { whiteLabelFeatures: { customDomain: false } } },
        'customDomain',
      ),
    ).toBe(false)
    expect(
      hasWhiteLabelFeature(
        { entitlements: { whiteLabelFeatures: { customDomain: false } } },
        'hidePlatformCredit',
      ),
    ).toBe(true)
  })
})
