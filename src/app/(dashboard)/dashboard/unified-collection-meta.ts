import 'server-only'

import {
  getCollection,
  getDashboardTenantContext,
  scopeWhere,
  type DashboardFieldView,
  type DashboardTenantContext,
} from '@/lib/dashboardCrud'
import { isSuperAdmin } from '@/access/legal/roles'
import {
  impersonationAllowsControlPlane,
  isControlPlaneSlug,
} from '@/lib/platform/impersonationTokens'
import { getPayloadClient } from '@/lib/legal/auth'
import {
  canCreate as ecomCanCreate,
  canDelete as ecomCanDelete,
  canEdit as ecomCanEdit,
  canView as ecomCanView,
  COLLECTION_META as ECOM_META,
  ECOM_DASH_SLUGS,
  getDocumentFormData as ecomGetDocumentFormData,
  getFormFields as ecomGetFormFields,
  getRelationshipOptions as ecomGetRelationshipOptions,
  type EcomDashSlug,
} from '@/lib/dashboard/catalog-collection-meta'
import {
  canCreate as webCanCreate,
  canDelete as webCanDelete,
  canEdit as webCanEdit,
  canView as webCanView,
  COLLECTION_META as WEB_META,
  getDocumentFormData as webGetDocumentFormData,
  getFormFields as webGetFormFields,
  getRelationshipOptions as webGetRelationshipOptions,
  WEB_DASH_SLUGS,
  type WebDashSlug,
} from '@/lib/dashboard/web-collection-meta'
import { localizeCollectionMeta } from '@/lib/dashboard/localizedMeta'
import { getUserAccessOptions } from '@/lib/dashboard/user-access-options'
import type { Tenant } from '@/payload-types'

import {
  canCreate as legalCanCreate,
  canDelete as legalCanDelete,
  canEdit as legalCanEdit,
  canView as legalCanView,
  COLLECTION_META as LEGAL_META,
  DASHBOARD_SLUGS as LEGAL_SLUGS,
  getDocumentFormData as legalGetDocumentFormData,
  getFormFields as legalGetFormFields,
  getRelationshipOptions as legalGetRelationshipOptions,
  resolveSlug as resolveLegalSlug,
  type ColumnMeta as LegalColumnMeta,
  type DashboardSlug as LegalSlug,
} from '@/lib/dashboard/legal-collection-meta'

export const TENANT_MODULES = ['web-builder', 'legal-cases', 'ecommerce-catalog'] as const
export type TenantModule = (typeof TENANT_MODULES)[number]
export type ColumnMeta = LegalColumnMeta

export const DASHBOARD_SLUGS = [...LEGAL_SLUGS, ...WEB_DASH_SLUGS, ...ECOM_DASH_SLUGS] as const
export type UnifiedSlug = (typeof DASHBOARD_SLUGS)[number]

export type UnifiedCollectionMeta = {
  slug: UnifiedSlug
  label: string
  singular: string
  description: string
  group: string
  icon: string
  module: TenantModule
  titleField: string
  defaultSort: string
  searchFields: string[]
  filter?: { name: string; label: string; options: string[] }
  columns: LegalColumnMeta[]
  viewRoles: string[]
  createRoles: string[]
  deleteRoles: string[]
  global?: boolean
}

const WEB_ICONS: Record<string, string> = {
  pages: 'globe',
  posts: 'file-text',
  events: 'calendar-days',
  members: 'users',
  branches: 'git-branch',
  themes: 'palette',
  templates: 'layout-template',
  media: 'image',
  redirects: 'corner-up-right',
  guests: 'user-round',
  tenants: 'settings',
}

const ECOM_ICONS: Record<string, string> = {
  products: 'package',
  'product-categories': 'tags',
  'catalog-inquiries': 'inbox',
}

function isTenantModule(value: unknown): value is TenantModule {
  return typeof value === 'string' && (TENANT_MODULES as readonly string[]).includes(value)
}

export function normalizeTenantModules(value: unknown): TenantModule[] {
  const raw = Array.isArray(value) ? value : typeof value === 'string' ? [value] : []
  return [...new Set(raw.filter(isTenantModule))]
}

const MODULE_SLUGS: Record<TenantModule, readonly string[]> = {
  'web-builder': WEB_DASH_SLUGS,
  'legal-cases': LEGAL_SLUGS,
  'ecommerce-catalog': ECOM_DASH_SLUGS,
}

/** Menu dan server action memakai satu aturan yang sama. */
export const CONTROL_PLANE_SLUGS = new Set<UnifiedSlug>(['tenants', 'templates', 'themes'])

