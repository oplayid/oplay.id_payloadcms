import { ArrowLeft, Clock3, FileText, History, Paperclip } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { findDashboardDocumentByID } from '@/lib/dashboardCrud'
import { requireInternalUser } from '@/lib/legal/auth'
import { badgeTone, fieldLabel, relationLabel } from '@/lib/legal/dashboard'
import { formatDateID, formatDateTimeID, formatIDR, statusLabel } from '@/lib/legal/formatters'
import { cn } from '@/lib/legal/utils'

import {
  canDelete,
  canEdit,
  COLLECTION_META,
  getFormFields,
  getUnifiedDashboardContext,
  isSlugVisible,
  resolveSlug,
} from '../../../unified-collection-meta'
import { DetailActions } from '../../../components/detail-actions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

type Props = { params: Promise<{ slug: string; id: string }> }

const MONEY_FIELDS = new Set([
  'amount',
  'appliedRate',
  'balanceDue',
  'manualAmount',
  'retainerApplied',
  'retainerBalance',
  'subtotal',
  'taxAmount',
  'totalAmount',
])

function isDateField(name: string): boolean {
  return name.toLowerCase().includes('datetime') || ['date', 'dueDate', 'issueDate', 'transactionDate'].includes(name)
}

function entityId(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object' && 'id' in value) return String((value as { id: unknown }).id)
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

function renderValue(field: any, value: unknown): ReactNode {
  if (value === null || value === undefined || value === '') return <span className="text-muted-foreground">—</span>

  if (field.type === 'checkbox') {
    return <span className={value ? 'text-emerald-700' : 'text-muted-foreground'}>{value ? 'Ya' : 'Tidak'}</span>
  }

  if (field.type === 'select') {
    const text = ['status', 'approvalStatus', 'billingStatus', 'eventType', 'priority'].includes(field.name)
      ? statusLabel(String(value))
      : fieldLabel(String(value))
    return (
      <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1', badgeTone(String(value)))}>
        {text}
      </span>
    )
  }

  if (field.type === 'date') {
    return <span>{isDateField(field.name) ? formatDateTimeID(value as string) : formatDateID(value as string)}</span>
  }

  if (field.type === 'number') {
    return <span>{MONEY_FIELDS.has(field.name) ? formatIDR(value as number) : String(value)}</span>
  }

  if (field.type === 'relationship') {
    const list = Array.isArray(value) ? value : [value]
    return (
      <div className="flex flex-wrap gap-1.5">
        {list.map((entry, index) => {
          const id = entry && typeof entry === 'object' && 'id' in entry ? String((entry as any).id) : String(entry)
          const label = relationLabel(entry)
          const relationSlug = resolveSlug(String(field.relationTo ?? ''))
          return relationSlug && id ? (
            <Link
              className="rounded-md bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
              href={`/dashboard/collections/${relationSlug}/${id}`}
              key={`${id}-${index}`}
            >
              {label}
            </Link>
          ) : (
            <span className="rounded-md bg-muted px-2 py-1 text-xs" key={`${id}-${index}`}>{label}</span>
          )
        })}
      </div>
    )
  }

  if (['json', 'richText', 'point', 'advanced'].includes(String(field.type))) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
    return (
      <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed">
        {text}
      </pre>
    )
  }

  return <span>{String(value)}</span>
}

export default async function DocumentDetailPage({ params }: Props) {
  const { slug: rawSlug, id } = await params
  const slug = resolveSlug(rawSlug)
  if (!slug) notFound()

  const user = await requireInternalUser()
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) notFound()
  const meta = COLLECTION_META[slug]
  const listHref = `/dashboard/collections/${slug}`

  const [rawDoc, baseFields] = await Promise.all([
    findDashboardDocumentByID({ payload, user, context, slug, id, depth: 2 }),
    getFormFields(slug, payload, {
      id,
      user,
      tenantID: context.tenantID,
      branchID: context.branchID,
    }),
  ])
  const doc = (rawDoc ?? {}) as Record<string, any>
  if (!doc.id) notFound()

  // Payload's auth email is not part of collection.fields, so surface it explicitly.
  const fields = slug === 'users'
    ? [{ name: 'email', label: 'Email', type: 'text' }, ...baseFields]
    : baseFields

  let versions: any[] = []
  try {
    const result = await payload.findVersions({
      collection: slug,
      depth: 0,
      limit: 5,
      locale: context.locale,
      overrideAccess: false,
      req: context.req,
      sort: '-createdAt',
      user,
      where: { id: { equals: id } },
    })
    versions = result?.docs ?? []
  } catch {
    // Versioning is optional per collection; ignore adapters that do not expose it.
  }

  const title = String(doc[meta.titleField] ?? doc.id)
  const approvalField = fields.some((field) => field.name === 'approvalStatus') ? 'approvalStatus' as const : null
  const uploadUrl = slug === 'legal-documents' ? String(doc.url ?? '') : ''

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" href={listHref}>
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            Kembali ke {meta.label.toLowerCase()}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="truncate text-2xl font-semibold tracking-tight">{title}</h2>
            {doc.status && (
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium ring-1', badgeTone(String(doc.status)))}>
                {statusLabel(String(doc.status))}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {meta.singular} · ID {String(doc.id)}
          </p>
        </div>
        <DetailActions
          approvalField={approvalField}
          approvalStatus={doc.approvalStatus ? String(doc.approvalStatus) : undefined}
          canDelete={canDelete(slug, user, context.tenantID, context.branchID)}
          canEdit={canEdit(slug, user, context.tenantID, context.branchID)}
          id={id}
          listHref={listHref}
          slug={slug}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <CardTitle>Rincian {meta.singular.toLowerCase()}</CardTitle>
            <CardDescription>Data tersimpan sesuai hak akses akun Anda.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {fields.map((field) => (
              <div className="space-y-1.5" key={field.name}>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{field.label}</p>
                <div className="text-sm">{renderValue(field, doc[field.name])}</div>
              </div>
            ))}
            {uploadUrl && (
              <div className="space-y-1.5 sm:col-span-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Berkas</p>
                <a className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline" href={uploadUrl} target="_blank">
                  <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
                  Unduh berkas
                </a>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Informasi rekaman</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Dibuat</span>
                <span>{formatDateTimeID(doc.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">Diperbarui</span>
                <span>{formatDateTimeID(doc.updatedAt)}</span>
              </div>
              {entityId(doc.matter) && (
                <div className="flex flex-col gap-1 border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">Perkara terkait</span>
                  <Link
                    className="text-sm font-medium text-primary hover:underline"
                    href={`/dashboard/collections/matters/${entityId(doc.matter)}`}
                  >
                    {relationLabel(doc.matter)}
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <History aria-hidden="true" className="h-4 w-4" />
                Riwayat perubahan
              </CardTitle>
              <CardDescription>Lima versi terakhir yang tersimpan.</CardDescription>
            </CardHeader>
            <CardContent>
              {versions.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText aria-hidden="true" className="h-4 w-4" />
                  Belum ada riwayat versi.
                </div>
              ) : (
                <ul className="space-y-3">
                  {versions.map((version: any) => (
                    <li className="flex items-start gap-2 text-sm" key={version.id}>
                      <Clock3 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="font-medium">{formatDateTimeID(version.createdAt)}</p>
                        <p className="text-xs text-muted-foreground">Versi #{version.version ?? '—'}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
