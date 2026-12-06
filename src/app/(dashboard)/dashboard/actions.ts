'use server'

import { revalidatePath } from 'next/cache'

import { canRequestManageMatters } from '@/access/legal/roles'
import { translate } from '@/i18n/messages'
import { issueLegalPortalGrant, revokePortalGrantsForMatter } from '@/lib/legal/portalGrants'

import {
  coerceFieldValue,
  deleteDashboardDocuments,
  findDashboardDocumentByID,
  freshDashboardRequest,
  saveDashboardDocument,
  type ActionResult,
} from '@/lib/dashboardCrud'
import { getSessionUser } from '@/lib/legal/auth'
import { getServerAppLocale } from '@/lib/serverLocale'
import { formatDateTimeID, statusLabel } from '@/lib/legal/formatters'

import {
  canCreate,
  canDelete,
  canEdit,
  COLLECTION_META,
  CONTROL_PLANE_SLUGS,
  DASHBOARD_SLUGS,
  getFormFields,
  getLocalizedCollectionMeta,
  getUnifiedDashboardContext,
  isSlugVisible,
  moduleForSlug,
  normalizeTenantModules,
  resolveSlug,
  unifiedScopeWhere,
  type UnifiedSlug,
} from './unified-collection-meta'

const QUICK_FIELDS = new Set([
  'status',
  '_status',
  'approvalStatus',
  'billingStatus',
  'isSharedWithClient',
  'reminderSent',
  'amountPaid',
])

async function revalidateWorkspace(slug?: string) {
  revalidatePath('/dashboard')
  revalidatePath('/')
  if (slug) revalidatePath(`/dashboard/collections/${slug}`)
}

function unavailableModuleMessage(
  slug: UnifiedSlug,
  enabledModules: readonly unknown[],
  user: unknown,
  locale: unknown,
): string | null {
  // Superadmin tetap terikat modul yang ia aktifkan pada tenant aktif.
  // Operator platform tanpa keanggotaan/impersonasi tidak mendapat tenant.
  // Pengguna tenant dikelola pemilik/manajer, bukan modul layanan tertentu.
  // Aset/tenant control plane justru tempat modul layanan diaktifkan, jadi
  // tidak boleh diblokir oleh modul tenant yang sedang aktif.
  if (slug === 'users' || CONTROL_PLANE_SLUGS.has(slug)) return null
  return normalizeTenantModules(enabledModules).includes(moduleForSlug(slug))
    ? null
    : translate(locale, 'errors.dashboard.moduleInactive')
}

export async function saveDocumentAction(
  slugRaw: string,
  id: string | null,
  values: Record<string, unknown>,
): Promise<ActionResult> {
  const locale = await getServerAppLocale()
  const slug = resolveSlug(slugRaw)
  if (!slug) return { ok: false, error: translate(locale, 'errors.dashboard.unknownCollection') }

  const user = await getSessionUser()
  if (!user || user.role === 'client') {
    return { ok: false, error: translate(locale, 'errors.dashboard.noSession') }
  }
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  const allowed = id
    ? canEdit(slug, user, context.tenantID, context.branchID)
    : canCreate(slug, user, context.tenantID, context.branchID)
  if (!allowed) {
    return { ok: false, error: translate(locale, 'errors.dashboard.editDenied') }
  }

  const moduleError = unavailableModuleMessage(slug, enabledModules, user, locale)
  if (moduleError) return { ok: false, error: moduleError }
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) {
    return { ok: false, error: translate(locale, 'errors.dashboard.collectionUnavailable') }
  }

  return saveDashboardDocument({
    payload,
    user,
    context,
    slug,
    id,
    values,
    fields: await getFormFields(slug, payload, {
      includePassword: slug === 'users' && id === null,
      id,
      user,
      tenantID: context.tenantID,
      branchID: context.branchID,
      locale: context.locale,
    }),
    revalidate: revalidateWorkspace,
  })
}

