// payload.config.ts
import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig, type Option, type Where } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

// 1. Impor koleksi & plugin (shared + Web Builder)
import { Users } from './collections/shared/Users'
import { Media } from './collections/shared/Media'
import { Tenants } from './collections/shared/Tenants'
import { Redirects } from './collections/shared/Redirects'
import { Members } from './collections/shared/Members'
import { Branches } from './collections/shared/Branches'
import { Pages } from './collections/webBuilder/Pages'
import { Themes } from './collections/webBuilder/Themes'
import { Templates } from './collections/webBuilder/Templates'
import { Posts } from './collections/webBuilder/Posts'
import { Events } from './collections/webBuilder/Events'
import { Guests } from './collections/webBuilder/Guests'
// Legal collections
import { Contacts } from './collections/legal/Contacts'
import { Matters } from './collections/legal/Matters'
import { Activities } from './collections/legal/Activities'
import { Dockets } from './collections/legal/Dockets'
import { LegalDocuments } from './collections/legal/LegalDocuments'
import { Invoices } from './collections/legal/Invoices'
import { Tasks } from './collections/legal/Tasks'
import { Expenses } from './collections/legal/Expenses'
import { RetainerTransactions } from './collections/legal/RetainerTransactions'
// Platform control plane
import {
  AuditLogs,
  ImpersonationSessions,
  ServiceGrants,
  TenantMemberships,
} from './collections/platform'
// Ecommerce collections
import { ProductCategories } from './collections/ecommerce/ProductCategories'
import { Products } from './collections/ecommerce/Products'
import { CatalogInquiries } from './collections/ecommerce/CatalogInquiries'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { nestedDocsPlugin } from '@payloadcms/plugin-nested-docs'
import { multiTenantPlugin } from '@payloadcms/plugin-multi-tenant'
import { s3Storage } from '@payloadcms/storage-s3'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { Config } from './payload-types'
import {
  ASSIGNABLE_TENANT_ROLES,
  SERVICE_BRANCH_FIELDS,
  SERVICE_ROLE_FIELDS,
  SERVICE_ROLE_VALUES,
  SERVICE_SCOPE_FIELDS,
  SERVICE_SCOPES,
  assignableServiceRoles,
  assignableServiceScopes,
  getAssignableTenantRoles,
  isManagerAssignableServiceRole,
  getManagerBranchIDs,
  getRequestTenantID,
  isRequestServiceModuleEnabled,
  isRequestTenantManager,
  isSuperAdmin as isPlatformSuperAdmin,
  isTenantOwner,
  type ServiceModule,
} from './access/legal/roles'
import { mcpConfig } from './plugins/mcp'
import { publicCatalogReadWhere, publicWebReadWhere } from './lib/platform/publicRead'
import { impersonationAllowsControlPlane } from './lib/platform/impersonationTokens'
import { createEmailAdapter } from './lib/email'
import { ensurePlatformTenant } from './lib/webbuilder/ensurePlatformTenant'
import { getServerURL } from './lib/webbuilder/urls'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const payloadSecret = process.env.PAYLOAD_SECRET?.trim() || ''
const databaseURL = process.env.DATABASE_URL?.trim() || ''

// Jangan pernah mulai proses produksi dengan secret/DB kosong: Payload bisa
// menerima string kosong dan gagal belakangan dengan error yang menyesatkan.
if (process.env.NODE_ENV === 'production' && (!payloadSecret || !databaseURL)) {
  throw new Error('PAYLOAD_SECRET dan DATABASE_URL wajib diisi pada lingkungan produksi.')
}

function optionValue(option: Option): string {
  return typeof option === 'string' ? option : String(option.value)
}

type SelectFilterArgs = {
  options: Option[]
  req: any
  siblingData: any
}

type RelationshipFilterArgs = {
  req: any
  siblingData: any
}

function siblingTenantInfo(siblingData: Record<string, unknown>) {
  const tenant = siblingData?.tenant
  if (!tenant || typeof tenant !== 'object') return null
  return tenant as Record<string, unknown>
}

/**
 * Superadmin boleh menulis struktur keanggotaan (control plane), tetapi tidak
 * otomatis menjadi manager pada koleksi layanan tenant.
 */
function canWriteTenantAssignments(req: any): boolean {
  if (!req?.user) return false
  if (isPlatformSuperAdmin(req.user)) return impersonationAllowsControlPlane(req.user)
  return isRequestTenantManager(req)
}

/**
 * Shared layer adalah control plane: operator platform boleh melihat/mengelola
 * akun, anggota, cabang, media, dan redirect lintas tenant. Koleksi layanan
 * (halaman, matter, produk, ...) tetap memakai scope plugin — superadmin tidak
 * otomatis menjadi staf tenant.
 */
