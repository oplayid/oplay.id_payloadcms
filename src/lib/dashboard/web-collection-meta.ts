import 'server-only'

import { isSuperAdmin } from '@/access'
import { hasManagerServiceRoleForTenant, isTenantOwner } from '@/access/legal/roles'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import {
  deriveFormFields,
  findDashboardDocumentByID,
  getCollection,
  getDashboardRelationshipOptions,
  getDashboardTenantContext,
  scopeWhere,
  type DashboardFieldView,
  type DashboardTenantContext,
  type RelationshipOption,
} from '@/lib/dashboardCrud'

export const WEB_DASH_SLUGS = [
  'pages',
  'posts',
  'events',
  'members',
  'branches',
  'themes',
  'templates',
  'media',
  'redirects',
  'guests',
  'tenants',
] as const
export type WebDashSlug = (typeof WEB_DASH_SLUGS)[number]

export type ColumnKind = 'text' | 'primary' | 'badge' | 'money' | 'date' | 'relation' | 'bool'
export type ColumnMeta = { name: string; label: string; kind: ColumnKind; sortable?: boolean }

export type CollectionMeta = {
  slug: WebDashSlug
  label: string
  singular: string
  description: string
  titleField: string
  defaultSort: string
  searchFields: string[]
  filter?: { name: string; label: string; options: string[] }
  columns: ColumnMeta[]
  viewRoles: string[]
  createRoles: string[]
  deleteRoles: string[]
  global?: boolean
}

// Web Builder tidak punya peran staf: wewenang dihitung dari `tenantRole`.
// Array peran dipertahankan agar bentuk metadata dashboard tetap seragam.
const WEB_MANAGER_ROLES: string[] = []

/** Tema/template adalah aset platform global; hanya superadmin yang mengubah. */
const GLOBAL_CONFIG_SLUGS = new Set<WebDashSlug>(['themes', 'templates'])

/** Konfigurasi tenant (redirect/identitas) untuk superadmin / owner tenant. */
const DOMAIN_CONFIG_SLUGS = new Set<WebDashSlug>(['redirects', 'tenants'])

function bypassesWebServiceRole(slug: WebDashSlug, user: unknown): boolean {
  return (
    isSuperAdmin(user) &&
    impersonationAllowsControlPlane(user) &&
    (GLOBAL_CONFIG_SLUGS.has(slug) || DOMAIN_CONFIG_SLUGS.has(slug))
  )
}

/** Field-level access yang hanya boleh diubah superadmin pada koleksi tenants. */
export const TENANT_SUPERADMIN_ONLY_FIELDS = new Set([
  'slug',
  'type',
  'isRootPlatform',
  'status',
  'customDomains',
  'enabledModules',
  'legalOrganizationType',
  'defaultThemePreset',
  'codeInjection.customCss',
  'codeInjection.customJs',
])

const BASE_META: Record<
  WebDashSlug,
  Omit<CollectionMeta, 'viewRoles' | 'createRoles' | 'deleteRoles'>
