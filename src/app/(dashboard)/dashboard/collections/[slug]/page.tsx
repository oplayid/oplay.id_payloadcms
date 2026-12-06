import { notFound } from 'next/navigation'

import { getMessages } from '@/i18n/messages'
import { resolveTenantTimezone } from '@/lib/datetime'
import { requireInternalUser } from '@/lib/legal/auth'
import { fieldLabel, relationLabel } from '@/lib/legal/dashboard'
import { formatDateID, formatIDR, statusLabel } from '@/lib/legal/formatters'
import { getPublicPagePath, buildPreviewURL } from '@/lib/webbuilder/pagePaths'
import { getServerURL } from '@/lib/webbuilder/urls'

import {
  canCreate,
  canDelete,
  canEdit,
  getLocalizedCollectionMeta,
  getUnifiedDashboardContext,
  isSlugVisible,
  resolveSlug,
  unifiedScopeWhere,
  type ColumnMeta,
} from '../../unified-collection-meta'
import { CollectionTable, type TableRow } from '../../components/collection-table'

type Props = {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

function badgeValue(name: string, value: unknown, locale: string | null | undefined): string {
  const text = String(value ?? '')
  if (['status', '_status', 'approvalStatus', 'billingStatus', 'eventType', 'priority'].includes(name)) {
    return statusLabel(text, locale)
  }
  return fieldLabel(text, locale)
}

function cellValue(
  column: ColumnMeta,
  doc: Record<string, any>,
  locale: string | null | undefined,
  timeZone: string,
): string {
  const value = doc?.[column.name]
  const empty = getMessages(locale).common.empty

  switch (column.kind) {
    case 'relation':
      return relationLabel(value, locale)
    case 'badge':
      return badgeValue(column.name, value, locale)
    case 'money':
      return value === null || value === undefined ? empty : formatIDR(value, locale)
    case 'date':
      return formatDateID(value, locale, timeZone)
    case 'bool':
      return value ? getMessages(locale).common.yes : getMessages(locale).common.no
    default:
      return value === null || value === undefined || value === '' ? empty : String(value)
  }
}

export default async function CollectionListPage({ params, searchParams }: Props) {
  const { slug: rawSlug } = await params
  const slug = resolveSlug(rawSlug)
  if (!slug) notFound()

  const user = await requireInternalUser()
  const { payload, context, enabledModules, tenant } = await getUnifiedDashboardContext(user)
  const timeZone = resolveTenantTimezone(tenant)
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) notFound()
  const meta = getLocalizedCollectionMeta(slug, context.locale)
  const query = await searchParams

  const search = first(query.search).trim()
  // Kunci query mengikuti nama filter metadata. Daftar nama filter yang
  // di-hardcode sebelumnya melewatkan `stockStatus`, `rsvpStatus`, dan
  // `_status`, sehingga memilih filter tidak mengubah hasil sama sekali.
  const rawFilter = meta.filter ? first(query[meta.filter.name]) : ''
  const filterValues = rawFilter
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const activeFilter = filterValues[0] ?? ''
  const requestedLimit = Number(first(query.limit))
  const limit = [10, 20, 50].includes(requestedLimit) ? requestedLimit : 20
  const requestedPage = Number(first(query.page))
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.floor(requestedPage) : 1

  const sortable = meta.columns.filter((column) => column.sortable).flatMap((column) => [column.name, `-${column.name}`])
  const allowedSorts = new Set([
    meta.defaultSort,
    'createdAt',
    '-createdAt',
    'updatedAt',
    '-updatedAt',
    ...sortable,
  ])
  const requestedSort = first(query.sort) || meta.defaultSort
  const sort = allowedSorts.has(requestedSort) ? requestedSort : meta.defaultSort

  const conditions: any[] = []
  if (search) {
    conditions.push({
      or: meta.searchFields.map((field) => ({ [field]: { like: search } })),
    })
  }
  if (meta.filter && filterValues.length > 0) {
    conditions.push(
      filterValues.length === 1
        ? { [meta.filter.name]: { equals: filterValues[0] } }
        : { [meta.filter.name]: { in: filterValues } },
    )
  }
  const where = conditions.length === 0 ? undefined : conditions.length === 1 ? conditions[0] : { and: conditions }

  const result = await payload.find({
    collection: slug,
    depth: 1,
    limit,
    locale: context.locale,
    overrideAccess: false,
    page,
    req: context.req,
    sort,
    user,
    where: unifiedScopeWhere(slug, where, context, user),
  })

  const previewBase = {
    locale: context.locale,
    origin: getServerURL(),
    tenant: tenant ?? {},
  }
  const previewHref =
    slug === 'pages'
      ? buildPreviewURL({ ...previewBase, pagePath: '/' })
      : undefined

  const rows: TableRow[] = (result?.docs ?? []).map((doc: Record<string, any>) => {
    const cells: Record<string, string> = {}
    const raw: Record<string, string> = {}
    for (const column of meta.columns) {
      const value = doc?.[column.name]
      cells[column.name] = cellValue(column, doc, context.locale, timeZone)
      raw[column.name] = value === null || value === undefined ? '' : String(value)
    }
    if (columnTitle(meta.titleField, doc) && meta.titleField !== meta.columns[0]?.name) {
      cells[meta.titleField] = cells[meta.titleField] || columnTitle(meta.titleField, doc)!
    }

    return {
      cells,
      href: `/dashboard/collections/${slug}/${doc.id}`,
      id: String(doc.id),
      label: columnTitle(meta.titleField, doc) ?? String(doc.id),
      previewHref:
        slug === 'pages'
          ? buildPreviewURL({
              ...previewBase,
              pagePath: getPublicPagePath(doc),
              branch: doc.branch,
            })
          : undefined,
      raw,
    }
  })

  const totalDocs = Number(result?.totalDocs ?? 0)
  const totalPages = Math.max(1, Number(result?.totalPages ?? Math.ceil(totalDocs / limit)))

  return (
    <CollectionTable
      activeFilter={activeFilter}
      canCreate={canCreate(slug, user, context.tenantID, context.branchID)}
      canDelete={canDelete(slug, user, context.tenantID, context.branchID)}
      canEdit={canEdit(slug, user, context.tenantID, context.branchID)}
      columns={meta.columns}
      description={meta.description}
      filter={meta.filter}
      filterLabels={meta.filter
        ? Object.fromEntries(
            meta.filter.options.map((option) => [
              option,
              meta.filter!.name === 'status' ||
              meta.filter!.name === '_status' ||
              meta.filter!.name === 'approvalStatus' ||
              meta.filter!.name === 'billingStatus'
                ? statusLabel(option, context.locale)
                : fieldLabel(option, context.locale),
            ]),
          )
        : undefined}
      label={meta.label}
      limit={limit}
      page={Math.min(page, totalPages)}
      previewHref={previewHref}
      rows={rows}
      search={search}
      singular={meta.singular}
      slug={slug}
      sort={sort}
      statusOptions={
        meta.filter?.name === 'status' || meta.filter?.name === '_status'
          ? meta.filter.options
          : undefined
      }
      totalDocs={totalDocs}
      totalPages={totalPages}
    />
  )
}

function columnTitle(field: string, doc: Record<string, any>): string | null {
  const value = doc?.[field]
  if (value === null || value === undefined || value === '') return null
  return String(value)
}
