import 'server-only'

import { hasServiceRoleForTenant } from '@/access/legal/roles'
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

export const ECOM_DASH_SLUGS = ['products', 'product-categories', 'catalog-inquiries'] as const
export type EcomDashSlug = (typeof ECOM_DASH_SLUGS)[number]

export type ColumnKind = 'text' | 'primary' | 'badge' | 'money' | 'date' | 'relation' | 'bool'
export type ColumnMeta = { name: string; label: string; kind: ColumnKind; sortable?: boolean }

export type CollectionMeta = {
  slug: EcomDashSlug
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
}

const CATALOG_VIEW_ROLES = ['marketing']
const CATALOG_EDIT_ROLES = ['marketing']

const BASE_META: Record<
  EcomDashSlug,
  Omit<CollectionMeta, 'viewRoles' | 'createRoles' | 'deleteRoles'>
> = {
  products: {
    slug: 'products',
    label: 'Produk',
    singular: 'Produk',
    description: 'Katalog produk UMKM lengkap dengan harga, stok, gambar, dan tautan WhatsApp.',
    titleField: 'name',
    defaultSort: '-updatedAt',
    searchFields: ['name', 'slug', 'sku'],
    filter: { name: 'stockStatus', label: 'Status Stok', options: ['in-stock', 'pre-order', 'out-of-stock'] },
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'category', label: 'Kategori', kind: 'relation' },
      { name: 'price', label: 'Harga', kind: 'money', sortable: true },
      { name: 'stockStatus', label: 'Stok', kind: 'badge' },
      { name: 'isFeatured', label: 'Unggulan', kind: 'bool' },
    ],
  },
  'product-categories': {
    slug: 'product-categories',
    label: 'Kategori Produk',
    singular: 'Kategori Produk',
    description: 'Kelola kategori katalog.',
    titleField: 'name',
    defaultSort: 'name',
    searchFields: ['name', 'slug'],
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'slug', label: 'Slug', kind: 'text' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
  },
  'catalog-inquiries': {
    slug: 'catalog-inquiries',
    label: 'Pertanyaan Masuk',
    singular: 'Pertanyaan',
    description: 'Lead/pertanyaan dari katalog yang masuk lewat WhatsApp.',
    titleField: 'customerName',
    defaultSort: '-createdAt',
    searchFields: ['customerName', 'customerPhone'],
    filter: { name: 'status', label: 'Status', options: ['new', 'contacted', 'completed'] },
    columns: [
      { name: 'customerName', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'customerPhone', label: 'Telepon', kind: 'text' },
      { name: 'product', label: 'Produk', kind: 'relation' },
      { name: 'status', label: 'Status', kind: 'badge' },
      { name: 'createdAt', label: 'Dibuat', kind: 'date', sortable: true },
    ],
  },
}

export const COLLECTION_META: Record<EcomDashSlug, CollectionMeta> = Object.fromEntries(
  ECOM_DASH_SLUGS.map((slug) => [
    slug,
    {
      ...BASE_META[slug],
      viewRoles: CATALOG_VIEW_ROLES,
      createRoles: CATALOG_EDIT_ROLES,
      deleteRoles: CATALOG_EDIT_ROLES,
    },
  ]),
) as Record<EcomDashSlug, CollectionMeta>

export function resolveSlug(value: string | undefined): EcomDashSlug | null {
  if (!value) return null
  return (ECOM_DASH_SLUGS as readonly string[]).includes(value) ? (value as EcomDashSlug) : null
}

export function canView(
  slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(
    user,
    'ecommerce-catalog',
    COLLECTION_META[slug].viewRoles,
    tenantID,
    branchID,
  )
}

export function canCreate(
  slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(
    user,
    'ecommerce-catalog',
    COLLECTION_META[slug].createRoles,
    tenantID,
    branchID,
  )
}

export function canDelete(
  slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(
    user,
    'ecommerce-catalog',
    COLLECTION_META[slug].deleteRoles,
    tenantID,
    branchID,
  )
}

export function canEdit(
  slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(
    user,
    'ecommerce-catalog',
    COLLECTION_META[slug].createRoles,
    tenantID,
    branchID,
  )
}

export function getFormFields(
  slug: EcomDashSlug,
  payload: any,
  options: { collection?: any } = {},
): DashboardFieldView[] {
  const collection = options.collection ?? getCollection(payload, slug)
  return deriveFormFields(collection, slug, {
    includeStatus: true,
    includePassword: false,
  })
}

export async function getDocumentFormData(
  slug: EcomDashSlug,
  id: string | null,
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
) {
  const collection = getCollection(payload, slug)
  const fields = getFormFields(slug, payload, { collection })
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

  const relations = [...new Set(fields.filter((field) => field.relationTo).map((field) => field.relationTo!))]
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

export function ecomScopeWhere(
  slug: EcomDashSlug,
  where: any,
  context: DashboardTenantContext,
  user: unknown,
) {
  return scopeWhere(slug, where, context, user)
}

export { getDashboardTenantContext }