export async function deleteDocumentsAction(
  slugRaw: string,
  ids: string[],
): Promise<ActionResult> {
  const locale = await getServerAppLocale()
  const slug = resolveSlug(slugRaw)
  if (!slug) return { ok: false, error: translate(locale, 'errors.dashboard.unknownCollection') }

  const user = await getSessionUser()
  if (!user || user.role === 'client') {
    return { ok: false, error: translate(locale, 'errors.dashboard.noSession') }
  }
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canDelete(slug, user, context.tenantID, context.branchID)) {
    return { ok: false, error: translate(locale, 'errors.dashboard.deleteDenied') }
  }

  const moduleError = unavailableModuleMessage(slug, enabledModules, user, locale)
  if (moduleError) return { ok: false, error: moduleError }
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) {
    return { ok: false, error: translate(locale, 'errors.dashboard.collectionUnavailable') }
  }

  return deleteDashboardDocuments({
    payload,
    user,
    context,
    slug,
    ids,
    revalidate: revalidateWorkspace,
  })
}

/** Quick status changes from list rows and detail pages (approve, complete, dsb). */
export async function quickUpdateAction(
  slugRaw: string,
  id: string,
  field: string,
  value: unknown,
): Promise<ActionResult> {
  const locale = await getServerAppLocale()
  const slug = resolveSlug(slugRaw)
  if (!slug) return { ok: false, error: translate(locale, 'errors.dashboard.unknownCollection') }
  if (!QUICK_FIELDS.has(field)) return { ok: false, error: translate(locale, 'errors.dashboard.fieldNotAllowed') }

  const user = await getSessionUser()
  if (!user || user.role === 'client') {
    return { ok: false, error: translate(locale, 'errors.dashboard.noSession') }
  }
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canEdit(slug, user, context.tenantID, context.branchID)) {
    return { ok: false, error: translate(locale, 'errors.dashboard.editDenied') }
  }
  if (unavailableModuleMessage(slug, enabledModules, user, locale)) {
    return { ok: false, error: translate(locale, 'errors.dashboard.moduleInactive') }
  }
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) {
    return { ok: false, error: translate(locale, 'errors.dashboard.collectionUnavailable') }
  }
  const fields = await getFormFields(slug, payload, {
    id,
    user,
    tenantID: context.tenantID,
    branchID: context.branchID,
    locale: context.locale,
  })
  const descriptor = fields.find((item) => item.name === field)
  if (!descriptor || descriptor.system) {
    return { ok: false, error: translate(locale, 'errors.dashboard.fieldUnavailable') }
  }

  if (context.blocked) {
    return { ok: false, error: translate(locale, 'errors.dashboard.workspaceUnavailable') }
  }

  try {
    const current = await findDashboardDocumentByID({
      payload,
      user,
      context,
      slug,
      id,
      depth: 0,
    })
    if (!current) {
      return { ok: false, error: translate(locale, 'errors.dashboard.documentNotFound') }
    }

    await payload.update({
      collection: slug,
      id,
      data: { [field]: coerceFieldValue(descriptor, value, field, context.timeZone) },
      depth: 0,
      locale: context.locale,
      overrideAccess: false,
      req: freshDashboardRequest(context),
      user,
    })
    await revalidateWorkspace(slug)
    return { ok: true, id }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : translate(locale, 'errors.dashboard.operationFailed'),
    }
  }
}

async function portalMatterContext(matterID: string) {
  const locale = await getServerAppLocale()
  const denied = (error: string) => ({ ok: false as const, error })

  const user = await getSessionUser()
  if (!user || user.role === 'client') return denied(translate(locale, 'errors.dashboard.noSession'))

  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canRequestManageMatters({ ...context.req, user })) {
    return denied(translate(locale, 'errors.dashboard.portalManageDenied'))
  }
  if (unavailableModuleMessage('matters', enabledModules, user, locale)) {
    return denied(translate(locale, 'errors.dashboard.legalModuleInactive'))
  }
  if (!isSlugVisible('matters', enabledModules, user, context.tenantID, context.branchID)) {
    return denied(translate(locale, 'errors.dashboard.collectionUnavailable'))
  }

  const matter = await findDashboardDocumentByID({
    payload,
    user,
    context,
    slug: 'matters',
    id: matterID,
    depth: 0,
  })
  if (!matter) return denied(translate(locale, 'errors.dashboard.matterNotFoundInWorkspace'))

  return { ok: true as const, payload, context, user, matter }
}

export async function sendPortalAccessAction(matterID: string): Promise<ActionResult> {
  const locale = await getServerAppLocale()
  try {
    const prepared = await portalMatterContext(matterID)
    if (!prepared.ok) return { ok: false, error: prepared.error }

    const result = await issueLegalPortalGrant({
      payload: prepared.payload,
      req: freshDashboardRequest(prepared.context),
      actor: prepared.user,
      matterID,
    })
    await revalidateWorkspace('matters')
    return { ok: true, id: result.grantID }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : translate(locale, 'errors.dashboard.portalIssueFailed'),
    }
  }
}