function controlPlaneAccessResultOverride({ accessKey, accessResult, req }: any) {
  if (!isPlatformSuperAdmin(req?.user)) return accessResult
  if (impersonationAllowsControlPlane(req.user)) return true

  // Sesi terbatas tidak boleh menulis aset/struktur control plane. Untuk
  // pembacaan, kembalikan constraint plugin agar tetap terikat tenant aktif.
  if (accessKey === 'read') return accessResult
  return false
}

function siblingTenantID(siblingData: Record<string, unknown>, req: any): string | null {
  const tenant = siblingData?.tenant
  if (tenant && typeof tenant === 'object') {
    const id = (tenant as Record<string, unknown>).id
    if (id !== null && id !== undefined && id !== '') return String(id)
  }
  if (typeof tenant === 'string' && tenant) return tenant
  return getRequestTenantID(req)
}

function filterOptionsByValues(options: Option[], values: readonly string[]): Option[] {
  return options.filter((option) => values.includes(optionValue(option)))
}

/** Dropdown tenant role mengikuti hierarki actor, bukan sekadar field access. */
function tenantRoleFilterOptions({ options, req, siblingData }: SelectFilterArgs): Option[] {
  const actor = req?.user
  if (!actor) return []
  return filterOptionsByValues(
    options,
    getAssignableTenantRoles(actor, siblingTenantID(siblingData, req), siblingTenantInfo(siblingData)),
  )
}

/**
 * Dropdown role layanan sinkron dengan modul aktif, kategori organisasi Legal,
 * dan wewenang actor. Hook Users tetap memvalidasi terhadap data tenant asli.
 */
function serviceRoleFilterOptions(module: ServiceModule) {
  return ({ options, req, siblingData }: SelectFilterArgs): Option[] => {
    const actor = req?.user
    if (!actor) return []

    const info = siblingTenantInfo(siblingData)
    if (info) {
      return filterOptionsByValues(options, assignableServiceRoles(actor, module, info))
    }

    // Klien REST/Local API boleh mengirim relationship tenant sebagai ID saja.
    // Saat itu kategori/modul tenant belum tersedia di siblingData; beri opsi
    // union yang masih aman (tanpa role padanan manager). Hook Users tetap
    // memvalidasi terhadap data tenant asli di database.
    if (siblingTenantID(siblingData, req)) {
      return filterOptionsByValues(
        options,
        SERVICE_ROLE_VALUES[module].filter(
          (role) => role === 'none' || isManagerAssignableServiceRole(module, role),
        ),
      )
    }

    return filterOptionsByValues(options, assignableServiceRoles(actor, module, info))
  }
}

function serviceScopeFilterOptions({ options, req, siblingData }: SelectFilterArgs): Option[] {
  const actor = req?.user
  if (!actor) return []
  return filterOptionsByValues(
    options,
    assignableServiceScopes(actor, siblingTenantID(siblingData, req)),
  )
}

function serviceBranchFilterOptions({ req, siblingData }: RelationshipFilterArgs): Where | boolean {
  const actor = req?.user
  if (!actor) return false

  const tenantID = siblingTenantID(siblingData, req)
  if (!tenantID) return false

  if (isRequestTenantManager(req)) {
    // Owner lolos ke cabang mana pun pada tenant ini; manager cabang hanya
    // mendapat daftar cabang yang memang ada di bawah wewenangnya.
    if (isTenantOwner(actor, tenantID)) {
      return { tenant: { equals: tenantID } }
    }
    const branchIDs = getManagerBranchIDs(actor, tenantID)
    if (branchIDs.length > 0) return { id: { in: branchIDs } }
  }

  return false
}

/**
 * Access control Plugin multi-tenant di-AND-kan dengan modul aktif tenant.
 * Role saja tidak cukup: tenant tidak boleh memakai layanan yang tidak
 * diizinkan superadmin.
 */
function serviceModuleAccessOverride(module: ServiceModule, collectionSlug: string) {
  return async ({
    accessKey,
    accessResult,
    req,
  }: {
    accessKey?: string
    accessResult: any
    req: any
  }) => {
    // Tamu publik hanya membaca konten Web Builder yang sudah publish.
    // Penulisan REST/GraphQL tetap tertutup untuk anonymous.
    if (accessKey === 'read' && module === 'web-builder') {
      const publicWhere = await publicWebReadWhere(req, collectionSlug)
      if (publicWhere) return publicWhere
    }
    if (accessKey === 'read' && module === 'ecommerce-catalog') {
      const publicWhere = await publicCatalogReadWhere(req, collectionSlug)
      if (publicWhere) return publicWhere
    }
    return (await isRequestServiceModuleEnabled(req, module)) ? accessResult : false
  }
}

