'use client'

import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState, useTransition, type KeyboardEvent as ReactKeyboardEvent } from 'react'

import { Button, buttonVariants } from '@/components/ui/Button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import { badgeTone } from '@/lib/legal/dashboard'
import { cn } from '@/lib/legal/utils'

import { deleteDocumentsAction as deleteLegalDocumentsAction, quickUpdateAction } from '../actions'
import { useToast } from './toast'

export type TableColumn = {
  name: string
  label: string
  kind: 'text' | 'primary' | 'badge' | 'money' | 'date' | 'relation' | 'bool'
  sortable?: boolean
}

export type TableRow = {
  id: string
  label: string
  cells: Record<string, string>
  raw: Record<string, string>
  href: string
  previewHref?: string
}

export type DeleteDocumentsAction = (
  slug: string,
  ids: string[],
) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>

type TableProps = {
  slug: string
  label: string
  singular: string
  description: string
  columns: TableColumn[]
  filter?: { name: string; label: string; options: string[] }
  filterLabels?: Record<string, string>
  /** Status choices exposed by the quick editor when `filter.name === 'status'`. */
  statusOptions?: string[]
  rows: TableRow[]
  totalDocs: number
  page: number
  totalPages: number
  limit: number
  search: string
  activeFilter: string
  sort: string
  canCreate: boolean
  canDelete: boolean
  canEdit?: boolean
  /** Dashboard route prefix; defaults to the legal dashboard. */
  basePath?: string
  deleteAction?: DeleteDocumentsAction
  previewHref?: string
  previewLabel?: string
}

