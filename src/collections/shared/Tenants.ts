// src/collections/Tenants.ts
import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type CollectionConfig } from 'payload'
import {
  isSuperAdmin,
  superAdminFieldOnly,
  tenantScopeForUser,
  userHasTenantAccess,
} from '@/access'
import {
  isRequestTenantOwner,
  LEGAL_ORGANIZATION_LABELS,
  LEGAL_ORGANIZATION_TYPES,
  SERVICE_MODULE_LABELS,
  SERVICE_MODULES,
} from '@/access/legal/roles'
import type { User } from '@/payload-types'
import { isPlatformSubdomain } from '@/lib/webbuilder/urls'
import { emitServiceEvent } from '@/platform/events'
import {
  legalOrganizationTypeForTenantCategory,
  TENANT_CATEGORIES,
  TENANT_ENTITY_GROUPS,
  TENANT_ENTITY_GROUP_LABELS,
  tenantEntityGroupFor,
} from '@/lib/platform/tenantKinds'
import { footerField, navigationField } from '../webBuilder/fields/siteChromeFields'
import { applyTemplateToTenant } from '@/lib/webbuilder/applyTemplate'
import { withTransaction } from '@/lib/webbuilder/transactions'
import { DEFAULT_ENTITLEMENTS, hasWhiteLabelFeature } from '@/lib/platform/entitlements'
import { writeAuditLog } from '@/lib/platform/audit'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import {
  RESERVED_SLUGS,
  TENANT_SLUG_REGEX,
  isReservedPlatformHost,
  isValidTenantSlug,
  slugifyTenantName,
} from '@/lib/webbuilder/site'
import {
  ROOT_TENANT_WHERE,
  isRootTenant,
  isValidCustomDomain,
  normalizeCustomDomain,
} from '@/lib/webbuilder/tenantIdentity'

type CustomDomainEntry = {
  domain?: string | null
  verified?: boolean | null
  isPrimary?: boolean | null
}

type TenantBrandingData = {
  brandName?: string | null
  primaryColor?: string | null
  accentColor?: string | null
  hidePlatformCredit?: boolean | null
}

type TenantData = {
  id?: string
  name?: string | null
  slug?: string | null
  type?: 'platform' | 'individual' | 'corporate' | null
  status?: 'active' | 'suspended' | null
  isRootPlatform?: boolean | null
  enabledModules?: unknown
  legalOrganizationType?: string | null
  workspaceCategory?: string | null
  customDomains?: CustomDomainEntry[] | null
  branding?: TenantBrandingData | null
  whiteLabel?: unknown
  entitlements?: unknown
  codeInjection?: { customCss?: unknown; customJs?: unknown } | null
}

