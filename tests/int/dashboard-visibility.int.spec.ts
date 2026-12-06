import { describe, expect, it } from 'vitest'

import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  assignableServiceRoles,
  assignableServiceScopes,
  canAssignTenantAccess,
  canSwitchBranch,
  canSwitchTenant,
  getAssignableTenantRoles,
  getServiceAccessibleBranchIDs,
  getUserAccessibleBranchIDs,
  getUserServiceRole,
  hasDuplicateServiceAssignments,
  hasManagerServiceRoleForTenant,
  hasRequestServiceRole,
  hasServiceRoleForTenant,
  getTenantRole,
  isBranchManager,
  isRequestLegalAssignment,
  isRequestLegalIntern,
  isRequestServiceModuleEnabled,
  isSuperAdmin,
  type TenantAccessEntry,
} from '@/access/legal/roles'
import type { DashboardTenantContext } from '@/lib/dashboardCrud'
import {
  buildDashboardData,
  collectDashboardRelationNames,
  deriveFormFields,
  scopeWhere,
} from '@/lib/dashboardCrud'
import { getVisibleNavGroups } from '@/lib/legal/dashboard'
import { IMPERSONATION_SCOPES_KEY } from '@/lib/platform/impersonationTokens'
import {
  canCreate,
  canDelete,
  canEdit,
  isSlugVisible,
} from '@/app/(dashboard)/dashboard/unified-collection-meta'

const TENANT = 'tenant-a'

function groupLabels(groups: ReturnType<typeof getVisibleNavGroups>): string[] {
  return groups.map((group) => group.label)
}

function itemHrefs(groups: ReturnType<typeof getVisibleNavGroups>): string[] {
  return groups.flatMap((group) => group.items.map((item) => item.href))
}

function memberWith(entry: Partial<TenantAccessEntry> = {}) {
  return {
    role: 'member',
    tenants: [
      {
        tenant: TENANT,
        tenantRole: 'member',
        legalServiceRole: 'none',
        legalServiceScope: 'tenant',
        ...entry,
      },
    ],
  }
}

function owner() {
  return { role: 'member', tenants: [{ tenant: TENANT, tenantRole: 'owner' }] }
}

function branchManager(branch = 'branch-a') {
  return {
    role: 'member',
    tenants: [{ tenant: TENANT, tenantRole: 'branch_manager', branch }],
  }
}

function context(branchID: string | null = null): DashboardTenantContext {
  return {
    tenantID: TENANT,
    branchID,
    blocked: false,
    locale: 'id',
    req: {},
    timeZone: 'Asia/Jakarta',
  }
}

