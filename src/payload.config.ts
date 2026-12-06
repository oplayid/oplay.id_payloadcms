// payload.config.ts
import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

// Koleksi dirakit dari kontrak layanan; lihat src/platform/services.
import { Users } from './collections/shared/Users'
import { CONTROL_PLANE_COLLECTIONS } from './platform/collections'
import { rebuildAccessProjectionTask } from './platform/jobs'
import { SERVICE_COLLECTIONS, SERVICE_MODULE_BY_COLLECTION } from './platform/services'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { nestedDocsPlugin } from '@payloadcms/plugin-nested-docs'
import { multiTenantPlugin } from '@payloadcms/plugin-multi-tenant'
import { s3Storage } from '@payloadcms/storage-s3'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { Config } from './payload-types'
import {
  ASSIGNABLE_TENANT_ROLES,
  GRANTABLE_SERVICE_MODULES,
  SERVICE_BRANCH_FIELDS,
  SERVICE_ROLE_FIELDS,
  SERVICE_ROLE_VALUES,
  SERVICE_SCOPE_FIELDS,
  SERVICE_SCOPES,
  isRequestServiceModuleEnabled,
  isSuperAdmin as isPlatformSuperAdmin,
  type ServiceModule,
} from './access/legal/roles'
import { terapkanBatasLayanan } from './access/serviceScope'
import { localizedLabel } from './i18n/messages'
import { localizedFieldLabel } from './lib/legal/dashboard'
import { mcpConfig } from './plugins/mcp'
import { publicCatalogReadWhere, publicWebReadWhere } from './lib/platform/publicRead'
import { impersonationAllowsControlPlane } from './lib/platform/impersonationTokens'
import { jobControlAccess } from './lib/platform/jobAccess'
import { createEmailAdapter } from './lib/email'
import { bootstrapFirstSuperadmin } from './lib/platform/bootstrapSuperadmin'
import { PlatformBootstrap } from './globals/PlatformBootstrap'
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

/**
 * Lapisan bersama adalah kendali platform: operator platform boleh
 * melihat/mengelola akun, anggota, cabang, media, dan pengalihan lintas ruang
 * kerja. Koleksi layanan (halaman, perkara, produk, ...) tetap memakai cakupan
 * plugin — pengelola platform tidak otomatis menjadi staf ruang kerja.
 */
function controlPlaneAccessResultOverride({ accessKey, accessResult, req }: any) {
  if (!isPlatformSuperAdmin(req?.user)) return accessResult
  if (impersonationAllowsControlPlane(req.user)) return true

  // Sesi terbatas tidak boleh menulis aset/struktur kendali platform. Untuk
  // pembacaan, kembalikan batasan plugin agar tetap terikat ruang kerja aktif.
  if (accessKey === 'read') return accessResult
  return false
}

/**
 * Kendali akses plugin multi-tenant digabungkan dengan modul aktif ruang kerja.
 * Peran saja tidak cukup: ruang kerja tidak boleh memakai layanan yang belum
 * diizinkan pengelola platform.
 */