function scopedControlPlaneAllowed(
  slug: UnifiedSlug,
  user: unknown,
  action: 'read' | 'write',
): boolean {
  const restricted =
    slug === 'users' ||
    CONTROL_PLANE_SLUGS.has(slug) ||
    (action === 'write' && isControlPlaneSlug(slug))
  if (!restricted) return true
  return !isSuperAdmin(user) || impersonationAllowsControlPlane(user)
}

export function moduleForSlug(slug: UnifiedSlug): TenantModule {
  for (const moduleKey of TENANT_MODULES) {
    if ((MODULE_SLUGS[moduleKey] as readonly string[]).includes(slug)) return moduleKey
  }
  // Semua slug yang dikenal sudah tercakup; ini hanya pengaman type.
  return 'web-builder'
}

function isLegalSlug(slug: UnifiedSlug): slug is LegalSlug {
  return (LEGAL_SLUGS as readonly string[]).includes(slug)
}

function isWebSlug(slug: UnifiedSlug): slug is WebDashSlug {
  return (WEB_DASH_SLUGS as readonly string[]).includes(slug)
}

function isEcomSlug(slug: UnifiedSlug): slug is EcomDashSlug {
  return (ECOM_DASH_SLUGS as readonly string[]).includes(slug)
}

function buildMeta(): Record<UnifiedSlug, UnifiedCollectionMeta> {
  const result = {} as Record<UnifiedSlug, UnifiedCollectionMeta>

  for (const slug of LEGAL_SLUGS) {
    const meta = LEGAL_META[slug]
    result[slug] = {
      ...meta,
      slug,
      module: 'legal-cases',
      columns: meta.columns as LegalColumnMeta[],
    } as UnifiedCollectionMeta
  }

  for (const slug of WEB_DASH_SLUGS) {
    const meta = WEB_META[slug]
    result[slug] = {
      ...meta,
      slug,
      group: 'dashboard.nav.groups.webBuilder',
      icon: WEB_ICONS[slug] ?? 'globe',
      module: 'web-builder',
      columns: meta.columns as LegalColumnMeta[],
    } as UnifiedCollectionMeta
  }

  for (const slug of ECOM_DASH_SLUGS) {
    const meta = ECOM_META[slug]
    result[slug] = {
      ...meta,
      slug,
      group: 'dashboard.nav.groups.ecommerce',
      icon: ECOM_ICONS[slug] ?? 'package',
      module: 'ecommerce-catalog',
      columns: meta.columns as LegalColumnMeta[],
    } as UnifiedCollectionMeta
  }

  return result
}

export const COLLECTION_META: Record<UnifiedSlug, UnifiedCollectionMeta> = buildMeta()

/** Metadata siap pakai UI: label/sudah diterjemahkan sesuai locale aktif. */
export function getLocalizedCollectionMeta(
  slug: UnifiedSlug,
  locale: unknown,
): UnifiedCollectionMeta {
  return localizeCollectionMeta(COLLECTION_META[slug], locale)
}

export function resolveSlug(value: string | undefined): UnifiedSlug | null {
  if (!value) return null
  return (DASHBOARD_SLUGS as readonly string[]).includes(value) ? (value as UnifiedSlug) : null
}

export function canView(
  slug: UnifiedSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!scopedControlPlaneAllowed(slug, user, 'read')) return false
  if (isLegalSlug(slug)) return legalCanView(slug, user, tenantID, branchID)
  if (isWebSlug(slug)) return webCanView(slug, user, tenantID, branchID)
  if (isEcomSlug(slug)) return ecomCanView(slug, user, tenantID, branchID)
  return false
}

export function canCreate(
  slug: UnifiedSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!scopedControlPlaneAllowed(slug, user, 'write')) return false
  if (isLegalSlug(slug)) return legalCanCreate(slug, user, tenantID, branchID)
  if (isWebSlug(slug)) return webCanCreate(slug, user, tenantID, branchID)
  if (isEcomSlug(slug)) return ecomCanCreate(slug, user, tenantID, branchID)
  return false
}

export function canDelete(
  slug: UnifiedSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!scopedControlPlaneAllowed(slug, user, 'write')) return false
  if (isLegalSlug(slug)) return legalCanDelete(slug, user, tenantID, branchID)
  if (isWebSlug(slug)) return webCanDelete(slug, user, tenantID, branchID)
  if (isEcomSlug(slug)) return ecomCanDelete(slug, user, tenantID, branchID)
  return false
}