const SERVICE_MODULE_BY_COLLECTION: Record<string, ServiceModule> = {
  pages: 'web-builder',
  posts: 'web-builder',
  events: 'web-builder',
  guests: 'web-builder',
  contacts: 'legal-cases',
  matters: 'legal-cases',
  activities: 'legal-cases',
  dockets: 'legal-cases',
  'legal-documents': 'legal-cases',
  invoices: 'legal-cases',
  tasks: 'legal-cases',
  expenses: 'legal-cases',
  'retainer-transactions': 'legal-cases',
  'product-categories': 'ecommerce-catalog',
  products: 'ecommerce-catalog',
  'catalog-inquiries': 'ecommerce-catalog',
}

const moduleGatedCollections = Object.fromEntries(
  Object.entries(SERVICE_MODULE_BY_COLLECTION).map(([slug, module]) => [
    slug,
    { accessResultOverride: serviceModuleAccessOverride(module, slug) },
  ]),
)

export default buildConfig({
  serverURL: getServerURL(),
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    components: {
      afterLogin: ['@/components/admin/PocketIDButton'],
    },
  },
  collections: [
    Users,
    Media,
    Tenants,
    Redirects,
    Members,
    Branches,
    // Platform control plane
    AuditLogs,
    ImpersonationSessions,
    TenantMemberships,
    ServiceGrants,
    Pages,
    Themes,
    Templates,
    Posts,
    Events,
    Guests,
    // Legal
    Contacts,
    Matters,
    Activities,
    Dockets,
    LegalDocuments,
    Invoices,
    Tasks,
    Expenses,
    RetainerTransactions,
    // E-Commerce
    ProductCategories,
    Products,
    CatalogInquiries,
  ],
  editor: lexicalEditor(),
  secret: payloadSecret,
  localization: {
    locales: [
      { label: 'Bahasa Indonesia', code: 'id' },
      { label: 'English', code: 'en' },
    ],
    defaultLocale: 'id',
    fallback: true,
  },
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: mongooseAdapter({
    url: databaseURL,
  }),
  email: createEmailAdapter(),
  sharp,
  onInit: async (payload) => {
    await ensurePlatformTenant(payload)
  },
  plugins: [
    seoPlugin({
      collections: ['pages', 'posts', 'members', 'events'],
      uploadsCollection: 'media',
      generateTitle: ({ doc }) => {
        const label = doc?.title || doc?.name
        return label ? String(label) : ''
      },
      generateDescription: ({ doc }) => doc?.meta?.description || doc?.excerpt || '',
    }),
    multiTenantPlugin<Config>({
      collections: {
        ...moduleGatedCollections,
        // Shared layer dipakai lintas core, jadi tidak digate modul tertentu.
        members: { accessResultOverride: controlPlaneAccessResultOverride },
        branches: { accessResultOverride: controlPlaneAccessResultOverride },
        media: { accessResultOverride: controlPlaneAccessResultOverride },
        redirects: { accessResultOverride: controlPlaneAccessResultOverride },
      } as any,
      tenantsSlug: 'tenants',
      // Superadmin tidak melewati scope tenant: keanggotaan eksplisit atau
      // impersonasi yang disuntikkan afterRead yang menentukan jangkauan data.
      userHasAccessToAllTenants: () => false,
      useUsersTenantFilter: false,
      // Koleksi tenant adalah control plane: akses baca diatur sendiri oleh
      // `tenantScopeForUser` (superadmin melihat semua, anggota hanya tenant
      // miliknya). Plugin tidak boleh menyamakan "baca daftar tenant" dengan
      // "akses ke semua dokumen tenant".
      useTenantsCollectionAccess: false,
      useTenantsListFilter: false,
      usersAccessResultOverride: controlPlaneAccessResultOverride,
      tenantsArrayField: {
        // Role tenant dan role layanan disimpan di row keanggotaan tenant,
        // sehingga scope plugin dan kewenangan memakai satu sumber kebenaran.
        arrayFieldAccess: {
          create: ({ req }) => canWriteTenantAssignments(req),
          update: ({ req }) => canWriteTenantAssignments(req),
        },
        tenantFieldAccess: {
          create: ({ req }) => canWriteTenantAssignments(req),
          update: ({ req }) => canWriteTenantAssignments(req),
        },
        rowFields: [
          {
            name: 'tenantRole',
            type: 'select',
            label: 'Role Tenant',
            defaultValue: 'member',
            saveToJWT: true,
            options: ASSIGNABLE_TENANT_ROLES.map((value) => ({
              label:
                value === 'owner'
                  ? 'Manager Utama Tenant'
                  : value === 'branch_manager'
                    ? 'Manager Cabang'
                    : 'Anggota',
              value,
            })),
            filterOptions: tenantRoleFilterOptions,
            access: {
              create: ({ req }) => canWriteTenantAssignments(req),
              update: ({ req }) => canWriteTenantAssignments(req),
            },
          },
          {
            name: 'branch',
            type: 'relationship',
            relationTo: 'branches' as const,
            label: 'Cabang / Subdomain',
            saveToJWT: true,
            admin: {
              description:
                'Wajib tepat satu untuk Manager Cabang. Kosong untuk Manager Utama.',
            },
            access: {
              create: ({ req }) => canWriteTenantAssignments(req),
              update: ({ req }) => canWriteTenantAssignments(req),
            },
          },
          ...(['web-builder', 'legal-cases', 'ecommerce-catalog'] as const).map((module) => [
            {
              name: SERVICE_ROLE_FIELDS[module],
              type: 'select' as const,
              label:
                module === 'web-builder'
                  ? 'Role Web Builder'
                  : module === 'legal-cases'
                    ? 'Role Legal Management'
                    : 'Role E-Commerce',
              saveToJWT: true,
              options: SERVICE_ROLE_VALUES[module].map((value) => ({
                label: value === 'none' ? 'Tanpa akses' : value.replace(/_/g, ' '),
                value,
              })),
              filterOptions: serviceRoleFilterOptions(module),
              access: {
                create: ({ req }: { req: any }) => canWriteTenantAssignments(req),
                update: ({ req }: { req: any }) => canWriteTenantAssignments(req),
              },
            },
            {
              name: SERVICE_SCOPE_FIELDS[module],
              type: 'select' as const,
              label: 'Scope Akses Layanan',
              saveToJWT: true,
              defaultValue: 'tenant',
              options: SERVICE_SCOPES.map((value) => ({
                label: value === 'tenant' ? 'Seluruh cabang tenant' : 'Cabang tertentu',
                value,
              })),
              filterOptions: serviceScopeFilterOptions,
              admin: {
                description:
                  'Diberikan Manager Utama = seluruh cabang. Diberikan Manager Cabang = cabang saja.',
              },
              access: {
                create: ({ req }: { req: any }) => canWriteTenantAssignments(req),
                update: ({ req }: { req: any }) => canWriteTenantAssignments(req),
              },
            },
            {
              name: SERVICE_BRANCH_FIELDS[module],
              type: 'relationship' as const,
              relationTo: 'branches' as const,
              label: 'Cabang Akses Layanan',
              saveToJWT: true,
              filterOptions: serviceBranchFilterOptions,
              admin: {
                description: 'Wajib diisi bila scope layanan = cabang tertentu.',
              },
              access: {
                create: ({ req }: { req: any }) => canWriteTenantAssignments(req),
                update: ({ req }: { req: any }) => canWriteTenantAssignments(req),
              },
            },
          ]).flat(),
        ],
      },
    }),
    nestedDocsPlugin({
      collections: ['pages'],
      generateLabel: (_, doc) => String(doc.title || ''),
      generateURL: (docs) => {
        const slugs = docs.map((doc) => String(doc.slug)).filter(Boolean)
        if (slugs[0] === 'home' || slugs[0] === 'beranda' || slugs[0] === 'index') {
          slugs.shift()
        }
        return slugs.length > 0 ? `/${slugs.join('/')}` : '/'
      },
    }),
    s3Storage({
      enabled: Boolean(
        process.env.R2_BUCKET &&
          process.env.R2_ACCESS_KEY_ID &&
          process.env.R2_SECRET_ACCESS_KEY &&
          process.env.R2_ENDPOINT,
      ),
      collections: {
        media: {
          disablePayloadAccessControl: process.env.R2_PUBLIC_URL ? true : undefined,
          ...(process.env.R2_PUBLIC_URL
            ? {
                generateFileURL: ({ filename, prefix }: { filename: string; prefix?: string }) =>
                  `${process.env.R2_PUBLIC_URL}/${prefix ? `${prefix}/` : ''}${filename}`,
              }
            : {}),
        },
        'legal-documents': {},
      } as any,
      bucket: process.env.R2_BUCKET || '',
      config: {
        credentials: {
          accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
        },
        endpoint: process.env.R2_ENDPOINT || '',
        region: process.env.R2_REGION || 'auto',
        forcePathStyle: true,
      },
    }),
    // MCP mengikuti access control yang sama dengan REST/GraphQL/dashboard.
    mcpPlugin(mcpConfig),
  ],
})