function serviceModuleAccessOverride(module: ServiceModule, collectionSlug: string) {
  return async ({
    accessKey,
    accessResult,
    req,
    data,
  }: {
    accessKey?: string
    accessResult: any
    req: any
    data?: Record<string, unknown>
  }) => {
    // Tamu publik hanya membaca konten Web Builder yang sudah diterbitkan.
    // Penulisan REST/GraphQL tetap tertutup untuk pengguna anonim.
    if (accessKey === 'read' && module === 'web-builder') {
      const publicWhere = await publicWebReadWhere(req, collectionSlug)
      if (publicWhere) return publicWhere
    }
    if (accessKey === 'read' && module === 'ecommerce-catalog') {
      const publicWhere = await publicCatalogReadWhere(req, collectionSlug)
      if (publicWhere) return publicWhere
    }
    if (!(await isRequestServiceModuleEnabled(req, module))) return false

    // Jalur anonim sudah selesai di atas: konten publik memakai filter host,
    // koleksi non-publik mempertahankan aturan bawaan koleksi. Batas layanan
    // di bawah hanya untuk pengguna login.
    if (!req?.user) return accessResult

    // Legal memakai satu batas ruang kerja/cabang untuk semua jalur akses.
    if (module === 'legal-cases') {
      return terapkanBatasLayanan({ req, module, accessKey, accessResult, data })
    }

    // Web Builder dan E-Commerce memakai batas yang sama. Anggota tenant tanpa
    // grant layanan hanya melihat konten publik; draft dan produk tersembunyi
    // tetap tertutup lewat filter di bawah.
    if (module === 'web-builder' || module === 'ecommerce-catalog') {
      return terapkanBatasLayanan({
        req,
        module,
        accessKey,
        accessResult,
        data,
        collectionSlug,
        allowTenantMemberWithoutGrant: true,
      })
    }

    return accessResult
  }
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
    // Zona waktu yang bisa dipilih di admin. Field tanggal tetap mengikuti
    // zona browser kecuali field diberi `timezone: true`; ini jadi acuan
    // default dan daftar pilihan yang relevan untuk Indonesia.
    timezones: {
      defaultTimezone: 'Asia/Jakarta',
      supportedTimezones: [
        { label: 'WIB — Asia/Jakarta', value: 'Asia/Jakarta' },
        { label: 'WITA — Asia/Makassar', value: 'Asia/Makassar' },
        { label: 'WIT — Asia/Jayapura', value: 'Asia/Jayapura' },
      ],
    },
    components: {
      afterLogin: ['@/components/admin/PocketIDButton'],
    },
  },
  collections: [...CONTROL_PLANE_COLLECTIONS, ...SERVICE_COLLECTIONS],
  globals: [PlatformBootstrap],
  editor: lexicalEditor(),
  secret: payloadSecret,
  // Antarmuka Payload memakai Bahasa Indonesia sebagai fallback; terjemahan
  // bawaan Payload sudah mencakup locale `id`.
  i18n: {
    fallbackLanguage: 'id',
  },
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
  jobs: {
    tasks: [rebuildAccessProjectionTask],
    // Endpoint bawaan Payload memberi akses ke semua user login secara default.
    // Tutup sampai superadmin penuh atau cron yang membawa CRON_SECRET.
    access: {
      run: jobControlAccess,
      queue: jobControlAccess,
      cancel: jobControlAccess,
    },
  },
  sharp,
  onInit: async (payload) => {
    const platformTenant = await ensurePlatformTenant(payload)
    await bootstrapFirstSuperadmin(payload, platformTenant)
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
        // Lapisan bersama dipakai lintas inti, jadi tidak digerbang modul tertentu.
        members: { accessResultOverride: controlPlaneAccessResultOverride },
        branches: { accessResultOverride: controlPlaneAccessResultOverride },
        media: { accessResultOverride: controlPlaneAccessResultOverride },
        redirects: { accessResultOverride: controlPlaneAccessResultOverride },
      } as any,
      tenantsSlug: 'tenants',
      // Pengelola platform tidak melewati cakupan ruang kerja: keanggotaan
      // eksplisit atau akses sementara yang disuntikkan `afterRead` yang
      // menentukan jangkauan data.
      userHasAccessToAllTenants: () => false,
      useUsersTenantFilter: false,
      // Koleksi ruang kerja adalah kendali platform: akses baca diatur sendiri
      // oleh `tenantScopeForUser` (pengelola platform melihat semua, anggota
      // hanya ruang kerjanya). Plugin tidak boleh menyamakan "baca daftar ruang
      // kerja" dengan "akses ke semua dokumen ruang kerja".
      useTenantsCollectionAccess: false,
      useTenantsListFilter: false,
      usersAccessResultOverride: controlPlaneAccessResultOverride,
      tenantsArrayField: {
        // Peran ruang kerja dan peran layanan disimpan pada baris keanggotaan,
        // sehingga cakupan plugin dan kewenangan memakai satu sumber kebenaran.
        // `users.tenants[]` adalah proyeksi turunan dari tenant-memberships
        // dan service-grants. Proyeksi tidak boleh ditulis langsung, termasuk
        // oleh pengelola, agar tidak ada dua jalur penulisan yang bisa diverge.
        // Sinkronisasi internal memakai `overrideAccess: true` dan context flag.
        arrayFieldAccess: {
          create: () => false,
          update: () => false,
        },
        tenantFieldAccess: {
          create: () => false,
          update: () => false,
        },
        rowFields: [
          {
            name: 'tenantRole',
            type: 'select',
            label: localizedLabel('dashboard.access.tenantRole'),
            defaultValue: 'member',
            saveToJWT: true,
            options: ASSIGNABLE_TENANT_ROLES.map((value) => ({
              label: localizedFieldLabel(value),
              value,
            })),
            access: {
              create: () => false,
              update: () => false,
            },
          },
          {
            name: 'branch',
            type: 'relationship',
            relationTo: 'branches' as const,
            label: localizedLabel('admin.fields.branchAccess.label'),
            saveToJWT: true,
            admin: {
              description: localizedLabel('admin.fields.branchAccess.description'),
            },
            access: {
              create: () => false,
              update: () => false,
            },
          },
          // Web Builder dan E-Commerce tidak punya peran staf; wewenangnya
          // turunan dari `tenantRole`. Hanya Legal yang punya grant tersimpan.
          ...GRANTABLE_SERVICE_MODULES.map((module) => [
            {
              name: SERVICE_ROLE_FIELDS[module],
              type: 'select' as const,
              label: localizedLabel('admin.fields.legalRole.label'),
              saveToJWT: true,
              options: SERVICE_ROLE_VALUES[module].map((value) => ({
                label: localizedFieldLabel(value),
                value,
              })),
              access: {
                create: () => false,
                update: () => false,
              },
            },
            {
              name: SERVICE_SCOPE_FIELDS[module],
              type: 'select' as const,
              label: localizedLabel('admin.fields.serviceScope.label'),
              saveToJWT: true,
              defaultValue: 'tenant',
              options: SERVICE_SCOPES.map((value) => ({
                label: localizedLabel(
                  value === 'tenant'
                    ? 'admin.fields.serviceScope.tenant'
                    : 'admin.fields.serviceScope.branch',
                ),
                value,
              })),
              admin: {
                description: localizedLabel('admin.fields.serviceScope.description'),
              },
              access: {
                create: () => false,
                update: () => false,
              },
            },
            {
              name: SERVICE_BRANCH_FIELDS[module],
              type: 'relationship' as const,
              relationTo: 'branches' as const,
              label: localizedLabel('admin.fields.serviceBranch.label'),
              saveToJWT: true,
              admin: {
                description: localizedLabel('admin.fields.serviceBranch.description'),
              },
              access: {
                create: () => false,
                update: () => false,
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