export function canEdit(
  slug: UnifiedSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!scopedControlPlaneAllowed(slug, user, 'write')) return false
  if (isLegalSlug(slug)) return legalCanEdit(slug, user, tenantID, branchID)
  if (isWebSlug(slug)) return webCanEdit(slug, user, tenantID, branchID)
  if (isEcomSlug(slug)) return ecomCanEdit(slug, user, tenantID, branchID)
  return false
}

export function isSlugVisible(
  slug: UnifiedSlug,
  enabledModules: readonly unknown[] | string | null | undefined,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  // Pengelolaan akun dan aset platform tidak terikat modul layanan tenant.
  if (slug === 'users') return canView(slug, user, tenantID, branchID)
  if (CONTROL_PLANE_SLUGS.has(slug) && isSuperAdmin(user)) {
    return canView(slug, user, tenantID, branchID)
  }
  // Koleksi layanan tetap mengikuti modul yang diaktifkan superadmin, termasuk
  // untuk superadmin itu sendiri saat ia bekerja di dalam tenant.
  if (!normalizeTenantModules(enabledModules).includes(moduleForSlug(slug))) return false
  return canView(slug, user, tenantID, branchID)
}

type FormFieldOptions = {
  includePassword?: boolean
  id?: string | null
  user?: unknown
  tenantID?: string | null
  branchID?: string | null
  locale?: string | null
}

export async function getFormFields(
  slug: UnifiedSlug,
  payload: any,
  options: FormFieldOptions = {},
): Promise<DashboardFieldView[]> {
  if (isLegalSlug(slug)) return legalGetFormFields(slug, payload, options)
  if (isWebSlug(slug)) {
    return webGetFormFields(slug, payload, {
      collection: getCollection(payload, slug),
      user: options.user,
      locale: options.locale,
    })
  }
  return ecomGetFormFields(slug, payload, {
    collection: getCollection(payload, slug),
    locale: options.locale,
  })
}

export type UnifiedDocumentFormData = {
  fields: DashboardFieldView[]
  doc: Record<string, any>
  relationOptions: Record<string, Array<{ value: string; label: string }>>
  tenantAccessOptions?: Awaited<ReturnType<typeof getUserAccessOptions>>
}

export async function getDocumentFormData(
  slug: UnifiedSlug,
  id: string | null,
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
): Promise<UnifiedDocumentFormData> {
  const base = isLegalSlug(slug)
    ? await legalGetDocumentFormData(slug, id, payload, user, context)
    : isWebSlug(slug)
      ? await webGetDocumentFormData(slug, id, payload, user, context)
      : await ecomGetDocumentFormData(slug, id, payload, user, context)

  const tenantAccessOptions =
    slug === 'users'
      ? await getUserAccessOptions(payload, user, context, context.locale)
      : undefined

  return { ...base, tenantAccessOptions }
}

export async function getRelationshipOptions(
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
  relationTo: string,
) {
  if (resolveLegalSlug(relationTo)) return legalGetRelationshipOptions(payload, user, context, relationTo)
  if (isWebSlug(relationTo as UnifiedSlug)) {
    return webGetRelationshipOptions(payload, user, context, relationTo as WebDashSlug)
  }
  return ecomGetRelationshipOptions(payload, user, context, relationTo as EcomDashSlug)
}

export function unifiedScopeWhere(
  slug: UnifiedSlug,
  where: unknown,
  context: DashboardTenantContext,
  user: unknown,
) {
  return scopeWhere(slug, where as never, context, user)
}

export type UnifiedDashboardContext = {
  payload: any
  context: DashboardTenantContext
  enabledModules: TenantModule[]
  tenant: Partial<Tenant> | null
}

/**
 * Satu konteks untuk semua halaman/action dashboard: tenant aktif, modul yang
 * benar-benar aktif pada tenant itu, dan payload dengan hak akses pemanggil.
 */
export async function getUnifiedDashboardContext(user: unknown): Promise<UnifiedDashboardContext> {
  const payload = await getPayloadClient()
  const context = await getDashboardTenantContext(user)
  let tenant: Partial<Tenant> | null = null

  if (!context.blocked && context.tenantID) {
    try {
      tenant = (await payload.findByID({
        collection: 'tenants',
        id: context.tenantID,
        depth: 0,
        locale: context.locale,
        overrideAccess: false,
        req: context.req,
        user,
      })) as Partial<Tenant> | null
    } catch {
      tenant = null
    }
  }

  return {
    context,
    enabledModules: context.blocked ? [] : normalizeTenantModules(tenant?.enabledModules),
    payload,
    tenant,
  }
}

export { getDashboardTenantContext }
