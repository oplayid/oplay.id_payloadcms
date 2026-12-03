import { getPayload } from 'payload'

import config from '../../src/payload.config.js'

/**
 * Fixtures khusus untuk alur RBAC/impersonasi. Memakai email & slug unik agar
 * tidak bertabrakan dengan spesifikasi admin yang memakai helper seedUser.ts.
 */
const PASSWORD = 'test'

const TENANT_SLUGS = [
  'rbac-all-e2e',
  'rbac-legal-e2e',
  'rbac-branch-e2e',
  'rbac-gating-e2e',
  'rbac-legal-aid-e2e',
] as const

const PRODUCT_SLUGS = [
  'rbac-public-product-e2e',
  'rbac-hidden-product-e2e',
  'rbac-variant-product-e2e',
] as const

const PAGE_SLUGS = ['halaman-blok-owner-e2e', 'halaman-blok-cabang-e2e'] as const

const MEMBER_SLUGS = ['anggota-richtext-e2e'] as const

const THEME_SLUGS = ['tema-template-e2e'] as const

const USER_EMAILS = [
  'rbac-superadmin-e2e@payloadcms.com',
  'rbac-superadmin-owner-e2e@payloadcms.com',
  'rbac-legal-only-e2e@payloadcms.com',
  'rbac-branch-manager-e2e@payloadcms.com',
  'rbac-target-e2e@payloadcms.com',
  'rbac-member-e2e@payloadcms.com',
] as const

export type RbacFixtures = {
  payload: Awaited<ReturnType<typeof getPayload>>
  tenantIDs: Record<'all' | 'legal' | 'branch' | 'gating' | 'legalAid', string>
  branchID: string
  superadminUser: { email: string; password: string }
  superadminOwnerUser: { email: string; password: string }
  legalOnlyUser: { email: string; password: string }
  branchManagerUser: { email: string; password: string }
  targetUserID: string
  plainMemberUser: { email: string; password: string }
}

function asID(value: unknown): string {
  if (value && typeof value === 'object' && 'id' in value) {
    return String((value as { id?: unknown }).id ?? '')
  }
  return value === null || value === undefined ? '' : String(value)
}

function user(email: string) {
  return { email, password: PASSWORD }
}