describe('unified dashboard hierarchy', () => {
  it('keeps control-plane navigation separate from tenant service modules', () => {
    const superadmin = { role: 'superadmin' }
    const groups = getVisibleNavGroups([], superadmin, TENANT)

    expect(isSuperAdmin(superadmin)).toBe(true)
    expect(groupLabels(groups)).toEqual(
      expect.arrayContaining(['Platform', 'Pengaturan']),
    )
    expect(groupLabels(groups)).not.toContain('Web Builder')
    expect(groupLabels(groups)).not.toContain('Legal Management')
    expect(groupLabels(groups)).not.toContain('E-Commerce Katalog')
    expect(itemHrefs(groups)).toEqual(
      expect.arrayContaining([
        '/dashboard/collections/tenants',
        '/dashboard/collections/templates',
        '/dashboard/collections/themes',
        '/dashboard/collections/users',
      ]),
    )
    expect(itemHrefs(groups)).not.toContain('/dashboard/collections/pages')
    expect(itemHrefs(groups)).not.toContain('/dashboard/collections/matters')
    expect(itemHrefs(groups)).not.toContain('/dashboard/collections/products')

    expect(isSlugVisible('catalog-inquiries', [], superadmin, TENANT)).toBe(false)
    expect(isSlugVisible('users', [], superadmin, TENANT)).toBe(true)
    expect(canEdit('tenants', superadmin, TENANT)).toBe(true)
    expect(isSlugVisible('themes', [], superadmin, TENANT)).toBe(true)
    expect(isSlugVisible('templates', [], superadmin, TENANT)).toBe(true)
    expect(isSlugVisible('redirects', [], superadmin, TENANT)).toBe(false)

    // Keanggotaan owner eksplisit membuat superadmin tunduk pada modul tenant
    // yang sama seperti manager utama biasa.
    const platformOwner = {
      role: 'superadmin',
      tenants: [{ tenant: TENANT, tenantRole: 'owner' }],
    }
    const allModules = ['web-builder', 'legal-cases', 'ecommerce-catalog']
    expect(groupLabels(getVisibleNavGroups(allModules, platformOwner, TENANT))).toEqual(
      expect.arrayContaining(['Web Builder', 'Legal Management', 'E-Commerce Katalog']),
    )
    expect(isSlugVisible('catalog-inquiries', allModules, platformOwner, TENANT)).toBe(true)
    expect(isSlugVisible('matters', allModules, platformOwner, TENANT)).toBe(true)
    expect(isSlugVisible('redirects', ['web-builder'], platformOwner, TENANT)).toBe(true)
  })

  it('keeps scoped impersonation out of shared control-plane writes', () => {
    const scoped = (scopes: string[]) => ({
      role: 'superadmin',
      tenants: [{ tenant: TENANT, tenantRole: 'owner' }],
      [IMPERSONATION_SCOPES_KEY]: scopes,
    })
    const legalScope = scoped(['legal-cases'])
    const webScope = scoped(['web-builder'])
    const modules = ['web-builder', 'legal-cases']

    expect(isSlugVisible('redirects', modules, legalScope, TENANT)).toBe(false)
    expect(isSlugVisible('redirects', modules, webScope, TENANT)).toBe(true)
    expect(canCreate('redirects', legalScope, TENANT)).toBe(false)
    expect(canCreate('users', legalScope, TENANT)).toBe(false)
    expect(canEdit('tenants', legalScope, TENANT)).toBe(false)
    expect(canEdit('members', legalScope, TENANT)).toBe(false)
    expect(canDelete('branches', legalScope, TENANT)).toBe(false)
    expect(canEdit('media', legalScope, TENANT)).toBe(false)
    expect(canCreate('pages', legalScope, TENANT)).toBe(false)
    expect(canCreate('matters', legalScope, TENANT)).toBe(true)

    expect(canCreate('pages', webScope, TENANT)).toBe(true)
    expect(canEdit('members', webScope, TENANT)).toBe(false)
    expect(canEdit('branches', webScope, TENANT)).toBe(false)
    expect(canCreate('media', webScope, TENANT)).toBe(false)
    expect(canEdit('redirects', webScope, TENANT)).toBe(false)
  })

  it('keeps module gating for tenant roles', () => {
    const tenantOwner = owner()
    const groups = getVisibleNavGroups(['web-builder'], tenantOwner, TENANT)

    expect(groupLabels(groups)).toContain('Web Builder')
    expect(groupLabels(groups)).not.toContain('Legal Management')
    expect(groupLabels(groups)).not.toContain('E-Commerce Katalog')
    expect(isSlugVisible('pages', ['web-builder'], tenantOwner, TENANT)).toBe(true)
    expect(isSlugVisible('pages', ['legal-cases'], tenantOwner, TENANT)).toBe(false)

    // Anggota biasa tidak mendapat menu Web Builder hanya karena modul aktif.
    expect(groupLabels(getVisibleNavGroups(['web-builder'], memberWith(), TENANT))).not.toContain(
      'Web Builder',
    )
  })

  it('gives both managed modules to tenant owners, not to plain members', () => {
    const tenantOwner = owner()
    expect(canCreate('pages', tenantOwner, TENANT)).toBe(true)
    expect(isSlugVisible('pages', ['web-builder'], tenantOwner, TENANT)).toBe(true)
    expect(canCreate('products', tenantOwner, TENANT)).toBe(true)
    expect(isSlugVisible('catalog-inquiries', ['ecommerce-catalog'], tenantOwner, TENANT)).toBe(true)

    const member = memberWith()
    expect(canCreate('pages', member, TENANT)).toBe(false)
    expect(isSlugVisible('pages', ['web-builder'], member, TENANT)).toBe(false)
    expect(canCreate('products', member, TENANT)).toBe(false)
    expect(isSlugVisible('products', ['ecommerce-catalog'], member, TENANT)).toBe(false)
    expect(hasManagerServiceRoleForTenant(member, 'web-builder', TENANT)).toBe(false)
    expect(hasManagerServiceRoleForTenant(member, 'ecommerce-catalog', TENANT)).toBe(false)
  })

  it('derives managed-module access from owner and branch-manager membership', () => {
    const tenantOwner = owner()
    expect(getUserServiceRole(tenantOwner, 'web-builder', TENANT)).toBe('owner')
    expect(getUserServiceRole(tenantOwner, 'legal-cases', TENANT)).toBe('managing_partner')
    expect(getUserServiceRole(tenantOwner, 'ecommerce-catalog', TENANT)).toBe('owner')
    expect(getUserAccessibleBranchIDs(tenantOwner, TENANT)).toBeNull()

    const manager = branchManager('branch-a')
    expect(isBranchManager(manager, TENANT, 'branch-a')).toBe(true)
    expect(isBranchManager(manager, TENANT, 'branch-b')).toBe(false)
    expect(getUserServiceRole(manager, 'web-builder', TENANT, 'branch-a')).toBe('branch_manager')
    expect(getUserServiceRole(manager, 'ecommerce-catalog', TENANT, 'branch-a')).toBe(
      'branch_manager',
    )
    expect(getUserServiceRole(manager, 'web-builder', TENANT, 'branch-b')).toBeNull()
    expect(hasManagerServiceRoleForTenant(manager, 'web-builder', TENANT, 'branch-a')).toBe(true)
    expect(hasManagerServiceRoleForTenant(manager, 'web-builder', TENANT, 'branch-b')).toBe(false)
    expect(hasServiceRoleForTenant(manager, 'legal-cases', ['managing_partner'], TENANT, 'branch-b')).toBe(false)
    expect(getUserAccessibleBranchIDs(manager, TENANT)).toEqual(['branch-a'])
  })

  it('limits global assets to superadmin and tenant config to owner', () => {
    const tenantOwner = owner()
    expect(isSlugVisible('themes', ['web-builder'], tenantOwner, TENANT)).toBe(false)
    expect(isSlugVisible('templates', ['web-builder'], tenantOwner, TENANT)).toBe(false)
    expect(isSlugVisible('redirects', ['web-builder'], tenantOwner, TENANT)).toBe(true)
    expect(isSlugVisible('tenants', ['web-builder'], tenantOwner, TENANT)).toBe(true)
    expect(canEdit('tenants', tenantOwner, TENANT)).toBe(true)

    const branch = branchManager()
    expect(isSlugVisible('redirects', ['web-builder'], branch, TENANT, 'branch-a')).toBe(false)
    expect(isSlugVisible('tenants', ['web-builder'], branch, TENANT, 'branch-a')).toBe(false)

    const member = memberWith()
    expect(isSlugVisible('redirects', ['web-builder'], member, TENANT)).toBe(false)
    expect(isSlugVisible('tenants', ['web-builder'], member, TENANT)).toBe(false)
  })

  it('restricts user management to superadmin, owner, and branch manager', () => {
    const member = memberWith()
    expect(isSlugVisible('users', [], member, TENANT)).toBe(false)
    expect(canCreate('users', member, TENANT)).toBe(false)
    expect(itemHrefs(getVisibleNavGroups([], member, TENANT))).not.toContain(
      '/dashboard/collections/users',
    )

    for (const manager of [owner(), branchManager()]) {
      expect(isSlugVisible('users', [], manager, TENANT)).toBe(true)
      expect(canCreate('users', manager, TENANT)).toBe(true)
      expect(itemHrefs(getVisibleNavGroups([], manager, TENANT))).toContain(
        '/dashboard/collections/users',
      )
    }
  })

  it('enforces the owner/branch-manager hierarchy', () => {
    const tenantOwner = owner()
    const manager = branchManager('branch-a')
    const superadmin = { role: 'superadmin' }

    expect(canSwitchTenant(superadmin)).toBe(true)
    expect(canSwitchTenant(tenantOwner)).toBe(false)
    expect(canSwitchBranch(tenantOwner, TENANT)).toBe(true)
    expect(canSwitchBranch(manager, TENANT)).toBe(true)
    expect(canSwitchBranch(memberWith(), TENANT)).toBe(false)

    expect(canAssignTenantAccess(superadmin, [{ tenant: TENANT, tenantRole: 'owner' }], TENANT)).toBe(true)

    expect(
      canAssignTenantAccess(
        tenantOwner,
        [{ tenant: TENANT, tenantRole: 'branch_manager', branch: 'branch-b' }],
        TENANT,
      ),
    ).toBe(true)
    expect(
      canAssignTenantAccess(
        tenantOwner,
        [{ tenant: TENANT, tenantRole: 'member', legalServiceRole: 'paralegal', legalServiceScope: 'tenant' }],
        TENANT,
      ),
    ).toBe(true)
    expect(canAssignTenantAccess(tenantOwner, [{ tenant: TENANT, tenantRole: 'owner' }], TENANT)).toBe(false)

    // Web Builder/Katalog tidak punya field peran yang bisa ditulis: wewenangnya
    // sudah melekat pada `tenantRole` yang ditetapkan di sini.
    expect(
      canAssignTenantAccess(
        manager,
        [
          {
            tenant: TENANT,
            tenantRole: 'member',
            branch: 'branch-a',
            legalServiceRole: 'paralegal',
            legalServiceScope: 'branch',
            legalServiceBranch: 'branch-a',
          },
        ],
        TENANT,
        'branch-a',
      ),
    ).toBe(true)
    expect(
      canAssignTenantAccess(
        manager,
        [{ tenant: TENANT, tenantRole: 'member', branch: 'branch-b' }],
        TENANT,
      ),
    ).toBe(false)
    expect(
      canAssignTenantAccess(
        manager,
        [{ tenant: TENANT, tenantRole: 'member', legalServiceRole: 'paralegal', legalServiceScope: 'tenant' }],
        TENANT,
      ),
    ).toBe(false)
    expect(
      canAssignTenantAccess(
        manager,
        [{ tenant: TENANT, tenantRole: 'branch_manager', branch: 'branch-a' }],
        TENANT,
      ),
    ).toBe(false)
  })

  it('aggregates multiple tenant rows by the highest role and tightest manager branch', () => {
    const user = {
      role: 'member',
      tenants: [
        { tenant: TENANT, tenantRole: 'member', branch: 'branch-b' },
        { tenant: TENANT, tenantRole: 'branch_manager', branch: 'branch-a' },
      ],
    }

    expect(getTenantRole(user, TENANT)).toBe('branch_manager')
    expect(isBranchManager(user, TENANT, 'branch-a')).toBe(true)
    expect(isBranchManager(user, TENANT, 'branch-b')).toBe(false)
    expect(
      canAssignTenantAccess(
        user,
        [{ tenant: TENANT, tenantRole: 'member', branch: 'branch-b' }],
        TENANT,
      ),
    ).toBe(false)

    const aggregatedOwner = {
      role: 'member',
      tenants: [
        { tenant: TENANT, tenantRole: 'member', branch: 'branch-b' },
        { tenant: TENANT, tenantRole: 'owner' },
      ],
    }
    expect(getTenantRole(aggregatedOwner, TENANT)).toBe('owner')
    expect(getUserAccessibleBranchIDs(aggregatedOwner, TENANT)).toBeNull()
  })

  it('keeps managed-module scopes per branch and rejects duplicate legal grants', () => {
    const user = {
      role: 'member',
      tenants: [
        { tenant: TENANT, tenantRole: 'branch_manager', branch: 'branch-a' },
        {
          tenant: TENANT,
          tenantRole: 'member',
          legalServiceRole: 'finance',
          legalServiceScope: 'tenant',
        },
        {
          tenant: TENANT,
          tenantRole: 'member',
          legalServiceRole: 'finance',
          legalServiceScope: 'tenant',
        },
      ],
    }

    // Kedua modul terkelola mengikuti cabang baris `branch_manager`; grant legal
    // tenant-wide tidak mewariskan akses ke modul/cabang lain.
    expect(getServiceAccessibleBranchIDs(user, 'web-builder', TENANT)).toEqual(['branch-a'])
    expect(getServiceAccessibleBranchIDs(user, 'ecommerce-catalog', TENANT)).toEqual(['branch-a'])
    expect(getServiceAccessibleBranchIDs(user, 'legal-cases', TENANT)).toBeNull()
    expect(getUserAccessibleBranchIDs(user, TENANT)).toBeNull()
    expect(hasManagerServiceRoleForTenant(user, 'web-builder', TENANT, 'branch-a')).toBe(true)
    expect(hasManagerServiceRoleForTenant(user, 'web-builder', TENANT, 'branch-b')).toBe(false)
    expect(hasManagerServiceRoleForTenant(user, 'ecommerce-catalog', TENANT, 'branch-a')).toBe(true)
    expect(hasServiceRoleForTenant(user, 'legal-cases', ['finance'], TENANT, 'branch-b')).toBe(true)
    expect(isSlugVisible('pages', ['web-builder'], user, TENANT, 'branch-a')).toBe(true)
    expect(isSlugVisible('pages', ['web-builder'], user, TENANT, 'branch-b')).toBe(false)
    expect(isSlugVisible('products', ['ecommerce-catalog'], user, TENANT, 'branch-a')).toBe(true)

    // Penulisan baru tidak boleh menggandakan role layanan Legal yang sama.
    expect(hasDuplicateServiceAssignments(user.tenants)).toBe(true)
    expect(canAssignTenantAccess(owner(), user.tenants, TENANT)).toBe(false)
  })

  it('applies branch scope to dashboard queries', () => {
    const manager = branchManager('branch-a')

    expect(scopeWhere('pages', undefined, context(null), manager)).toMatchObject({
      and: [
        { branch: { equals: 'branch-a' } },
        { tenant: { equals: TENANT } },
      ],
    })
    expect(scopeWhere('pages', undefined, context('branch-b'), manager)).toEqual({
      id: { equals: '__oplay_dashboard_blocked__' },
    })
    expect(scopeWhere('pages', undefined, context('branch-b'), owner())).toMatchObject({
      and: [
        { branch: { equals: 'branch-b' } },
        { tenant: { equals: TENANT } },
      ],
    })
    // Superadmin tanpa keanggotaan tidak memiliki grant layanan di tenant ini.
    expect(scopeWhere('pages', undefined, context(null), { role: 'superadmin' })).toEqual({
      id: { equals: '__oplay_dashboard_blocked__' },
    })
    const platformOwner = {
      role: 'superadmin',
      tenants: [{ tenant: TENANT, tenantRole: 'owner' }],
    }
    expect(scopeWhere('pages', undefined, context(null), platformOwner)).toMatchObject({
      tenant: { equals: TENANT },
    })
  })

  it('uses the active tenant and branch from request headers', () => {
    const user = branchManager('branch-a')
    const requestFor = (tenantID: string, branchID?: string) => ({
      user,
      headers: {
        get: (name: string) => {
          if (name === 'cookie') return `payload-tenant=${tenantID}`
          if (name === 'payload-branch') return branchID ?? null
          return null
        },
      },
    })

    expect(
      hasRequestServiceRole(requestFor(TENANT, 'branch-a'), 'web-builder', 'branch_manager'),
    ).toBe(true)
    expect(
      hasRequestServiceRole(requestFor(TENANT, 'branch-b'), 'web-builder', 'branch_manager'),
    ).toBe(false)
    expect(hasRequestServiceRole(requestFor(TENANT), 'web-builder', 'branch_manager')).toBe(false)
    expect(
      hasRequestServiceRole(requestFor('tenant-other', 'branch-a'), 'web-builder', 'branch_manager'),
    ).toBe(false)
  })

  it('treats LBH/OBH roles as the lawfirm equivalents', () => {
    const director = memberWith({
      legalServiceRole: 'direktur',
      legalServiceScope: 'tenant',
    })
    const publicLawyer = memberWith({
      legalServiceRole: 'pengacara_publik',
      legalServiceScope: 'tenant',
    })
    const treasurer = memberWith({
      legalServiceRole: 'bendahara',
      legalServiceScope: 'tenant',
    })

    expect(getUserServiceRole(director, 'legal-cases', TENANT)).toBe('direktur')
    expect(canCreate('matters', director, TENANT)).toBe(true)
    expect(canCreate('matters', publicLawyer, TENANT)).toBe(true)
    expect(canCreate('invoices', treasurer, TENANT)).toBe(true)

    const request = (user: unknown) => ({
      user,
      headers: {
        get: (name: string) => (name === 'cookie' ? `payload-tenant=${TENANT}` : null),
      },
    })
    expect(hasRequestServiceRole(request(director), 'legal-cases', ...LEGAL_LEADERSHIP_ROLES)).toBe(true)
    expect(hasRequestServiceRole(request(treasurer), 'legal-cases', ...LEGAL_FINANCE_ROLES)).toBe(true)
  })

  it('limits administrasi to matters/contacts and internship to court schedules', () => {
    const administrasi = memberWith({
      legalServiceRole: 'administrasi',
      legalServiceScope: 'tenant',
    })
    const internship = memberWith({
      legalServiceRole: 'internship',
      legalServiceScope: 'tenant',
    })
    const modules = ['legal-cases']

    expect(isSlugVisible('matters', modules, administrasi, TENANT)).toBe(true)
    expect(isSlugVisible('contacts', modules, administrasi, TENANT)).toBe(true)
    expect(isSlugVisible('activities', modules, administrasi, TENANT)).toBe(false)
    expect(isSlugVisible('dockets', modules, administrasi, TENANT)).toBe(true)
    expect(canEdit('matters', administrasi, TENANT)).toBe(true)
    expect(canCreate('matters', administrasi, TENANT)).toBe(false)

    expect(isSlugVisible('dockets', modules, internship, TENANT)).toBe(true)
    expect(isSlugVisible('matters', modules, internship, TENANT)).toBe(false)
    expect(isSlugVisible('contacts', modules, internship, TENANT)).toBe(false)
    expect(canCreate('dockets', internship, TENANT)).toBe(false)
    expect(canEdit('dockets', internship, TENANT)).toBe(false)

    const request = (user: unknown) => ({
      user,
      headers: {
        get: (name: string) => (name === 'cookie' ? `payload-tenant=${TENANT}` : null),
      },
    })
    // Role terbatas tidak boleh diwariskan dari bypass superadmin/manager.
    expect(isRequestLegalAssignment(request(administrasi))).toBe(true)
    expect(isRequestLegalAssignment(request(owner()))).toBe(false)
    expect(isRequestLegalAssignment(request({ role: 'superadmin' }))).toBe(false)
    expect(isRequestLegalIntern(request(internship))).toBe(true)
    expect(isRequestLegalIntern(request(owner()))).toBe(false)
  })

  it('keeps role dropdowns strictly hierarchical and in sync with tenant modules', () => {
    const superadmin = { role: 'superadmin' }
    const tenantOwner = owner()
    const manager = branchManager('branch-a')
    const lawfirmTenant = { enabledModules: ['legal-cases'], legalOrganizationType: 'lawfirm' }
    const legalAidTenant = { enabledModules: ['legal-cases'], legalOrganizationType: 'legal-aid' }

    expect(getAssignableTenantRoles(superadmin, TENANT)).toEqual(['owner', 'branch_manager', 'member'])
    expect(getAssignableTenantRoles(tenantOwner, TENANT)).toEqual(['branch_manager', 'member'])
    expect(getAssignableTenantRoles(manager, TENANT)).toEqual(['member'])
    expect(getAssignableTenantRoles(tenantOwner, TENANT, { hasMultipleBranches: false })).toEqual([
      'member',
    ])

    // Manager tidak boleh membuat role padanan manager di dalam satu layanan.
    expect(assignableServiceRoles(tenantOwner, 'legal-cases', lawfirmTenant)).toContain('senior_associate')
    expect(assignableServiceRoles(tenantOwner, 'legal-cases', lawfirmTenant)).not.toContain('managing_partner')
    expect(assignableServiceRoles(tenantOwner, 'legal-cases', legalAidTenant)).toContain('pengacara_publik')
    expect(assignableServiceRoles(tenantOwner, 'legal-cases', legalAidTenant)).not.toContain('direktur')

    // Modul yang tidak diaktifkan tidak punya role selain none. Web Builder dan
    // E-Commerce tidak punya peran staf sama sekali, aktif atau tidak.
    expect(assignableServiceRoles(tenantOwner, 'ecommerce-catalog', lawfirmTenant)).toEqual(['none'])
    expect(assignableServiceRoles(tenantOwner, 'web-builder', { enabledModules: ['web-builder'] })).toEqual([
      'none',
    ])

    // Superadmin menentukan modul/kategori, tetapi tetap tidak boleh menulis
    // role padanan manager sebagai role staf.
    expect(assignableServiceRoles(superadmin, 'legal-cases', lawfirmTenant)).toContain('senior_associate')
    expect(assignableServiceRoles(superadmin, 'legal-cases', lawfirmTenant)).not.toContain('managing_partner')
    expect(assignableServiceScopes(superadmin, TENANT)).toEqual(['tenant'])
  })

  it('rejects duplicate, overlapping, and out-of-authority user assignments', () => {
    const tenantOwner = owner()
    const manager = branchManager('branch-a')

    expect(
      canAssignTenantAccess(tenantOwner, [
        { tenant: TENANT, tenantRole: 'member', legalServiceRole: 'managing_partner' },
      ], TENANT),
    ).toBe(false)
    expect(
      canAssignTenantAccess(tenantOwner, [
        { tenant: TENANT, tenantRole: 'owner' },
      ], TENANT),
    ).toBe(false)
    expect(
      canAssignTenantAccess(tenantOwner, [
        { tenant: TENANT, tenantRole: 'branch_manager', branch: 'branch-a', legalServiceRole: 'direktur' },
      ], TENANT),
    ).toBe(false)
    expect(
      canAssignTenantAccess(tenantOwner, [
        { tenant: TENANT, tenantRole: 'member', legalServiceRole: 'paralegal', legalServiceScope: 'tenant' },
        { tenant: TENANT, tenantRole: 'member', legalServiceRole: 'paralegal', legalServiceScope: 'tenant' },
      ], TENANT),
    ).toBe(false)
    expect(
      canAssignTenantAccess(manager, [
        {
          tenant: TENANT,
          tenantRole: 'member',
          branch: 'branch-a',
        },
      ], TENANT, 'branch-a'),
    ).toBe(true)
  })

  it('blocks service APIs when the superadmin has not enabled the module', async () => {
    const tenant = {
      id: TENANT,
      enabledModules: ['web-builder'],
    }
    const requestFor = (user: unknown) => ({
      user,
      context: {},
      payload: {
        findByID: async () => tenant,
      },
      headers: {
        get: (name: string) => (name === 'cookie' ? `payload-tenant=${TENANT}` : null),
      },
    })

    expect(await isRequestServiceModuleEnabled(requestFor(owner()), 'web-builder')).toBe(true)
    expect(await isRequestServiceModuleEnabled(requestFor(owner()), 'legal-cases')).toBe(false)

    // Superadmin adalah operator platform, bukan owner implisit tenant.
    expect(await isRequestServiceModuleEnabled(requestFor({ role: 'superadmin' }), 'legal-cases')).toBe(false)
    // Setelah impersonasi/keanggotaan eksplisit, gate modul tetap berlaku.
    const supportUser = {
      role: 'superadmin',
      tenants: [{ tenant: TENANT, tenantRole: 'owner' }],
    }
    expect(await isRequestServiceModuleEnabled(requestFor(supportUser), 'legal-cases')).toBe(false)
    expect(await isRequestServiceModuleEnabled(requestFor(supportUser), 'web-builder')).toBe(true)
  })
})