> = {
  pages: {
    slug: 'pages',
    label: 'Halaman',
    singular: 'Halaman',
    description: 'Halaman website beserta susunan blok kanvas dan status publikasi.',
    titleField: 'title',
    defaultSort: '-updatedAt',
    searchFields: ['title', 'slug'],
    filter: { name: 'status', label: 'Status', options: ['draft', 'published'] },
    columns: [
      { name: 'title', label: 'Judul', kind: 'primary', sortable: true },
      { name: 'slug', label: 'Slug', kind: 'text' },
      { name: 'status', label: 'Status', kind: 'badge', sortable: true },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  posts: {
    slug: 'posts',
    label: 'Postingan',
    singular: 'Postingan',
    description: 'Artikel dan konten blog, termasuk isi artikel dan gambar utama.',
    titleField: 'title',
    defaultSort: '-publishedAt',
    searchFields: ['title', 'slug'],
    columns: [
      { name: 'title', label: 'Judul', kind: 'primary', sortable: true },
      { name: 'slug', label: 'Slug', kind: 'text' },
      { name: 'publishedAt', label: 'Terbit', kind: 'date', sortable: true },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  events: {
    slug: 'events',
    label: 'Acara',
    singular: 'Acara',
    description: 'Event dan undangan beserta data tamu.',
    titleField: 'title',
    defaultSort: '-startDate',
    searchFields: ['title', 'slug'],
    columns: [
      { name: 'title', label: 'Judul', kind: 'primary', sortable: true },
      { name: 'startDate', label: 'Mulai', kind: 'date', sortable: true },
      { name: 'location', label: 'Lokasi', kind: 'text' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  members: {
    slug: 'members',
    label: 'Anggota',
    singular: 'Anggota',
    description: 'Profil tim/anggota yang tampil di website.',
    titleField: 'name',
    defaultSort: 'order',
    searchFields: ['name', 'slug', 'position'],
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'position', label: 'Jabatan', kind: 'text' },
      { name: 'showOnWebsite', label: 'Tampil di web', kind: 'bool' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  branches: {
    slug: 'branches',
    label: 'Cabang',
    singular: 'Cabang',
    description: 'Jaringan kantor/cabang tenant yang tampil di website dan modul lain.',
    titleField: 'name',
    defaultSort: 'name',
    searchFields: ['name', 'city', 'slug'],
    columns: [
      { name: 'name', label: 'Nama Cabang', kind: 'primary', sortable: true },
      { name: 'city', label: 'Kota', kind: 'text', sortable: true },
      { name: 'phone', label: 'Telepon', kind: 'text' },
      { name: 'isMainBranch', label: 'Cabang Utama', kind: 'bool' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  themes: {
    slug: 'themes',
    label: 'Tema',
    singular: 'Tema',
    description: 'Tema global berupa konfigurasi warna, font, dan efek.',
    titleField: 'name',
    defaultSort: '-updatedAt',
    searchFields: ['name', 'slug'],
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'slug', label: 'Slug', kind: 'text' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
    global: true,
  },
  templates: {
    slug: 'templates',
    label: 'Template Situs',
    singular: 'Template',
    description: 'Starter halaman, navbar/footer, dan tema untuk tenant baru.',
    titleField: 'name',
    defaultSort: '-updatedAt',
    searchFields: ['name', 'slug'],
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'slug', label: 'Slug', kind: 'text' },
      { name: 'category', label: 'Kategori', kind: 'badge' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
    global: true,
  },
  media: {
    slug: 'media',
    label: 'Media',
    singular: 'Berkas',
    description: 'Gambar dan dokumen yang dipakai di seluruh layanan.',
    titleField: 'filename',
    defaultSort: '-createdAt',
    searchFields: ['filename', 'alt'],
    columns: [
      { name: 'filename', label: 'Nama Berkas', kind: 'primary', sortable: true },
      { name: 'alt', label: 'Teks Alternatif', kind: 'text' },
      { name: 'mimeType', label: 'Jenis', kind: 'text' },
      { name: 'createdAt', label: 'Diunggah', kind: 'date', sortable: true },
    ],
  },
  redirects: {
    slug: 'redirects',
    label: 'Redirect',
    singular: 'Redirect',
    description: 'Pengalihan URL lama ke halaman baru.',
    titleField: 'from',
    defaultSort: '-updatedAt',
    searchFields: ['from', 'to'],
    columns: [
      { name: 'from', label: 'Dari', kind: 'primary', sortable: true },
      { name: 'to', label: 'Ke', kind: 'text' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  guests: {
    slug: 'guests',
    label: 'Tamu Undangan',
    singular: 'Tamu',
    description: 'Daftar tamu undangan dan status RSVP.',
    titleField: 'name',
    defaultSort: 'name',
    searchFields: ['name', 'phone', 'email', 'linkSlug', 'invitationCode'],
    filter: { name: 'rsvpStatus', label: 'RSVP', options: ['pending', 'attending', 'declined'] },
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'event', label: 'Acara', kind: 'relation' },
      { name: 'rsvpStatus', label: 'RSVP', kind: 'badge', sortable: true },
      { name: 'pax', label: 'Jumlah', kind: 'text' },
      { name: 'disabled', label: 'Nonaktif', kind: 'bool' },
    ],
  },
  tenants: {
    slug: 'tenants',
    label: 'Identitas & Branding',
    singular: 'Tenant',
    description: 'Nama situs, logo, warna, domain, modul, dan pengaturan tampilan tenant.',
    titleField: 'name',
    defaultSort: 'name',
    searchFields: ['name', 'slug'],
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'slug', label: 'Slug', kind: 'text' },
      { name: 'status', label: 'Status', kind: 'badge', sortable: true },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
}

/**
 * Role arrays are derived once here so menu, list route and server actions all
 * consume the same service-category permissions.
 */
export const COLLECTION_META: Record<WebDashSlug, CollectionMeta> = Object.fromEntries(
  WEB_DASH_SLUGS.map((slug) => [
    slug,
    {
      ...BASE_META[slug],
      viewRoles: WEB_MANAGER_ROLES,
      createRoles: WEB_MANAGER_ROLES,
      deleteRoles: WEB_MANAGER_ROLES,
    },
  ]),
) as Record<WebDashSlug, CollectionMeta>

export function resolveSlug(value: string | undefined): WebDashSlug | null {
  if (!value) return null
  return (WEB_DASH_SLUGS as readonly string[]).includes(value) ? (value as WebDashSlug) : null
}

/** Aset global hanya superadmin; identitas/redirect tenant juga untuk owner. */
function canManageWebScope(
  slug: WebDashSlug,
  user: unknown,
  tenantID?: string | null,
): boolean {
  if (GLOBAL_CONFIG_SLUGS.has(slug)) return isSuperAdmin(user)
  if (DOMAIN_CONFIG_SLUGS.has(slug)) return isSuperAdmin(user) || isTenantOwner(user, tenantID)
  return true
}

export function canView(
  slug: WebDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!canManageWebScope(slug, user, tenantID)) return false
  if (bypassesWebServiceRole(slug, user)) return true
  return hasManagerServiceRoleForTenant(user, 'web-builder', tenantID, branchID)
}

export function canCreate(
  slug: WebDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!canManageWebScope(slug, user, tenantID)) return false
  if (bypassesWebServiceRole(slug, user)) return true
  return hasManagerServiceRoleForTenant(user, 'web-builder', tenantID, branchID)
}

export function canDelete(
  slug: WebDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!canManageWebScope(slug, user, tenantID)) return false
  if (bypassesWebServiceRole(slug, user)) return true
  return hasManagerServiceRoleForTenant(user, 'web-builder', tenantID, branchID)
}

export function canEdit(
  slug: WebDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!canManageWebScope(slug, user, tenantID)) return false
  if (bypassesWebServiceRole(slug, user)) return true
  return hasManagerServiceRoleForTenant(user, 'web-builder', tenantID, branchID)
}

export function getFormFields(
  slug: WebDashSlug,
  payload: any,
  options: { id?: string | null; collection?: any; user?: unknown; locale?: string | null } = {},
): DashboardFieldView[] {
  const collection = options.collection ?? getCollection(payload, slug)
  const derived = deriveFormFields(collection, slug, {
    includeStatus: true,
    includePassword: false,
    locale: options.locale,
  })

  // AdvancedHTML mengeksekusi HTML/CSS/JS mentah. Hook Pages.beforeValidate
  // tetap menjadi pertahanan akhir; di UI kita sembunyikan lebih awal agar
  // owner/branch manager tidak diberi opsi yang pasti ditolak.
  const fields = derived.map((field) =>
    field.blockSchemas && !isSuperAdmin(options.user)
      ? { ...field, blockSchemas: field.blockSchemas.filter((block) => block.type !== 'AdvancedHTML') }
      : field,
  )

  if (slug === 'tenants' && !isSuperAdmin(options.user)) {
    return fields.filter((field) => !TENANT_SUPERADMIN_ONLY_FIELDS.has(field.name))
  }

  return fields
}

export async function getDocumentFormData(
  slug: WebDashSlug,
  id: string | null,
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
) {
  const collection = getCollection(payload, slug)
  const fields = getFormFields(slug, payload, {
    id,
    collection,
    user,
    locale: context.locale,
  })
  const doc = id
    ? ((await findDashboardDocumentByID({
        payload,
        user,
        context,
        slug,
        id,
        depth: 1,
      })) ?? {})
    : {}

  // Field di dalam blok juga memakai renderer yang sama, jadi opsi
  // relationship/upload-nya harus ikut dimuat.
  const relationNames = new Set<string>()
  const collectRelations = (items: DashboardFieldView[]) => {
    for (const field of items) {
      if (field.relationTo) relationNames.add(field.relationTo)
      for (const schema of field.blockSchemas ?? []) collectRelations(schema.fields)
    }
  }
  collectRelations(fields)

  const relations = [...relationNames]
  const pairs = await Promise.all(
    relations.map(async (relationTo) => [
      relationTo,
      await getDashboardRelationshipOptions({ payload, user, context, relationTo }),
    ] as const),
  )

  return { fields, doc: doc as Record<string, unknown>, relationOptions: Object.fromEntries(pairs) }
}

export async function getRelationshipOptions(
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
  relationTo: string,
): Promise<RelationshipOption[]> {
  return getDashboardRelationshipOptions({ payload, user, context, relationTo })
}

export function webScopeWhere(
  slug: WebDashSlug,
  where: any,
  context: DashboardTenantContext,
  user: unknown,
) {
  return scopeWhere(slug, where, context, user)
}

export { getDashboardTenantContext }