export async function cleanupRbacFixtures(): Promise<void> {
  const payload = await getPayload({ config })

  // Access control sengaja melarang delete via API; Local API dengan
  // overrideAccess dipakai hanya untuk pembersihan test.
  await payload.delete({
    collection: 'impersonation-sessions',
    where: { reason: { contains: 'E2E' } },
    overrideAccess: true,
  })

  await payload.delete({
    collection: 'products',
    where: { slug: { in: [...PRODUCT_SLUGS] } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'pages',
    where: { slug: { in: [...PAGE_SLUGS] } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'members',
    where: { slug: { in: [...MEMBER_SLUGS] } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'themes',
    where: { slug: { in: [...THEME_SLUGS] } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'users',
    where: { email: { in: [...USER_EMAILS] } },
    overrideAccess: true,
  })

  const existing = await payload.find({
    collection: 'tenants',
    where: { slug: { in: [...TENANT_SLUGS] } },
    limit: 100,
    depth: 0,
    overrideAccess: true,
  })
  const tenantIDs = existing.docs
    .map((doc) => asID((doc as unknown as Record<string, unknown>).id))
    .filter(Boolean)

  if (tenantIDs.length > 0) {
    await payload.delete({
      collection: 'branches',
      where: { tenant: { in: tenantIDs } },
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'tenants',
      where: { id: { in: tenantIDs } },
      overrideAccess: true,
    })
  }
}

export async function seedRbacFixtures(): Promise<RbacFixtures> {
  await cleanupRbacFixtures()
  const payload = await getPayload({ config })

  async function createTenant(input: {
    name: string
    slug: string
    enabledModules: string[]
    legalOrganizationType?: 'lawfirm' | 'legal-aid'
    hasMultipleBranches?: boolean
  }): Promise<string> {
    const doc = await payload.create({
      collection: 'tenants',
      data: {
        name: input.name,
        slug: input.slug,
        type: 'individual',
        status: 'active',
        isRootPlatform: false,
        enabledModules: input.enabledModules,
        ...(input.legalOrganizationType ? { legalOrganizationType: input.legalOrganizationType } : {}),
        hasMultipleBranches: input.hasMultipleBranches === true,
      } as never,
      overrideAccess: true,
      depth: 0,
      // Hook validasi tenant melakukan Local API find lain di dalam transaksi;
      // dengan beberapa create berurutan di satu proses, MongoDB Adapter 3.93
      // dapat menolak sesi transaksi yang sama. Fixture tidak perlu transaksi.
      disableTransaction: true,
    })
    return asID(doc.id)
  }

  const allID = await createTenant({
    name: 'RBAC E2E Semua Modul',
    slug: 'rbac-all-e2e',
    enabledModules: ['web-builder', 'legal-cases', 'ecommerce-catalog'],
    legalOrganizationType: 'lawfirm',
  })
  const legalID = await createTenant({
    name: 'RBAC E2E Legal',
    slug: 'rbac-legal-e2e',
    enabledModules: ['legal-cases'],
    legalOrganizationType: 'lawfirm',
  })
  const branchTenantID = await createTenant({
    name: 'RBAC E2E Cabang',
    slug: 'rbac-branch-e2e',
    enabledModules: ['web-builder', 'legal-cases', 'ecommerce-catalog'],
    legalOrganizationType: 'lawfirm',
    hasMultipleBranches: true,
  })
  const gatingID = await createTenant({
    name: 'RBAC E2E Kategori Legal',
    slug: 'rbac-gating-e2e',
    enabledModules: ['web-builder'],
  })
  const legalAidID = await createTenant({
    name: 'RBAC E2E LBH',
    slug: 'rbac-legal-aid-e2e',
    enabledModules: ['legal-cases'],
    legalOrganizationType: 'legal-aid',
  })

  const branchDoc = await payload.create({
    collection: 'branches',
    data: {
      tenant: branchTenantID,
      name: 'Cabang E2E',
      slug: 'cabang-e2e',
      isMainBranch: false,
    } as never,
    overrideAccess: true,
    depth: 0,
  })
  const branchID = asID(branchDoc.id)

  for (const [index, showOnWebsite] of [true, false].entries()) {
    await payload.create({
      collection: 'products',
      data: {
        tenant: allID,
        name: showOnWebsite ? 'Produk Publik E2E' : 'Produk Tersembunyi E2E',
        slug: PRODUCT_SLUGS[index],
        price: 1000 + index,
        showOnWebsite,
      } as never,
      overrideAccess: true,
      depth: 0,
      disableTransaction: true,
    })
  }

  // filterOptions pada baris tenants[] mengikuti actor; tanpa actor semua role
  // dianggap tidak tersedia walaupun overrideAccess aktif. ID harus berupa
  // ObjectId valid karena hook mirror memakainya sebagai `assignedBy`.
  const actor = {
    id: '000000000000000000000001',
    role: 'superadmin',
    collection: 'users',
  } as { id: string; role: string; collection: string }

  async function createUser(data: Record<string, unknown>): Promise<string> {
    const doc = await payload.create({
      collection: 'users',
      data: data as never,
      overrideAccess: true,
      user: actor as never,
      depth: 0,
      disableTransaction: true,
    })
    return asID(doc.id)
  }

  const superadminID = await createUser({
    ...user(USER_EMAILS[0]),
    name: 'RBAC Superadmin',
    role: 'superadmin',
  })
  actor.id = superadminID
  await createUser({
    ...user(USER_EMAILS[1]),
    name: 'RBAC Superadmin Owner',
    role: 'superadmin',
    tenants: [{ tenant: allID, tenantRole: 'owner' }],
  })
  await createUser({
    ...user(USER_EMAILS[2]),
    name: 'RBAC Legal Only',
    role: 'member',
    tenants: [
      {
        tenant: legalID,
        tenantRole: 'member',
        legalServiceRole: 'senior_associate',
        legalServiceScope: 'tenant',
      },
    ],
  })
  await createUser({
    ...user(USER_EMAILS[3]),
    name: 'RBAC Branch Manager',
    role: 'member',
    tenants: [{ tenant: branchTenantID, tenantRole: 'branch_manager', branch: branchID }],
  })
  const targetUserID = await createUser({
    ...user(USER_EMAILS[4]),
    name: 'RBAC Target',
    role: 'member',
    tenants: [
      {
        tenant: branchTenantID,
        tenantRole: 'member',
        branch: branchID,
        legalServiceRole: 'none',
        legalServiceScope: 'tenant',
      },
    ],
  })
  await createUser({
    ...user(USER_EMAILS[5]),
    name: 'RBAC Member',
    role: 'member',
  })

  return {
    payload,
    tenantIDs: {
      all: allID,
      legal: legalID,
      branch: branchTenantID,
      gating: gatingID,
      legalAid: legalAidID,
    },
    branchID,
    superadminUser: user(USER_EMAILS[0]),
    superadminOwnerUser: user(USER_EMAILS[1]),
    legalOnlyUser: user(USER_EMAILS[2]),
    branchManagerUser: user(USER_EMAILS[3]),
    targetUserID,
    plainMemberUser: user(USER_EMAILS[5]),
  }
}
