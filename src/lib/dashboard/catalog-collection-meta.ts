import 'server-only'

import { hasManagerServiceRoleForTenant } from '@/access/legal/roles'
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

// E-Commerce tidak punya peran staf: wewenang dihitung dari `tenantRole`.
const CATALOG_MANAGER_ROLES: string[] = []

const BASE_META: Record<
  EcomDashSlug,
  Omit<CollectionMeta, 'viewRoles' | 'createRoles' | 'deleteRoles'>
> = {
  products: {
    slug: 'products',
    label: 'ecommerce.dashboard.collections.products.label',
    singular: 'ecommerce.dashboard.collections.products.singular',
    description: 'ecommerce.dashboard.collections.products.description',
    titleField: 'name',
    defaultSort: '-updatedAt',
    searchFields: ['name', 'slug', 'sku'],
    filter: { name: 'stockStatus', label: 'ecommerce.dashboard.filters.stockStatus', options: ['in-stock', 'pre-order', 'out-of-stock'] },
    columns: [
      { name: 'name', label: 'ecommerce.dashboard.fields.name', kind: 'primary', sortable: true },
      { name: 'category', label: 'ecommerce.dashboard.fields.category', kind: 'relation' },
      { name: 'price', label: 'ecommerce.dashboard.fields.price', kind: 'money', sortable: true },
      { name: 'stockStatus', label: 'ecommerce.dashboard.fields.stockStatus', kind: 'badge' },
      { name: 'isFeatured', label: 'ecommerce.dashboard.fields.isFeatured', kind: 'bool' },
    ],
  },
  'product-categories': {
    slug: 'product-categories',
    label: 'ecommerce.dashboard.collections.productCategories.label',
    singular: 'ecommerce.dashboard.collections.productCategories.singular',
    description: 'ecommerce.dashboard.collections.productCategories.description',
    titleField: 'name',
    defaultSort: 'name',
    searchFields: ['name', 'slug'],
    columns: [
      { name: 'name', label: 'ecommerce.dashboard.fields.name', kind: 'primary', sortable: true },
      { name: 'slug', label: 'ecommerce.dashboard.fields.slug', kind: 'text' },
      { name: 'updatedAt', label: 'ecommerce.dashboard.fields.updatedAt', kind: 'date', sortable: true },
    ],
  },
  'catalog-inquiries': {
    slug: 'catalog-inquiries',
    label: 'ecommerce.dashboard.collections.catalogInquiries.label',
    singular: 'ecommerce.dashboard.collections.catalogInquiries.singular',
    description: 'ecommerce.dashboard.collections.catalogInquiries.description',
    titleField: 'customerName',
    defaultSort: '-createdAt',
    searchFields: ['customerName', 'customerPhone'],
    filter: { name: 'status', label: 'ecommerce.dashboard.filters.status', options: ['new', 'contacted', 'completed'] },
    columns: [
      { name: 'customerName', label: 'ecommerce.dashboard.fields.customerName', kind: 'primary', sortable: true },
      { name: 'customerPhone', label: 'ecommerce.dashboard.fields.customerPhone', kind: 'text' },
      { name: 'product', label: 'ecommerce.dashboard.fields.product', kind: 'relation' },
      { name: 'status', label: 'ecommerce.dashboard.fields.status', kind: 'badge' },
      { name: 'createdAt', label: 'ecommerce.dashboard.fields.createdAt', kind: 'date', sortable: true },
    ],
  },
}

export const COLLECTION_META: Record<EcomDashSlug, CollectionMeta> = Object.fromEntries(
  ECOM_DASH_SLUGS.map((slug) => [
    slug,
    {
      ...BASE_META[slug],
      viewRoles: CATALOG_MANAGER_ROLES,
      createRoles: CATALOG_MANAGER_ROLES,
      deleteRoles: CATALOG_MANAGER_ROLES,
    },
  ]),
) as Record<EcomDashSlug, CollectionMeta>

export function resolveSlug(value: string | undefined): EcomDashSlug | null {
  if (!value) return null
  return (ECOM_DASH_SLUGS as readonly string[]).includes(value) ? (value as EcomDashSlug) : null
}

export function canView(
  _slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasManagerServiceRoleForTenant(user, 'ecommerce-catalog', tenantID, branchID)
}

export function canCreate(
  _slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasManagerServiceRoleForTenant(user, 'ecommerce-catalog', tenantID, branchID)
}

export function canDelete(
  _slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasManagerServiceRoleForTenant(user, 'ecommerce-catalog', tenantID, branchID)
}

export function canEdit(
  _slug: EcomDashSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasManagerServiceRoleForTenant(user, 'ecommerce-catalog', tenantID, branchID)
}

export function getFormFields(
  slug: EcomDashSlug,
  payload: any,
  options: { collection?: any; locale?: string | null } = {},
): DashboardFieldView[] {
  const collection = options.collection ?? getCollection(payload, slug)
  return deriveFormFields(collection, slug, {
    includeStatus: true,
    includePassword: false,
    locale: options.locale,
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