describe('dashboard derived form fields', () => {
  it('does not duplicate the auth email field or expose auth sessions', () => {
    const fields = deriveFormFields(
      {
        fields: [
          { name: 'name', type: 'text' },
          { name: 'email', type: 'email' },
          { name: 'sessions', type: 'array' },
          { name: 'internalNote', type: 'text', admin: { disabled: true } },
        ],
      },
      'users',
      { includePassword: true },
    )
    const names = fields.map((field) => field.name)

    expect(names.filter((name) => name === 'email')).toHaveLength(1)
    expect(names).toContain('password')
    expect(names).not.toContain('sessions')
    expect(names).not.toContain('internalNote')
  })

  it('deduplicates repeated field names from evolving schemas', () => {
    const fields = deriveFormFields(
      {
        fields: [
          { name: 'slug', type: 'text' },
          { name: 'slug', type: 'text' },
        ],
      },
      'posts',
    )

    expect(fields.map((field) => field.name)).toEqual(['slug'])
  })

  it('renders localized Payload labels and descriptions as plain strings', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            name: 'phoneNumber',
            type: 'text',
            label: { id: 'Nomor Telepon', en: 'Phone Number' },
          },
          {
            name: 'ssoManaged',
            type: 'checkbox',
            label: { id: 'Akun dikelola SSO', en: 'SSO-managed account' },
            admin: {
              description: {
                id: 'Dikelola otomatis oleh alur SSO.',
                en: 'Managed automatically by the SSO flow.',
              },
            },
          },
        ],
      },
      'users',
    )

    expect(fields[0]?.label).toBe('Nomor Telepon')
    expect(fields[1]?.label).toBe('Akun Dikelola SSO')
    expect(fields[1]?.description).toBe('Dikelola otomatis oleh alur SSO.')
    for (const field of fields) {
      expect(typeof field.label).toBe('string')
      expect(['string', 'undefined']).toContain(typeof field.description)
    }
  })

  it('does not prefix field names when a dashboard locale is provided', () => {
    const fields = deriveFormFields(
      {
        fields: [
          { name: 'name', type: 'text' },
          { name: 'tenants', type: 'array' },
        ],
      },
      'users',
      { locale: 'id' },
    )

    expect(fields.map((field) => field.name)).toEqual(['name', 'tenants'])
  })

  it('exposes block schemas and nested fields for the dashboard block editor', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            name: 'canvasBlocks',
            type: 'blocks',
            label: { id: 'Susunan Blok', en: 'Block layout' },
            blocks: [
              {
                slug: 'HeroBanner',
                labels: { singular: { id: 'Hero Banner', en: 'Hero banner' }, plural: 'Hero Banners' },
                fields: [
                  { name: 'title', type: 'text', label: { id: 'Judul', en: 'Title' } },
                  { name: 'sessions', type: 'array' },
                ],
              },
            ],
          },
        ],
      },
      'pages',
      { locale: 'id' },
    )

    const field = fields.find((item) => item.name === 'canvasBlocks')
    expect(field?.type).toBe('blocks')
    expect(field?.blockSchemas?.[0]).toMatchObject({
      type: 'HeroBanner',
      label: 'Hero Banner',
    })
    expect(field?.blockSchemas?.[0]?.fields.map((item) => item.name)).toEqual(['title'])
  })

  it('coerces block editor values into Payload block data', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            name: 'canvasBlocks',
            type: 'blocks',
            blocks: [
              {
                slug: 'HeroBanner',
                labels: { singular: 'Hero Banner' },
                fields: [
                  { name: 'title', type: 'text' },
                  { name: 'rating', type: 'number' },
                ],
              },
            ],
          },
        ],
      },
      'pages',
    )

    const data = buildDashboardData(fields, {
      canvasBlocks: [
        {
          blockType: 'HeroBanner',
          id: 'existing-id',
          title: 'Halo',
          rating: '5',
          __key: 'ui-only',
        },
      ],
    })

    expect(data.canvasBlocks).toEqual([
      { blockType: 'HeroBanner', id: 'existing-id', title: 'Halo', rating: 5 },
    ])
  })

  it('exposes Payload default values so required fields can be created', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            name: 'stockStatus',
            type: 'select',
            required: true,
            defaultValue: 'in-stock',
            options: ['in-stock', 'out-of-stock'],
          },
        ],
      },
      'products',
    )

    expect(fields[0]?.defaultValue).toBe('in-stock')
  })

  it('exposes fields from unnamed and named Payload tabs', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            type: 'tabs',
            tabs: [
              { label: 'Identitas', fields: [{ name: 'fullName', type: 'text' }] },
              {
                name: 'contact',
                label: 'Kontak',
                fields: [{ name: 'email', type: 'email' }],
              },
            ],
          },
        ],
      },
      'members',
    )

    expect(fields.map((field) => field.name)).toEqual(['fullName', 'contact.email'])
  })

  it('exposes array item schemas, including nested arrays', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            name: 'variants',
            type: 'array',
            fields: [
              { name: 'name', type: 'text' },
              {
                name: 'options',
                type: 'array',
                fields: [{ name: 'label', type: 'text' }],
              },
            ],
          },
        ],
      },
      'products',
    )
    const field = fields.find((item) => item.name === 'variants')

    expect(field?.type).toBe('array')
    expect(field?.itemFields?.map((item) => item.name)).toEqual(['name', 'options'])
    expect(field?.itemFields?.[1]?.itemFields?.[0]?.name).toBe('label')
  })

  it('coerces array rows and preserves row IDs', () => {
    const fields = deriveFormFields(
      {
        fields: [
          {
            name: 'variants',
            type: 'array',
            fields: [
              { name: 'name', type: 'text', required: true },
              { name: 'priceDelta', type: 'number' },
            ],
          },
        ],
      },
      'products',
    )
    const data = buildDashboardData(fields, {
      variants: [
        { id: 'row-1', name: 'Ukuran', priceDelta: '10', __key: 'ui-only' },
        { name: 'Warna', priceDelta: '' },
      ],
    })

    expect(data.variants).toEqual([
      { id: 'row-1', name: 'Ukuran', priceDelta: 10 },
      { name: 'Warna' },
    ])
  })

  it('stores code fields as raw strings instead of JSON', () => {
    const fields = deriveFormFields(
      { fields: [{ name: 'customCss', type: 'code' }] },
      'tenants',
    )
    const css = '.card { color: red; }'

    expect(buildDashboardData(fields, { customCss: css })).toEqual({ customCss: css })
    expect(buildDashboardData(fields, { customCss: '' })).toEqual({})
  })

  it('exposes a theme template and validates themeData structure', () => {
    const fields = deriveFormFields(
      { fields: [{ name: 'themeData', type: 'json', required: true }] },
      'themes',
    )
    const template = JSON.parse(fields[0]?.jsonTemplate ?? '{}')

    expect(template.colors).toBeTypeOf('object')
    expect(template.fonts).toBeTypeOf('object')
    expect(template.effects).toBeTypeOf('object')
    expect(buildDashboardData(fields, { themeData: template })).toEqual({ themeData: template })
    expect(() => buildDashboardData(fields, { themeData: { colors: {} } })).toThrow(/fonts/)
  })

  it('validates rich text as Lexical JSON with a root node', () => {
    const fields = deriveFormFields({ fields: [{ name: 'bio', type: 'richText' }] }, 'members')

    expect(buildDashboardData(fields, { bio: { root: { children: [] } } })).toEqual({
      bio: { root: { children: [] } },
    })
    expect(() => buildDashboardData(fields, { bio: '{"children":[]}' })).toThrow(/Lexical/)
  })

  it('coerces point fields into numeric coordinates', () => {
    const fields = deriveFormFields({ fields: [{ name: 'location', type: 'point' }] }, 'branches')

    expect(buildDashboardData(fields, { location: ['105.1', '-6.2'] })).toEqual({
      location: [105.1, -6.2],
    })
    expect(() => buildDashboardData(fields, { location: ['105', 'x'] })).toThrow(/dua angka/)
  })

  it('collects relationship options from arrays, blocks, and direct fields', () => {
    const fields = deriveFormFields(
      {
        fields: [
          { name: 'heroImage', type: 'upload', relationTo: 'media' },
          {
            name: 'items',
            type: 'array',
            fields: [{ name: 'photo', type: 'upload', relationTo: 'media' }],
          },
          {
            name: 'canvasBlocks',
            type: 'blocks',
            blocks: [
              {
                slug: 'Hero',
                fields: [{ name: 'page', type: 'relationship', relationTo: 'pages' }],
              },
            ],
          },
        ],
      },
      'pages',
    )

    expect(collectDashboardRelationNames(fields).sort()).toEqual(['media', 'pages'])
  })
})
