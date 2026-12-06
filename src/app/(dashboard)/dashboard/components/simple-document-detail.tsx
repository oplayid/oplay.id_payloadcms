import { ArrowLeft, Pencil } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { AppLocale } from '@/i18n/locales'
import { getMessages, translate } from '@/i18n/messages'
import { getNestedValue } from '@/lib/dashboardCrud'
import { fieldLabel, relationLabel } from '@/lib/legal/dashboard'
import { formatDateID, formatIDR } from '@/lib/legal/formatters'
import { cn } from '@/lib/legal/utils'
import { getServerAppLocale } from '@/lib/serverLocale'

import type { DashboardFieldView } from '@/lib/dashboardCrud'

function renderValue(
  field: DashboardFieldView,
  value: unknown,
  locale: AppLocale,
  timeZone?: string,
): ReactNode {
  if (value === null || value === undefined || value === '') {
    return <span className="text-muted-foreground">{getMessages(locale).common.empty}</span>
  }

  if (field.type === 'checkbox') {
    return <span>{translate(locale, value ? 'common.yes' : 'common.no')}</span>
  }
  if (field.type === 'select' || field.type === 'selectMany') {
    const values = Array.isArray(value) ? value : [value]
    return (
      <div className="flex flex-wrap gap-1.5">
        {values.map((entry) => (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium" key={String(entry)}>
            {fieldLabel(String(entry), locale) || String(entry)}
          </span>
        ))}
      </div>
    )
  }
  if (field.type === 'relationship' || field.type === 'upload') {
    const values = Array.isArray(value) ? value : [value]
    return (
      <div className="flex flex-wrap gap-1.5">
        {values.map((entry, index) => (
          <span className="rounded-md bg-muted px-2 py-1 text-xs" key={`${String(entry)}-${index}`}>
            {relationLabel(entry, locale)}
          </span>
        ))}
      </div>
    )
  }
  if (field.type === 'date') return <span>{formatDateID(String(value), locale, timeZone)}</span>
  if (field.type === 'number') return <span>{formatIDR(Number(value), locale)}</span>
  if (['json', 'richText', 'point', 'advanced'].includes(field.type)) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
    return (
      <pre className="max-h-80 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed">
        {text}
      </pre>
    )
  }

  return <span className="break-words">{String(value)}</span>
}

export async function SimpleDocumentDetail({
  canEdit,
  doc,
  editHref,
  fields,
  id,
  listHref,
  locale,
  singular,
  timeZone,
  title,
}: {
  canEdit: boolean
  doc: Record<string, unknown>
  editHref: string
  fields: DashboardFieldView[]
  id: string
  listHref: string
  locale?: AppLocale
  singular: string
  timeZone?: string
  title: string
}) {
  const activeLocale = locale ?? (await getServerAppLocale())
  const visible = fields.filter((field) => !field.system && field.name !== '__file')

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Link className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" href={listHref}>
            <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
            {translate(activeLocale, 'dashboard.detail.backToList')}
          </Link>
          <h2 className="mt-2 truncate text-2xl font-semibold tracking-tight">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {translate(activeLocale, 'dashboard.detail.idLine', { name: singular, id })}
          </p>
        </div>
        {canEdit && (
          <Link className={cn('inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90')} href={editHref}>
            <Pencil aria-hidden="true" className="h-4 w-4" />
            {translate(activeLocale, 'dashboard.detail.editData')}
          </Link>
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>{translate(activeLocale, 'dashboard.detail.title', { name: singular.toLowerCase() })}</CardTitle>
          <CardDescription>{translate(activeLocale, 'dashboard.detail.description')}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
          {visible.map((field) => (
            <div className="space-y-1.5" key={field.name}>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{field.label}</p>
              <div className="text-sm">{renderValue(field, getNestedValue(doc, field.name), activeLocale, timeZone)}</div>
            </div>
          ))}
          {visible.length === 0 && (
            <p className="text-sm text-muted-foreground">{translate(activeLocale, 'dashboard.detail.noFields')}</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