export const Tenants: CollectionConfig = {
  slug: 'tenants',
  admin: {
    group: adminGroupLabel('webBuilder'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'isRootPlatform', 'status', 'updatedAt'],
  },
  access: {
    // Frontend memakai Local API dengan overrideAccess, jadi publik tidak
    // membutuhkan akses REST ke daftar tenant.
    // Non-superadmin hanya boleh melihat/mengubah tenant miliknya sendiri.
    read: ({ req }) => tenantScopeForUser(req.user as User | null),
    create: ({ req }) =>
      isSuperAdmin(req.user as User | null) && impersonationAllowsControlPlane(req.user),
    delete: ({ req }) =>
      isSuperAdmin(req.user as User | null) && impersonationAllowsControlPlane(req.user),
    // Branding tenant dikelola owner tenant; superadmin mengelola control plane
    // tanpa harus menjadi anggota tenant. Scope impersonasi terbatas tidak
    // boleh mewarisi owner buatan sesi untuk mengubah tenant.
    update: ({ req }) => {
      if (isSuperAdmin(req.user as User | null)) {
        return impersonationAllowsControlPlane(req.user)
      }
      return isRequestTenantOwner(req)
    },
  },
  endpoints: [
    {
      // Menyalin template ke tenant: halaman + navbar/footer + tema.
      // Dipakai tombol "Terapkan template" di panel admin.
      path: '/:id/apply-template',
      method: 'post',
      handler: async (req) => {
        const tenantID = String(req.routeParams?.id || '')
        const user = req.user as User | null

        if (!userHasTenantAccess(user, tenantID)) {
          return Response.json(
            { error: 'Anda tidak punya akses ke tenant ini.' },
            { status: 403 },
          )
        }

        let body: { templateId?: unknown; overwrite?: unknown } = {}
        try {
          const parsed = (await req.json?.()) as typeof body | undefined
          if (parsed && typeof parsed === 'object') body = parsed
        } catch {
          return Response.json({ error: 'Body JSON tidak valid.' }, { status: 400 })
        }

        const templateID = typeof body.templateId === 'string' ? body.templateId : ''
        if (!templateID) {
          return Response.json({ error: 'templateId wajib diisi.' }, { status: 400 })
        }

        try {
          // Semua halaman + pembaruan tenant dibuat dalam satu transaksi.
          const result = await withTransaction(req, () =>
            applyTemplateToTenant({
              payload: req.payload,
              tenantID,
              templateID,
              overwrite: body.overwrite === true,
              req,
            }),
          )

          return Response.json(result)
        } catch (error) {
          req.payload.logger.error(
            `Gagal menerapkan template ${templateID} ke tenant ${tenantID}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          )

          return Response.json(
            {
              error:
                error instanceof Error ? error.message : 'Gagal menerapkan template.',
            },
            { status: 400 },
          )
        }
      },
    },
  ],
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, operation, req, context }) => {
        if (context?.skipTenantValidation) return data

        const next = { ...(data as TenantData) }
        const effective: TenantData = {
          ...((originalDoc as TenantData | undefined) || {}),
          ...next,
        }

        const wasRoot = isRootTenant(originalDoc as TenantData | null)
        const wantsRoot =
          next.isRootPlatform === true ||
          next.type === 'platform' ||
          (next.isRootPlatform === undefined && next.type === undefined && wasRoot)

        if (wantsRoot) {
          next.isRootPlatform = true
          effective.isRootPlatform = true
          effective.type = effective.type || 'platform'
          // Perusahaan penyelenggara platform adalah tenant pertama (dogfooding).
          next.workspaceCategory = 'platform'
          effective.workspaceCategory = 'platform'
        } else {
          next.isRootPlatform = false
          effective.isRootPlatform = false
          if (effective.workspaceCategory === 'platform') {
            throw new APIError(
              'Kategori "Platform / internal" hanya dipakai tenant platform/induk.',
              400,
            )
          }
        }

        // Normalisasi handle. Tenant root memakai domain platform dan tidak
        // memerlukan slug publik, tetapi tetap boleh menyimpan slug internal.
        if (!wantsRoot) {
          const rawSlug =
            next.slug !== undefined
              ? next.slug
              : effective.slug || slugifyTenantName(effective.name || '')

          if (rawSlug) {
            const slug = String(rawSlug).trim().toLowerCase()
            if (!TENANT_SLUG_REGEX.test(slug) || RESERVED_SLUGS.has(slug)) {
              throw new APIError(
                'Slug tenant tidak valid. Gunakan huruf kecil, angka, dan tanda hubung. Slug sistem (admin, api, en, profil, dll) tidak boleh dipakai.',
                400,
              )
            }
            next.slug = slug
            effective.slug = slug
          }
        } else if (next.slug) {
          next.slug = String(next.slug).trim().toLowerCase()
          effective.slug = next.slug
        }

        if (operation === 'create' && !wantsRoot && !isValidTenantSlug(effective.slug)) {
          throw new APIError('Slug ruang kerja wajib diisi dan valid.', 400)
        }

        // Hanya boleh ada satu tenant root aktif.
        const rootMarkerTouched =
          next.isRootPlatform !== undefined ||
          next.type !== undefined ||
          next.status !== undefined
        if (rootMarkerTouched && effective.status !== 'suspended') {
          const otherRoots = await req.payload.find({
            collection: 'tenants',
            where: {
              and: [
                ROOT_TENANT_WHERE,
                ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
              ],
            } as never,
            limit: 20,
            depth: 0,
            overrideAccess: true,
            req,
          })
          const activeRoot = (otherRoots.docs as TenantData[]).find(
            (tenant) => tenant.status !== 'suspended',
          )
          if (activeRoot && wantsRoot) {
            throw new APIError('Hanya boleh ada satu ruang kerja platform/induk yang aktif.', 400)
          }
          if (wasRoot && !wantsRoot && !activeRoot) {
            throw new APIError(
              'Tenant platform/root tidak boleh dinonaktifkan selama belum ada pengganti.',
              400,
            )
          }
          if (wasRoot && next.status === 'suspended') {
            throw new APIError('Ruang kerja platform/induk tidak boleh ditangguhkan.', 400)
          }
        }

        // Handle unik antar tenant.
        if (next.slug) {
          const duplicateSlug = await req.payload.find({
            collection: 'tenants',
            where: {
              slug: { equals: next.slug },
              ...(originalDoc?.id ? { id: { not_equals: originalDoc.id } } : {}),
            },
            limit: 1,
            depth: 0,
            overrideAccess: true,
            req,
          })

          if (duplicateSlug.docs.length > 0) {
            throw new APIError('Slug ruang kerja sudah dipakai.', 400)
          }

          if (!wantsRoot) {
            const platformTenant = await req.payload.find({
              collection: 'tenants',
              where: ROOT_TENANT_WHERE as never,
              limit: 1,
              depth: 0,
              overrideAccess: true,
              req,
            })
            const platformID = platformTenant.docs[0]?.id

            const platformPageCollision = await req.payload.find({
              collection: 'pages',
              where: {
                and: [
                  { slug: { equals: next.slug } },
                  { parent: { exists: false } },
                  {
                    or: [
                      ...(platformID ? [{ tenant: { equals: platformID } }] : []),
                      { tenant: { exists: false } },
                    ],
                  },
                ],
              },
              limit: 1,
              depth: 0,
              overrideAccess: true,
              req,
            })

            if (platformPageCollision.docs.length > 0) {
              throw new APIError(
                'Slug ini sudah dipakai halaman platform. Pilih slug tenant lain.',
                400,
              )
            }
          }
        }

        // Custom domain klien. Subdomain platform tidak perlu didaftarkan di sini:
        // `<slug>.<domain platform>` otomatis dikenal oleh resolver host.
        if (next.customDomains !== undefined) {
          const domains = (next.customDomains || []).map((entry) => ({
            ...entry,
            domain: normalizeCustomDomain(entry.domain),
          }))

          const seen = new Set<string>()
          let primaryCount = 0

          for (const entry of domains) {
            if (!isValidCustomDomain(entry.domain)) {
              throw new APIError(
                `Domain "${entry.domain || ''}" tidak valid. Gunakan host tanpa protokol/port, mis. ylbhsikap.or.id.`,
                400,
              )
            }
            if (isPlatformSubdomain(entry.domain) || isReservedPlatformHost(entry.domain)) {
              throw new APIError(
                `Domain "${entry.domain}" adalah subdomain/host platform dan harus memakai slug ruang kerja.`,
                400,
              )
            }
            if (seen.has(entry.domain)) {
              throw new APIError(`Domain "${entry.domain}" duplikat dalam ruang kerja ini.`, 400)
            }
            seen.add(entry.domain)

            if (entry.isPrimary) primaryCount += 1

            const duplicateDomain = await req.payload.find({
              collection: 'tenants',
              where: {
                'customDomains.domain': { equals: entry.domain },
                ...(originalDoc?.id ? { id: { not_equals: originalDoc.id } } : {}),
              },
              limit: 1,
              depth: 0,
              overrideAccess: true,
              req,
            })

            if (duplicateDomain.docs.length > 0) {
              throw new APIError(`Domain "${entry.domain}" sudah dipakai ruang kerja lain.`, 400)
            }
          }

          if (primaryCount > 1) {
            throw new APIError('Hanya boleh ada satu domain kustom utama per ruang kerja.', 400)
          }
          if (domains.length > 0 && primaryCount === 0) {
            domains[0].isPrimary = true
          }

          next.customDomains = domains
        }

        if (next.branding) {
          for (const key of ['primaryColor', 'accentColor'] as const) {
            const value = next.branding[key]
            if (value && !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim())) {
              throw new APIError(`${key} harus berupa kode HEX, misalnya #2563eb.`, 400)
            }
          }
        }

        // Fitur white-label tunduk pada entitlement yang dikunci superadmin.
        if (
          Array.isArray(next.customDomains) &&
          next.customDomains.length > 0 &&
          !hasWhiteLabelFeature(effective, 'customDomain')
        ) {
          throw new APIError('Domain kustom tidak tersedia pada hak akses ruang kerja ini.', 400)
        }
        if (
          next.branding?.hidePlatformCredit === true &&
          !hasWhiteLabelFeature(effective, 'hidePlatformCredit')
        ) {
          throw new APIError(
            'Menyembunyikan kredit platform tidak tersedia pada ruang kerja ini.',
            400,
          )
        }
        const codeInjection = effective.codeInjection as
          | { customCss?: unknown; customJs?: unknown }
          | undefined
        if (
          (codeInjection?.customCss || codeInjection?.customJs) &&
          !hasWhiteLabelFeature(effective, 'customCode')
        ) {
          throw new APIError('CSS/JS kustom tidak tersedia pada hak akses ruang kerja ini.', 400)
        }
        const whiteLabel = effective.whiteLabel as { email?: unknown } | undefined
        if (whiteLabel?.email && !hasWhiteLabelFeature(effective, 'customEmailBranding')) {
          throw new APIError(
            'Penandaan surat elektronik tidak tersedia pada hak akses ruang kerja ini.',
            400,
          )
        }

        // Kategori ruang kerja menentukan bentuk entitas: firma/LBH-OBH adalah
        // badan hukum, UMKM/CV/PT adalah badan usaha. Untuk badan hukum, kategori
        // organisasi hukum dapat diturunkan otomatis sebelum validasi role.
        const categoryLegalType = legalOrganizationTypeForTenantCategory(
          effective.workspaceCategory,
        )
        if (categoryLegalType && !effective.legalOrganizationType) {
          next.legalOrganizationType = categoryLegalType
          effective.legalOrganizationType = categoryLegalType
        } else if (
          categoryLegalType &&
          effective.legalOrganizationType &&
          effective.legalOrganizationType !== categoryLegalType
        ) {
          throw new APIError(
            'Kategori ruang kerja tidak cocok dengan kategori organisasi hukum yang dipilih.',
            400,
          )
        }

        // Layanan hukum memerlukan kategori organisasi sebelum peran utama
        // (mitra pengelola atau direktur) dapat diberikan.
        const activeModules = Array.isArray(effective.enabledModules)
          ? effective.enabledModules.map(String)
          : typeof effective.enabledModules === 'string'
            ? [effective.enabledModules]
            : []
        if (activeModules.includes('legal-cases') && !effective.legalOrganizationType) {
          throw new APIError(
            'Pilih kategori organisasi hukum (Firma Hukum atau LBH/OBH) sebelum mengaktifkan modul Legal Management.',
            400,
          )
        }
        if (
          effective.legalOrganizationType &&
          !(LEGAL_ORGANIZATION_TYPES as readonly string[]).includes(effective.legalOrganizationType)
        ) {
          throw new APIError('Kategori organisasi hukum tidak dikenal.', 400)
        }

        return next
      },
    ],
    afterChange: [
      async ({ doc, operation, previousDoc, req }) => {
        if (req.context?.skipAuditLog !== true) {
          const sensitiveKeys = ['enabledModules', 'legalOrganizationType', 'customDomains', 'branding', 'whiteLabel', 'entitlements', 'codeInjection'] as const
          const changed = sensitiveKeys.some((key) =>
            JSON.stringify((previousDoc as Record<string, unknown> | undefined)?.[key] ?? null) !==
            JSON.stringify((doc as Record<string, unknown>)[key] ?? null),
          )
          if (changed) {
            await writeAuditLog({
              action: operation === 'create' ? 'tenant.create' : 'tenant.update',
              tenant: doc,
              targetCollection: 'tenants',
              targetID: doc.id,
              before: sensitiveKeys.reduce(
                (acc, key) => ({ ...acc, [key]: (previousDoc as Record<string, unknown> | undefined)?.[key] ?? null }),
                {} as Record<string, unknown>,
              ),
              after: sensitiveKeys.reduce(
                (acc, key) => ({ ...acc, [key]: (doc as Record<string, unknown>)[key] ?? null }),
                {} as Record<string, unknown>,
              ),
              req,
            })
          }
        }

        if (operation === 'create') {
          const tenantId = (doc as { id?: string }).id
          if (tenantId) {
            try {
              const existing = await req.payload.find({
                collection: 'branches',
                where: {
                  and: [{ tenant: { equals: tenantId } }, { isMainBranch: { equals: true } }],
                },
                limit: 1,
                depth: 0,
                overrideAccess: true,
                req,
              })
              if (existing.docs.length === 0) {
                await req.payload.create({
                  collection: 'branches',
                  data: {
                    tenant: tenantId,
                    name: 'Kantor Pusat',
                    slug: 'kantor-pusat',
                    isMainBranch: true,
                  } as never,
                  overrideAccess: true,
                  req,
                })
                await emitServiceEvent('shared.branch.changed')
              }
            } catch (e) {
              req.payload.logger.error(
                `Gagal membuat cabang default untuk tenant ${tenantId}: ${e instanceof Error ? e.message : String(e)}`,
              )
            }
          }
        }
        await emitServiceEvent('shared.tenant.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
    afterDelete: [
      async ({ id, req }) => {
        await emitServiceEvent('shared.tenant.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
        try {
          await req.payload.delete({
            collection: 'redirects',
            where: { tenant: { equals: id } },
            overrideAccess: true,
            req,
          })
        } catch (error) {
          req.payload.logger.error(
            `Gagal menghapus redirect tenant ${id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          )
        }
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      label: 'Nama ruang kerja / merek',
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      label: 'Penanda ruang kerja',
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
        description:
          'Subdomain default tenant, mis. "faishal" -> faishal.<domain platform>. Juga dipakai untuk akses subpath /faishal.',
      },
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'individual',
      index: true,
      options: [
        { label: 'Platform / induk', value: 'platform' },
        { label: 'Individu', value: 'individual' },
        { label: 'Korporasi', value: 'corporate' },
      ],
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
        description:
          'Legacy: gunakan "Tenant platform/root" untuk menandai root. Tipe tidak lagi menentukan alamat domain.',
      },
    },
    {
      name: 'isRootPlatform',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      label: 'Ruang kerja platform/induk',
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
        description:
          'Hanya boleh ada satu tenant aktif dengan opsi ini. Tenant ini melayani domain utama platform (SERVER_URL).',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      index: true,
      options: [
        { label: 'Aktif', value: 'active' },
        { label: 'Ditangguhkan', value: 'suspended' },
      ],
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'workspaceCategory',
      type: 'select',
      defaultValue: 'company-profile',
      label: 'Kategori ruang kerja',
      options: TENANT_CATEGORIES.map(({ label, value }) => ({ label, value })),
      admin: {
        position: 'sidebar',
        description:
          'Bentuk entitas dan konteks layanan: platform/internal, badan hukum (firma/LBH-OBH), atau badan usaha (UMKM/CV/PT).',
      },
    },
    {
      name: 'entityGroup',
      type: 'select',
      label: 'Jenis entitas',
      virtual: true,
      options: TENANT_ENTITY_GROUPS.map((value) => ({
        label: TENANT_ENTITY_GROUP_LABELS[value],
        value,
      })),
      hooks: {
        afterRead: [({ siblingData }) => tenantEntityGroupFor(siblingData.workspaceCategory)],
      },
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Diturunkan dari kategori ruang kerja; tidak disimpan ke database.',
      },
    },
    {
      name: 'enabledModules',
      type: 'select',
      hasMany: true,
      defaultValue: ['web-builder'],
      label: 'Modul Aktif',
      options: SERVICE_MODULES.map((value) => ({
        label: SERVICE_MODULE_LABELS[value],
        value,
      })),
      admin: {
        position: 'sidebar',
      },
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
    },
    {
      name: 'legalOrganizationType',
      type: 'select',
      label: 'Kategori organisasi hukum',
      options: LEGAL_ORGANIZATION_TYPES.map((value) => ({
        label: LEGAL_ORGANIZATION_LABELS[value],
        value,
      })),
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
        condition: (data) =>
          Array.isArray(data?.enabledModules)
            ? data.enabledModules.includes('legal-cases')
            : data?.enabledModules === 'legal-cases',
        description:
          'Wajib dipilih sebelum peran utama hukum diberikan. Firma Hukum memakai struktur mitra pengelola dan pengacara senior; LBH/OBH memakai direktur, pengacara publik, bendahara, dan administrasi.',
      },
    },
    {
      name: 'hasMultipleBranches',
      type: 'checkbox',
      defaultValue: false,
      label: 'Memiliki banyak cabang',
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'customDomains',
      type: 'array',
      labels: { singular: 'Custom Domain', plural: 'Custom Domains' },
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        description:
          'Domain milik klien yang dipetakan ke tenant ini. Centang "Terverifikasi" setelah DNS diarahkan ke platform; domain belum terverifikasi tidak melayani publik.',
      },
      fields: [
        {
          name: 'domain',
          type: 'text',
          required: true,
          // Uniknya divalidasi hook beforeValidate (lintas tenant). Menaruh
          // `unique` pada field di dalam array membuat Payload menganggap
          // tenant tanpa custom domain sebagai duplikat dan menolak create.
          index: true,
          label: 'Domain',
          admin: {
            description:
              'Host tanpa protokol/port, mis. ylbhsikap.or.id atau www.ylbhsikap.or.id',
          },
        },
        {
          name: 'verified',
          type: 'checkbox',
          defaultValue: false,
          label: 'Terverifikasi',
          admin: {
            description: 'Hanya domain terverifikasi yang dikenal resolver publik.',
          },
        },
        {
          name: 'isPrimary',
          type: 'checkbox',
          defaultValue: false,
          label: 'Domain utama (canonical)',
        },
      ],
    },
    {
      name: 'branding',
      type: 'group',
      label: 'Penandaan merek sendiri',
      admin: {
        description:
          'Identitas visual tenant untuk situs publik, /login, dan seluruh dashboard.',
      },
      fields: [
        {
          name: 'brandName',
          type: 'text',
          label: 'Nama merek',
          admin: {
            description:
              'Menggantikan nama platform pada judul peramban, halaman masuk, dan bilah dasbor.',
          },
        },
        {
          name: 'logoLight',
          type: 'upload',
          relationTo: 'media',
          label: 'Logo (terang)',
        },
        {
          name: 'logoDark',
          type: 'upload',
          relationTo: 'media',
          label: 'Logo (gelap)',
        },
        {
          name: 'favicon',
          type: 'upload',
          relationTo: 'media',
          label: 'Favicon',
        },
        {
          name: 'primaryColor',
          type: 'text',
          label: 'Warna Primer',
          admin: { description: 'Kode HEX, mis. #2563eb.' },
        },
        {
          name: 'accentColor',
          type: 'text',
          label: 'Warna Aksen',
          admin: { description: 'Kode HEX, mis. #f59e0b.' },
        },
        {
          name: 'hidePlatformCredit',
          type: 'checkbox',
          defaultValue: false,
          label: 'Sembunyikan kredit platform',
          admin: {
            description: 'Menyembunyikan tanda "Dikelola oleh" di bawah situs dan halaman masuk.',
          },
        },
      ],
    },
    {
      name: 'whiteLabel',
      type: 'group',
      label: 'Penandaan merek lanjutan',
      admin: {
        description:
          'Branding halaman login, email transaksional, dan dukungan. Fitur tertentu dapat dikunci superadmin lewat Entitlement.',
      },
      fields: [
        {
          name: 'poweredByLabel',
          type: 'text',
          label: 'Teks pengganti kredit platform',
          admin: {
            description: 'Teks pengganti kredit platform, mis. "Dikelola oleh OPLAY.ID".',
          },
        },
        {
          name: 'login',
          type: 'group',
          label: 'Halaman masuk',
          fields: [
            { name: 'title', type: 'text', label: 'Judul' },
            { name: 'subtitle', type: 'textarea', label: 'Subjudul' },
            {
              name: 'background',
              type: 'upload',
              relationTo: 'media',
              label: 'Gambar Latar',
            },
          ],
        },
        {
          name: 'email',
          type: 'group',
          label: 'Surat elektronik transaksional',
          fields: [
            { name: 'fromName', type: 'text', label: 'Nama Pengirim' },
            { name: 'fromAddress', type: 'text', label: 'Alamat Pengirim' },
            { name: 'replyTo', type: 'text', label: 'Alamat balasan' },
            {
              name: 'logo',
              type: 'upload',
              relationTo: 'media',
              label: 'Logo surat elektronik',
            },
          ],
        },
        {
          name: 'support',
          type: 'group',
          label: 'Dukungan',
          fields: [
            { name: 'email', type: 'text', label: 'Surat elektronik dukungan' },
            { name: 'url', type: 'text', label: 'Alamat dukungan' },
            { name: 'docsUrl', type: 'text', label: 'Alamat dokumentasi' },
          ],
        },
        {
          name: 'locale',
          type: 'select',
          defaultValue: 'id',
          options: [
            { label: 'Bahasa Indonesia', value: 'id' },
            { label: 'English', value: 'en' },
          ],
        },
        {
          name: 'timezone',
          type: 'text',
          defaultValue: 'Asia/Jakarta',
          label: 'Zona Waktu',
        },
      ],
    },
    {
      name: 'entitlements',
      type: 'group',
      label: 'Kuota dan hak akses (pengelola platform)',
      defaultValue: DEFAULT_ENTITLEMENTS,
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
        description:
          'Batasan paket internal. 0 berarti tidak dibatasi. Belum terhubung ke billing.',
      },
      fields: [
        { name: 'maxUsers', type: 'number', defaultValue: 0, label: 'Maks. Anggota' },
        { name: 'maxBranches', type: 'number', defaultValue: 0, label: 'Maks. Cabang' },
        { name: 'maxStorageMB', type: 'number', defaultValue: 0, label: 'Maks. penyimpanan (MB)' },
        {
          name: 'mcpEnabled',
          type: 'checkbox',
          defaultValue: true,
          label: 'Aktifkan MCP',
        },
        {
          name: 'whiteLabelFeatures',
          type: 'group',
          label: 'Fitur penandaan merek sendiri',
          defaultValue: DEFAULT_ENTITLEMENTS.whiteLabelFeatures,
          fields: [
            {
              name: 'customDomain',
              type: 'checkbox',
              defaultValue: true,
              label: 'Domain kustom',
            },
            {
              name: 'hidePlatformCredit',
              type: 'checkbox',
              defaultValue: true,
              label: 'Sembunyikan kredit platform',
            },
            {
              name: 'customCode',
              type: 'checkbox',
              defaultValue: true,
              label: 'CSS/JS kustom',
            },
            {
              name: 'customEmailBranding',
              type: 'checkbox',
              defaultValue: true,
              label: 'Penandaan surat elektronik',
            },
          ],
        },
      ],
    },
    {
      name: 'templateApplier',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: {
          Field: '@/components/admin/ApplyTemplateField',
        },
      },
    },
    {
      name: 'defaultLayoutMode',
      type: 'select',
      defaultValue: 'inherit',
      label: 'Tata letak halaman bawaan',
      options: [
        { label: 'Ikuti situs (bilah navigasi dan bawah otomatis)', value: 'inherit' },
        { label: 'Kanvas penuh (halaman atur sendiri)', value: 'canvas' },
        { label: 'Polos (tanpa bilah navigasi dan bawah)', value: 'bare' },
      ],
      admin: {
        position: 'sidebar',
        description:
          'Dipakai halaman yang tidak memilih layout sendiri. "Kanvas penuh" cocok untuk situs yang ingin navbar/footer di dalam blok halaman.',
      },
    },
    navigationField,
    footerField,
    {
      name: 'codeInjection',
      type: 'group',
      label: 'Sisipan kode (pengelola platform)',
      admin: {
        description:
          'CSS/JS kustom untuk seluruh situs tenant ini (analytics, pixel, font kustom). Hanya superadmin yang dapat mengubah.',
      },
      fields: [
        {
          name: 'customCss',
          type: 'code',
          label: 'CSS kustom',
          access: {
            create: superAdminFieldOnly,
            update: superAdminFieldOnly,
          },
          admin: { language: 'css' },
        },
        {
          name: 'customJs',
          type: 'code',
          label: 'JavaScript kustom',
          access: {
            create: superAdminFieldOnly,
            update: superAdminFieldOnly,
          },
          admin: {
            language: 'javascript',
            description: 'Dijalankan setelah halaman dimuat. Gunakan dengan hati-hati.',
          },
        },
      ],
    },
    {
      name: 'favicon',
      type: 'text',
      label: 'URL Favicon',
      admin: {
        description:
          'URL favicon untuk seluruh halaman tenant ini, contoh /images/favicon.ico atau URL CDN.',
      },
    },
    {
      name: 'themePreset',
      type: 'text',
      label: 'Tema aktif (slug)',
      admin: {
        description:
          'Isi dengan slug dokumen Themes. Template akan menimpa nilai ini bila opsi overwrite theme dicentang.',
      },
    },
    {
      name: 'defaultThemePreset',
      type: 'text',
      label: 'Tema bawaan instansi (ruang kerja platform)',
      access: {
        create: superAdminFieldOnly,
        update: superAdminFieldOnly,
      },
      admin: {
        position: 'sidebar',
        description:
          'Dipakai sebagai fallback tema global bila tenant tidak punya tema. Biasanya diisi di tenant platform/root.',
      },
    },
    {
      name: 'seo',
      type: 'group',
      label: 'SEO bawaan ruang kerja',
      fields: [
        { name: 'title', type: 'text', label: 'Judul bawaan' },
        { name: 'description', type: 'textarea', label: 'Deskripsi bawaan' },
        {
          name: 'noIndex',
          type: 'checkbox',
          defaultValue: false,
          label: 'Jangan indeks situs ini',
        },
      ],
    },
  ],
}
