'use server'

import { revalidatePath } from 'next/cache'

import {
  coerceFieldValue,
  deleteDashboardDocuments,
  findDashboardDocumentByID,
  saveDashboardDocument,
  type ActionResult,
} from '@/lib/dashboardCrud'
import { getSessionUser } from '@/lib/legal/auth'
import { formatDateTimeID, statusLabel } from '@/lib/legal/formatters'

import {
  canCreate,
  canDelete,
  canEdit,
  COLLECTION_META,
  CONTROL_PLANE_SLUGS,
  DASHBOARD_SLUGS,
  getFormFields,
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
): string | null {
  // Superadmin tetap terikat modul yang ia aktifkan pada tenant aktif.
  // Operator platform tanpa keanggotaan/impersonasi tidak mendapat tenant.
  // Pengguna tenant dikelola pemilik/manajer, bukan modul layanan tertentu.
  // Aset/tenant control plane justru tempat modul layanan diaktifkan, jadi
  // tidak boleh diblokir oleh modul tenant yang sedang aktif.
  if (slug === 'users' || CONTROL_PLANE_SLUGS.has(slug)) return null
  return normalizeTenantModules(enabledModules).includes(moduleForSlug(slug))
    ? null
    : 'Modul ini tidak aktif pada workspace yang dipilih.'
}

export async function saveDocumentAction(
  slugRaw: string,
  id: string | null,
  values: Record<string, unknown>,
): Promise<ActionResult> {
  const slug = resolveSlug(slugRaw)
  if (!slug) return { ok: false, error: 'Koleksi tidak dikenal.' }

  const user = await getSessionUser()
  if (!user || user.role === 'client') {
    return { ok: false, error: 'Sesi Anda tidak memiliki akses.' }
  }
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  const allowed = id
    ? canEdit(slug, user, context.tenantID, context.branchID)
    : canCreate(slug, user, context.tenantID, context.branchID)
  if (!allowed) {
    return { ok: false, error: 'Anda tidak memiliki izin mengubah koleksi ini.' }
  }

  const moduleError = unavailableModuleMessage(slug, enabledModules, user)
  if (moduleError) return { ok: false, error: moduleError }
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) {
    return { ok: false, error: 'Koleksi ini tidak tersedia untuk akun Anda.' }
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
    }),
    revalidate: revalidateWorkspace,
  })
}

export async function deleteDocumentsAction(
  slugRaw: string,
  ids: string[],
): Promise<ActionResult> {
  const slug = resolveSlug(slugRaw)
  if (!slug) return { ok: false, error: 'Koleksi tidak dikenal.' }

  const user = await getSessionUser()
  if (!user || user.role === 'client') {
    return { ok: false, error: 'Sesi Anda tidak memiliki akses.' }
  }
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canDelete(slug, user, context.tenantID, context.branchID)) {
    return { ok: false, error: 'Anda tidak memiliki izin menghapus koleksi ini.' }
  }

  const moduleError = unavailableModuleMessage(slug, enabledModules, user)
  if (moduleError) return { ok: false, error: moduleError }
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) {
    return { ok: false, error: 'Koleksi ini tidak tersedia untuk akun Anda.' }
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
  const slug = resolveSlug(slugRaw)
  if (!slug) return { ok: false, error: 'Koleksi tidak dikenal.' }
  if (!QUICK_FIELDS.has(field)) return { ok: false, error: 'Kolom tidak diizinkan.' }

  const user = await getSessionUser()
  if (!user || user.role === 'client') {
    return { ok: false, error: 'Sesi Anda tidak memiliki akses.' }
  }
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!canEdit(slug, user, context.tenantID, context.branchID)) {
    return { ok: false, error: 'Anda tidak memiliki izin mengubah koleksi ini.' }
  }
  if (unavailableModuleMessage(slug, enabledModules, user)) {
    return { ok: false, error: 'Modul ini tidak aktif pada workspace yang dipilih.' }
  }
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) {
    return { ok: false, error: 'Koleksi ini tidak tersedia untuk akun Anda.' }
  }
  const fields = await getFormFields(slug, payload, {
    id,
    user,
    tenantID: context.tenantID,
    branchID: context.branchID,
  })
  const descriptor = fields.find((item) => item.name === field)
  if (!descriptor || descriptor.system) {
    return { ok: false, error: 'Kolom tidak tersedia pada koleksi ini.' }
  }

  if (context.blocked) {
    return { ok: false, error: 'Workspace tidak tersedia untuk host ini.' }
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
      return { ok: false, error: 'Data tidak ditemukan pada workspace aktif.' }
    }

    await payload.update({
      collection: slug,
      id,
      data: { [field]: coerceFieldValue(descriptor, value) },
      depth: 0,
      locale: context.locale,
      overrideAccess: false,
      req: context.req,
      user,
    })
    await revalidateWorkspace(slug)
    return { ok: true, id }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Operasi gagal.',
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

function searchDetail(value: unknown, kind?: 'status' | 'date'): string {
  if (value === null || value === undefined) return ''
  if (kind === 'status') return statusLabel(String(value))
  if (kind === 'date') return formatDateTimeID(String(value))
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
        group: target.group,
        label: String(doc?.[target.title] ?? doc?.id ?? 'Tanpa judul'),
        detail: target.detail ? searchDetail(doc?.[target.detail], target.detailKind) : '',
        href: `/dashboard/collections/${target.collection}/${doc.id}`,
      })
    }
  })

  return hits.slice(0, 12)
}
