import { ArrowLeft, Clock3, FileText, History, Paperclip } from 'lucide-react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'

import { canRequestManageMatters } from '@/access/legal/roles'
import { getMessages, translate } from '@/i18n/messages'
import { resolveTenantTimezone } from '@/lib/datetime'
import { findDashboardDocumentByID } from '@/lib/dashboardCrud'
import { requireInternalUser } from '@/lib/legal/auth'
import { badgeTone, fieldLabel, relationLabel } from '@/lib/legal/dashboard'
import { formatDateID, formatDateTimeID, formatIDR, statusLabel } from '@/lib/legal/formatters'
import { isPortalGrantActive } from '@/lib/legal/portalGrants'
import { cn } from '@/lib/legal/utils'

import {
  canDelete,
  canEdit,
  getFormFields,
  getLocalizedCollectionMeta,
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

function renderValue(
  field: any,
  value: unknown,
  locale: string | null | undefined,
  timeZone: string,
): ReactNode {
  const messages = getMessages(locale)
  if (value === null || value === undefined || value === '') {
    return <span className="text-muted-foreground">{messages.common.empty}</span>
  }

  if (field.type === 'checkbox') {
    return (
      <span className={value ? 'text-emerald-700' : 'text-muted-foreground'}>
        {value ? messages.common.yes : messages.common.no}
      </span>
    )
  }

  if (field.type === 'select') {
    const text = [
      'status',
      '_status',
      'approvalStatus',
      'billingStatus',
      'eventType',
      'priority',
    ].includes(field.name)
      ? statusLabel(String(value), locale)
      : fieldLabel(String(value), locale)
    return (
      <span className={cn('inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1', badgeTone(String(value)))}>
        {text}
      </span>
    )
  }

  if (field.type === 'date') {
    return (
      <span>
        {isDateField(field.name)
          ? formatDateTimeID(value as string, locale, timeZone)
          : formatDateID(value as string, locale, timeZone)}
      </span>
    )
  }

  if (field.type === 'number') {
    return <span>{MONEY_FIELDS.has(field.name) ? formatIDR(value as number, locale) : String(value)}</span>
  }

  if (field.type === 'relationship') {
    const list = Array.isArray(value) ? value : [value]
    return (
      <div className="flex flex-wrap gap-1.5">
        {list.map((entry, index) => {
          const id = entry && typeof entry === 'object' && 'id' in entry ? String((entry as any).id) : String(entry)
          const label = relationLabel(entry, locale)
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
  const { payload, context, enabledModules, tenant } = await getUnifiedDashboardContext(user)
  const timeZone = resolveTenantTimezone(tenant)
  if (!isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)) notFound()
  const messages = getMessages(context.locale)
  const meta = getLocalizedCollectionMeta(slug, context.locale)
  const listHref = `/dashboard/collections/${slug}`

  const [rawDoc, baseFields] = await Promise.all([
    findDashboardDocumentByID({ payload, user, context, slug, id, depth: 2 }),
    getFormFields(slug, payload, {
      id,
      user,
      tenantID: context.tenantID,
      branchID: context.branchID,
      locale: context.locale,
    }),
  ])
  const doc = (rawDoc ?? {}) as Record<string, any>
  if (!doc.id) notFound()

  let portalAccess: { activeCount: number; canManage: boolean } | undefined
  if (slug === 'matters' && canRequestManageMatters({ ...context.req, user })) {
    try {
      const grants = await payload.find({
        collection: 'legal-portal-grants' as never,
        where: { matter: { equals: id }, revokedAt: { exists: false } },
        limit: 100,
        depth: 0,
        locale: context.locale,
        overrideAccess: false,
        req: context.req,
        user,
      })
      const activeGrants = grants.docs.filter(
        (grant: { tokenUsedAt?: string | null }) =>
          isPortalGrantActive(grant as never) && !grant.tokenUsedAt,
      )
      portalAccess = {
        activeCount: activeGrants.length,
        canManage: true,
      }
    } catch {
      portalAccess = { activeCount: 0, canManage: true }
    }
  }

  // Payload's auth email is not part of collection.fields, so surface it explicitly.
  const fields = slug === 'users'
    ? [{ name: 'email', label: messages.admin.fields.email.label, type: 'text' }, ...baseFields]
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
            {translate(context.locale, 'dashboard.detail.backTo', {
              name: meta.label.toLowerCase(),
            })}
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h2 className="truncate text-2xl font-semibold tracking-tight">{title}</h2>
            {doc.status && (
              <span className={cn('rounded-full px-2.5 py-1 text-xs font-medium ring-1', badgeTone(String(doc.status)))}>
                {statusLabel(String(doc.status), context.locale)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {translate(context.locale, 'dashboard.detail.idLine', {
              name: meta.singular,
              id: String(doc.id),
            })}
          </p>
        </div>
        <DetailActions
          approvalField={approvalField}
          approvalStatus={doc.approvalStatus ? String(doc.approvalStatus) : undefined}
          canDelete={canDelete(slug, user, context.tenantID, context.branchID)}
          canEdit={canEdit(slug, user, context.tenantID, context.branchID)}
          id={id}
          listHref={listHref}
          portalAccess={portalAccess}
          slug={slug}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <CardHeader>
            <CardTitle>
              {translate(context.locale, 'dashboard.detail.title', {
                name: meta.singular.toLowerCase(),
              })}
            </CardTitle>
            <CardDescription>{messages.dashboard.detail.description}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
            {fields.map((field) => (
              <div className="space-y-1.5" key={field.name}>
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{field.label}</p>
                <div className="text-sm">{renderValue(field, doc[field.name], context.locale, timeZone)}</div>
              </div>
            ))}
            {uploadUrl && (
              <div className="space-y-1.5 sm:col-span-2">
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {messages.dashboard.detail.file}
                </p>
                <a className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline" href={uploadUrl} target="_blank">
                  <Paperclip aria-hidden="true" className="h-3.5 w-3.5" />
                  {messages.dashboard.detail.downloadFile}
                </a>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{messages.dashboard.detail.recordInfo}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">{messages.dashboard.detail.createdAt}</span>
                <span>{formatDateTimeID(doc.createdAt, context.locale, timeZone)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-muted-foreground">{messages.dashboard.detail.updatedAt}</span>
                <span>{formatDateTimeID(doc.updatedAt, context.locale, timeZone)}</span>
              </div>
              {entityId(doc.matter) && (
                <div className="flex flex-col gap-1 border-t border-border pt-3">
                  <span className="text-xs text-muted-foreground">
                    {messages.dashboard.detail.relatedMatter}
                  </span>
                  <Link
                    className="text-sm font-medium text-primary hover:underline"
                    href={`/dashboard/collections/matters/${entityId(doc.matter)}`}
                  >
                    {relationLabel(doc.matter, context.locale)}
                  </Link>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <History aria-hidden="true" className="h-4 w-4" />
                {messages.dashboard.detail.historyTitle}
              </CardTitle>
              <CardDescription>{messages.dashboard.detail.historyDescription}</CardDescription>
            </CardHeader>
            <CardContent>
              {versions.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <FileText aria-hidden="true" className="h-4 w-4" />
                  {messages.dashboard.detail.noVersions}
                </div>
              ) : (
                <ul className="space-y-3">
                  {versions.map((version: any) => (
                    <li className="flex items-start gap-2 text-sm" key={version.id}>
                      <Clock3 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                      <div>
                        <p className="font-medium">{formatDateTimeID(version.createdAt, context.locale, timeZone)}</p>
                        <p className="text-xs text-muted-foreground">
                          {translate(context.locale, 'dashboard.detail.versionLine', {
                            number: version.version ?? messages.common.empty,
                          })}
                        </p>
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