export async function revokePortalAccessAction(matterID: string): Promise<ActionResult> {
  const locale = await getServerAppLocale()
  try {
    const prepared = await portalMatterContext(matterID)
    if (!prepared.ok) return { ok: false, error: prepared.error }

    const revoked = await revokePortalGrantsForMatter(
      prepared.payload,
      matterID,
      freshDashboardRequest(prepared.context),
    )
    await revalidateWorkspace('matters')
    return {
      ok: true,
      id: matterID,
      message: translate(locale, 'errors.dashboard.portalRevoked', { count: revoked }),
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : translate(locale, 'errors.dashboard.portalRevokeFailed'),
    }
  }
}

export type SearchHit = {
  group: string
  label: string
  detail: string
  href: string
}

type SearchTarget = {
  collection: UnifiedSlug
  group: string
  fields: string[]
  title: string
  detail?: string
  detailKind?: 'status' | 'date'
  sort: string
}

const STATUS_SEARCH_FIELDS = new Set(['status', 'approvalStatus', 'billingStatus'])
const DATE_SEARCH_FIELDS = new Set(['startDateTime', 'date', 'createdAt', 'updatedAt'])

/**
 * Pencarian memakai metadata koleksi yang sama dengan menu dan routes. Koleksi
 * baru otomatis ikut dicari tanpa harus menyunting daftar hard-coded.
 */
const SEARCH_TARGETS: SearchTarget[] = DASHBOARD_SLUGS.flatMap((slug) => {
  const meta = COLLECTION_META[slug]
  if (!meta?.titleField || meta.searchFields.length === 0) return []

  const detail = meta.searchFields.find((field) => field !== meta.titleField)
  const detailKind = detail
    ? STATUS_SEARCH_FIELDS.has(detail)
      ? 'status'
      : DATE_SEARCH_FIELDS.has(detail)
        ? 'date'
        : undefined
    : undefined

  return [
    {
      collection: slug,
      group: meta.label,
      fields: meta.searchFields,
      title: meta.titleField,
      detail,
      detailKind,
      sort: meta.defaultSort || '-updatedAt',
    },
  ]
})

function searchDetail(
  value: unknown,
  kind: 'status' | 'date' | undefined,
  locale: string | null | undefined,
): string {
  if (value === null || value === undefined) return ''
  if (kind === 'status') return statusLabel(String(value), locale)
  if (kind === 'date') return formatDateTimeID(String(value), locale)
  return String(value)
}

/** Command-palette search. Every query is executed with the caller's access rights. */
export async function globalSearchAction(query: string): Promise<SearchHit[]> {
  const keyword = String(query ?? '').trim()
  if (keyword.length < 2) return []

  const user = await getSessionUser()
  if (!user || user.role === 'client') return []

  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (context.blocked) return []
  const targets = SEARCH_TARGETS.filter((target) =>
    isSlugVisible(target.collection, enabledModules, user, context.tenantID, context.branchID),
  )
  const results = await Promise.allSettled(
    targets.map((target) =>
      payload.find({
        collection: target.collection,
        depth: 0,
        limit: 4,
        locale: context.locale,
        overrideAccess: false,
        req: context.req,
        sort: target.sort,
        user,
        where: unifiedScopeWhere(
          target.collection,
          { or: target.fields.map((field) => ({ [field]: { like: keyword } })) },
          context,
          user,
        ),
      }),
    ),
  )

  const hits: SearchHit[] = []
  results.forEach((result, index) => {
    if (result.status !== 'fulfilled') return
    const target = targets[index]
    for (const doc of result.value?.docs ?? []) {
      hits.push({
        group: getLocalizedCollectionMeta(target.collection, context.locale).label,
        label: String(
          doc?.[target.title] ?? doc?.id ?? translate(context.locale, 'common.untitled'),
        ),
        detail: target.detail
          ? searchDetail(doc?.[target.detail], target.detailKind, context.locale)
          : '',
        href: `/dashboard/collections/${target.collection}/${doc.id}`,
      })
    }
  })

  return hits.slice(0, 12)
}
