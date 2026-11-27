import { notFound } from 'next/navigation'

import { requireInternalUser } from '@/lib/legal/auth'
import { fieldLabel, relationLabel } from '@/lib/legal/dashboard'
import { formatDateID, formatIDR, statusLabel } from '@/lib/legal/formatters'
import { getPublicPagePath, buildPreviewURL } from '@/lib/webbuilder/pagePaths'
import { getServerURL } from '@/lib/webbuilder/urls'

import {
  canCreate,
  canDelete,
  canEdit,
  COLLECTION_META,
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

function badgeValue(name: string, value: unknown): string {
  const text = String(value ?? '')
  if (['status', 'approvalStatus', 'billingStatus', 'eventType', 'priority'].includes(name)) {
    return statusLabel(text)
  }
  return fieldLabel(text)
}

function cellValue(column: ColumnMeta, doc: Record<string, any>): string {
  const value = doc?.[column.name]

  switch (column.kind) {
    case 'relation':
      return relationLabel(value)
    case 'badge':
      return badgeValue(column.name, value)
    case 'money':
      return value === null || value === undefined ? '—' : formatIDR(value)
    case 'date':
      return formatDateID(value)
    case 'bool':
      return value ? 'Ya' : 'Tidak'
    default:
      return value === null || value === undefined || value === '' ? '—' : String(value)
  }
}

export default async function CollectionListPage({ params, searchParams }: Props) {
  const { slug: rawSlug } = await params
  const slug = resolveSlug(rawSlug)
  if (!slug) notFound()

  const user = await requireInternalUser()
  const { payload, context, enabledModules, tenant } = await getUnifiedDashboardContext(user)
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) notFound()
  const meta = COLLECTION_META[slug]
  const query = await searchParams

  const search = first(query.search).trim()
  const rawFilter = first(query.status ?? query.category ?? query.approvalStatus ?? query.eventType ?? query.documentCategory ?? query.transactionType ?? query.role)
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
      cells[column.name] = cellValue(column, doc)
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
      previewHref: slug === 'pages' ? buildPreviewURL({ ...previewBase, pagePath: getPublicPagePath(doc) }) : undefined,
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
              meta.filter!.name === 'approvalStatus' ||
              meta.filter!.name === 'billingStatus'
                ? statusLabel(option)
                : fieldLabel(option),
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
      statusOptions={meta.filter?.name === 'status' ? meta.filter.options : undefined}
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