export function CollectionTable(props: TableProps) {
  const {
    slug,
    label,
    singular,
    description,
    columns,
    filter,
    filterLabels,
    statusOptions,
    rows,
    totalDocs,
    page,
    totalPages,
    limit,
    search,
    activeFilter,
    sort,
    canCreate,
    canDelete,
    canEdit = true,
    basePath = '/dashboard',
    deleteAction = deleteLegalDocumentsAction,
    previewHref,
    previewLabel,
  } = props

  const collectionHref = `${basePath}/collections/${slug}`

  const locale = useAppLocale()
  const resolvedPreviewLabel = previewLabel ?? translate(locale, 'dashboard.collection.livePreview')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { notify } = useToast()
  const [pending, startTransition] = useTransition()
  const [query, setQuery] = useState(search)
  const [lastSearch, setLastSearch] = useState(search)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const paramsKey = searchParams.toString()
  const [lastParamsKey, setLastParamsKey] = useState(paramsKey)
  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [drawerRow, setDrawerRow] = useState<TableRow | null>(null)
  const [drawerBusy, setDrawerBusy] = useState(false)

  const statusField =
    filter?.name === 'status' || filter?.name === '_status' ? filter.name : null
  const canQuickStatus = canEdit && Boolean(statusField) && Boolean(statusOptions?.length)
  const canQuickApproval = canEdit && Boolean(columns.find((column) => column.name === 'approvalStatus'))

  const updateParams = useCallback(
    (changes: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString())
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') params.delete(key)
        else params.set(key, value)
      }
      const queryString = params.toString()
      startTransition(() => router.replace(queryString ? `${pathname}?${queryString}` : pathname))
    },
    [pathname, router, searchParams],
  )

  // Derive the search box from server navigation without a state-syncing effect.
  if (search !== lastSearch) {
    setLastSearch(search)
    setQuery(search)
  }

  // Selection belongs to the visible result set; clear it when navigation,
  // filters, sorting, or pagination changes the rows.
  if (paramsKey !== lastParamsKey) {
    setLastParamsKey(paramsKey)
    setSelected(new Set())
    setDrawerRow(null)
  }

  useEffect(() => {
    if (query === search) return
    const timer = setTimeout(() => updateParams({ search: query, page: null }), 350)
    return () => clearTimeout(timer)
  }, [query, search, updateParams])

  useEffect(() => {
    if (!drawerRow) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setDrawerRow(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [drawerRow])

  const selectedIds = useMemo(() => Array.from(selected), [selected])
  const allSelected = rows.length > 0 && selectedIds.length === rows.length

  function toggleRow(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAll() {
    setSelected((current) => {
      if (current.size === rows.length) return new Set()
      return new Set(rows.map((row) => row.id))
    })
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    const result = await deleteAction(slug, pendingDelete)
    setDeleting(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    notify(result.message ?? translate(locale, 'common.deleted'))
    setPendingDelete(null)
    setSelected(new Set())
    router.refresh()
  }

  function toggleSort(name: string) {
    const next = sort === name ? `-${name}` : name
    updateParams({ sort: next, page: null })
  }

  async function applyQuickUpdate(field: string, value: string, display: string) {
    if (!drawerRow) return
    setDrawerBusy(true)
    const result = await quickUpdateAction(slug, drawerRow.id, field, value)
    setDrawerBusy(false)
    if (!result.ok) {
      notify(result.error, 'error')
      return
    }
    setDrawerRow((current) =>
      current
        ? {
            ...current,
            cells: { ...current.cells, [field]: display },
            raw: { ...current.raw, [field]: value },
          }
        : null,
    )
    notify(translate(locale, 'common.updated'))
    router.refresh()
  }

  function onRowKeyDown(event: ReactKeyboardEvent<HTMLTableRowElement>, row: TableRow) {
    if (event.key !== 'Enter' && event.key !== ' ') return
    const target = event.target as HTMLElement
    if (target.closest('a, button, input, select, textarea, label')) return
    event.preventDefault()
    setDrawerRow(row)
  }

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">{label}</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">{label}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {previewHref && (
            <Link
              className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))}
              href={previewHref}
              rel="noopener noreferrer"
              target="_blank"
            >
              <ExternalLink aria-hidden="true" className="h-4 w-4" />
              {resolvedPreviewLabel}
            </Link>
          )}
          {canCreate && (
            <Link className={cn(buttonVariants({ size: 'sm' }))} href={`${collectionHref}/new`}>
              <Plus aria-hidden="true" className="h-4 w-4" />
              {translate(locale, 'dashboard.collection.add', { name: singular })}
            </Link>
          )}
        </div>
      </section>

      <Card>
        <CardHeader className="gap-4 space-y-0 border-b border-border p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search aria-hidden="true" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                aria-label={translate(locale, 'dashboard.collection.searchAria', { name: label.toLowerCase() })}
                className="app-focus-ring h-10 w-full rounded-lg border border-zinc-200 bg-white pl-9 pr-9 text-sm text-zinc-950 outline-none placeholder:text-zinc-400 dark:border-zinc-800 dark:bg-[#0c0c0e] dark:text-zinc-50 dark:placeholder:text-zinc-600"
                onChange={(event) => setQuery(event.target.value)}
                placeholder={translate(locale, 'common.searchPlaceholder')}
                value={query}
              />
              {query && (
                <button
                  aria-label={translate(locale, 'dashboard.collection.clearSearch')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
                  onClick={() => setQuery('')}
                  type="button"
                >
                  <X aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {filter && (
              <select
                aria-label={translate(locale, 'dashboard.collection.filterAria', { name: filter.label.toLowerCase() })}
                className="app-focus-ring h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-700 outline-none dark:border-zinc-800 dark:bg-[#0c0c0e] dark:text-zinc-200"
                onChange={(event) => updateParams({ [filter.name]: event.target.value, page: null })}
                value={activeFilter}
              >
                <option value="">
                  {translate(locale, 'common.all')} {filter.label.toLowerCase()}
                </option>
                {filter.options.map((option) => (
                  <option key={option} value={option}>
                    {filterLabels?.[option] ?? option}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label={translate(locale, 'dashboard.collection.perPage')}
              className="app-focus-ring h-10 rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-700 outline-none dark:border-zinc-800 dark:bg-[#0c0c0e] dark:text-zinc-200"
              onChange={(event) => updateParams({ limit: event.target.value, page: null })}
              value={limit}
            >
              {[10, 20, 50].map((value) => (
                <option key={value} value={value}>
                  {translate(locale, 'dashboard.collection.perPageOption', { count: value })}
                </option>
              ))}
            </select>

            {pending && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                {translate(locale, 'common.loading')}
              </span>
            )}
          </div>

          {filter && (
            <div className="flex flex-wrap gap-2">
              <button
                className={cn(
                  'app-focus-ring rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors',
                  activeFilter === ''
                    ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-zinc-100'
                    : 'bg-white text-zinc-500 ring-zinc-200 hover:bg-zinc-100 dark:bg-transparent dark:text-zinc-400 dark:ring-zinc-700 dark:hover:bg-zinc-800',
                )}
                onClick={() => updateParams({ [filter.name]: '', page: null })}
                type="button"
              >
                {translate(locale, 'common.all')}
              </button>
              {filter.options.slice(0, 8).map((option) => (
                <button
                  className={cn(
                    'app-focus-ring rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors',
                    activeFilter === option
                      ? 'bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-zinc-100'
                      : 'bg-white text-zinc-500 ring-zinc-200 hover:bg-zinc-100 dark:bg-transparent dark:text-zinc-400 dark:ring-zinc-700 dark:hover:bg-zinc-800',
                  )}
                  key={option}
                  onClick={() => updateParams({ [filter.name]: option, page: null })}
                  type="button"
                >
                  {filterLabels?.[option] ?? option}
                </button>
              ))}
            </div>
          )}
        </CardHeader>

        {canDelete && selectedIds.length > 0 && (
          <div className="flex items-center gap-3 border-b border-zinc-200 bg-zinc-100 px-4 py-2.5 sm:px-5 dark:border-zinc-800 dark:bg-zinc-900">
            <span className="flex-1 text-sm font-medium text-zinc-800 dark:text-zinc-100">
              {translate(locale, 'dashboard.collection.rowsSelected', { count: selectedIds.length })}
            </span>
            <Button onClick={() => setPendingDelete(selectedIds)} size="sm" variant="destructive">
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
              {translate(locale, 'dashboard.collection.bulkDelete')}
            </Button>
            <Button onClick={() => setSelected(new Set())} size="sm" variant="ghost">
              {translate(locale, 'common.cancel')}
            </Button>
          </div>
        )}

        <CardContent className="p-0">
          {rows.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
              <Search aria-hidden="true" className="h-7 w-7 text-muted-foreground" />
              <div>
                <p className="font-medium">{translate(locale, 'dashboard.collection.noItems')}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {translate(locale, 'dashboard.collection.emptyFilterHint')}
                </p>
              </div>
              {canCreate && (
                <Link className={cn(buttonVariants({ size: 'sm', variant: 'outline' }))} href={`${collectionHref}/new`}>
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  {translate(locale, 'dashboard.collection.add', { name: singular })}
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-left text-sm">
                <thead className="bg-muted/50 text-xs uppercase tracking-wider text-muted-foreground">
                  <tr>
                    {canDelete && (
                      <th className="w-10 px-4 py-3">
                        <input
                          aria-label={translate(locale, 'dashboard.collection.selectAll')}
                          checked={allSelected}
                          className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
                          onChange={toggleAll}
                          type="checkbox"
                        />
                      </th>
                    )}
                    {columns.map((column) => (
                      <th className="whitespace-nowrap px-3 py-3 font-medium first:pl-4" key={column.name}>
                        {column.sortable ? (
                          <button
                            className="inline-flex items-center gap-1 hover:text-foreground"
                            onClick={() => toggleSort(column.name)}
                            type="button"
                          >
                            {column.label}
                            {sort === column.name ? (
                              <ArrowUp aria-hidden="true" className="h-3 w-3" />
                            ) : sort === `-${column.name}` ? (
                              <ArrowDown aria-hidden="true" className="h-3 w-3" />
                            ) : null}
                          </button>
                        ) : (
                          column.label
                        )}
                      </th>
                    ))}
                    <th className="w-28 px-3 py-3 text-right font-medium">
                      {translate(locale, 'dashboard.collection.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => (
                    <tr
                      className={cn(
                        'app-focus-ring cursor-pointer transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60',
                        selected.has(row.id) && 'bg-zinc-100 dark:bg-zinc-900',
                      )}
                      key={row.id}
                      onClick={(event) => {
                        const target = event.target as HTMLElement
                        if (target.closest('a, button, input, select, textarea, label')) return
                        setDrawerRow(row)
                      }}
                      onKeyDown={(event) => onRowKeyDown(event, row)}
                      tabIndex={0}
                    >
                      {canDelete && (
                        <td className="px-4 py-3">
                          <input
                            aria-label={translate(locale, 'dashboard.collection.selectRow', { name: row.label })}
                            checked={selected.has(row.id)}
                            className="h-4 w-4 accent-zinc-900 dark:accent-zinc-100"
                            onChange={() => toggleRow(row.id)}
                            type="checkbox"
                          />
                        </td>
                      )}
                      {columns.map((column) => {
                        const value = row.cells[column.name] ?? '—'
                        if (column.kind === 'primary') {
                          return (
                            <td className="max-w-[280px] px-3 py-3 pl-4 font-medium" key={column.name}>
                              <Link className="block truncate hover:text-primary" href={row.href}>
                                {value}
                              </Link>
                            </td>
                          )
                        }
                        if (column.kind === 'badge') {
                          return (
                            <td className="whitespace-nowrap px-3 py-3" key={column.name}>
                              <span
                                className={cn(
                                  'inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1',
                                  badgeTone(row.raw[column.name]),
                                )}
                              >
                                {value}
                              </span>
                            </td>
                          )
                        }
                        if (column.kind === 'bool') {
                          const yes = row.raw[column.name] === 'true'
                          return (
                            <td className="whitespace-nowrap px-3 py-3" key={column.name}>
                              <span className={cn('inline-flex items-center gap-1.5 text-xs', yes ? 'text-zinc-900 dark:text-zinc-50' : 'text-zinc-500')}>
                                <span className={cn('h-1.5 w-1.5 rounded-full', yes ? 'bg-zinc-900 dark:bg-zinc-100' : 'bg-zinc-300 dark:bg-zinc-700')} />
                                {translate(locale, yes ? 'common.yes' : 'common.no')}
                              </span>
                            </td>
                          )
                        }
                        return (
                          <td
                            className={cn(
                              'max-w-[220px] truncate whitespace-nowrap px-3 py-3 text-muted-foreground',
                              column.kind === 'money' && 'font-medium text-foreground',
                            )}
                            key={column.name}
                          >
                            {value}
                          </td>
                        )
                      })}
                      <td className="whitespace-nowrap px-3 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Link
                            aria-label={translate(locale, 'dashboard.collection.viewRow', { name: row.label })}
                            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                            href={row.href}
                          >
                            <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                          </Link>
                          {row.previewHref && (
                            <Link
                              aria-label={translate(locale, 'dashboard.collection.previewRow', { name: row.label })}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                              href={row.previewHref}
                              rel="noopener noreferrer"
                              target="_blank"
                            >
                              <ExternalLink aria-hidden="true" className="h-3.5 w-3.5" />
                            </Link>
                          )}
                          {canEdit && (
                            <Link
                              aria-label={translate(locale, 'dashboard.collection.editRow', { name: row.label })}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                              href={`${collectionHref}/${row.id}/edit`}
                            >
                              <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                            </Link>
                          )}
                          {canDelete && (
                            <button
                              aria-label={translate(locale, 'dashboard.collection.deleteRow', { name: row.label })}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setPendingDelete([row.id])}
                              type="button"
                            >
                              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 sm:px-5">
          <p className="text-xs text-muted-foreground">
            {translate(locale, 'dashboard.collection.visibleRows', { count: rows.length })} /{' '}
            <span className="font-medium text-foreground">
              {translate(locale, 'dashboard.collection.totalRows', { count: totalDocs })}
            </span>
          </p>
          <div className="flex items-center gap-2">
            <Button
              className="gap-1"
              disabled={page <= 1}
              onClick={() => updateParams({ page: String(page - 1) })}
              size="sm"
              variant="outline"
            >
              <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5" />
              {translate(locale, 'dashboard.collection.previous')}
            </Button>
            <span className="px-2 text-xs text-muted-foreground">
              {page} / {totalPages}
            </span>
            <Button
              className="gap-1"
              disabled={page >= totalPages}
              onClick={() => updateParams({ page: String(page + 1) })}
              size="sm"
              variant="outline"
            >
              {translate(locale, 'dashboard.collection.next')}
              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>

      {drawerRow && (
        <div className="fixed inset-0 z-[65] flex justify-end bg-zinc-950/35 backdrop-blur-sm">
          <button aria-label={translate(locale, 'dashboard.collection.closePreview')} className="absolute inset-0" onClick={() => setDrawerRow(null)} type="button" />
          <aside
            aria-label={translate(locale, 'dashboard.collection.preview', { name: drawerRow.label })}
            aria-modal="true"
            className="relative flex h-full w-full max-w-md flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-[#111113]"
            role="dialog"
            tabIndex={-1}
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  {translate(locale, 'common.preview')}
                </p>
                <h3 className="mt-1 truncate text-base font-semibold">{drawerRow.label}</h3>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {translate(locale, 'dashboard.detail.idLine', { name: singular, id: drawerRow.id })}
                </p>
              </div>
              <Button aria-label={translate(locale, 'dashboard.collection.closePreview')} onClick={() => setDrawerRow(null)} size="icon" variant="ghost">
                <X aria-hidden="true" className="h-4 w-4" />
              </Button>
            </div>
            <div className="h-0.5 app-brand-rule" />

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
              <dl className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {columns.map((column) => (
                  <div className="flex items-start justify-between gap-4 py-2.5" key={column.name}>
                    <dt className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">{column.label}</dt>
                    <dd className="min-w-0 truncate text-right text-xs font-medium">
                      {drawerRow.cells[column.name] ?? '—'}
                    </dd>
                  </div>
                ))}
              </dl>

              {canQuickStatus && statusField && statusOptions && (
                <div>
                  <label className="mb-2 block text-xs font-medium" htmlFor="drawer-status">
                    {translate(locale, 'common.edit')}{' '}
                    {translate(locale, 'legal.fields.status').toLowerCase()}
                  </label>
                  <select
                    className="app-focus-ring h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-800 dark:border-zinc-800 dark:bg-[#0c0c0e] dark:text-zinc-100"
                    disabled={drawerBusy}
                    id="drawer-status"
                    onChange={(event) =>
                      applyQuickUpdate(
                        statusField,
                        event.target.value,
                        filterLabels?.[event.target.value] ?? event.target.value,
                      )
                    }
                    value={drawerRow.raw[statusField] ?? statusOptions[0]}
                  >
                    {(drawerRow.raw[statusField] && !statusOptions.includes(drawerRow.raw[statusField])
                      ? [drawerRow.raw[statusField], ...statusOptions]
                      : statusOptions
                    ).map((option) => (
                      <option key={option} value={option}>
                        {filterLabels?.[option] ?? option}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {canQuickApproval && drawerRow.raw.approvalStatus === 'submitted' && (
                <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
                  <p className="text-xs font-medium">{translate(locale, 'dashboard.detail.approvalTitle')}</p>
                  <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {translate(locale, 'dashboard.detail.approvalNote')}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      className="flex-1"
                      disabled={drawerBusy}
                      onClick={() =>
                        applyQuickUpdate('approvalStatus', 'approved', translate(locale, 'common.approved'))
                      }
                      size="sm"
                    >
                      {translate(locale, 'common.approved')}
                    </Button>
                    <Button
                      className="flex-1"
                      disabled={drawerBusy}
                      onClick={() =>
                        applyQuickUpdate('approvalStatus', 'rejected', translate(locale, 'common.rejected'))
                      }
                      size="sm"
                      variant="outline"
                    >
                      {translate(locale, 'common.rejected')}
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 border-t border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <Link className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'flex-1')} href={drawerRow.href}>
                <Eye aria-hidden="true" className="h-3.5 w-3.5" />
                {translate(locale, 'common.detailLong')}
              </Link>
              {canEdit && (
                <Link
                  className={cn(buttonVariants({ size: 'sm' }), 'flex-1')}
                  href={`${collectionHref}/${drawerRow.id}/edit`}
                >
                  <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                  {translate(locale, 'common.edit')}
                </Link>
              )}
            </div>
          </aside>
        </div>
      )}

      {pendingDelete && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-zinc-950/40 px-4 backdrop-blur-sm">
          <button aria-label={translate(locale, 'common.cancel')} className="absolute inset-0" onClick={() => setPendingDelete(null)} type="button" />
          <div className="relative w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl dark:border-zinc-800 dark:bg-[#111113]">
            <h3 className="text-lg font-semibold">
              {translate(locale, 'dashboard.collection.confirmDelete')} ({pendingDelete.length})
            </h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {translate(locale, 'dashboard.detail.deleteNote')}
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <Button onClick={() => setPendingDelete(null)} variant="outline">
                {translate(locale, 'common.cancel')}
              </Button>
              <Button disabled={deleting} onClick={confirmDelete} variant="destructive">
                {deleting && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
                {translate(locale, 'common.delete')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
