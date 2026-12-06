import { CalendarClock, FileText, FolderOpen, ReceiptText } from 'lucide-react'
import Link from 'next/link'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  getClientDockets,
  getClientInvoices,
  getClientMatters,
  requireClientUser,
  resolveUserTimezone,
} from '@/lib/legal/auth'
import { badgeTone, relationLabel } from '@/lib/legal/dashboard'
import {
  formatDateID,
  formatDateTimeID,
  formatIDR,
  matterTypeLabel,
  statusLabel,
} from '@/lib/legal/formatters'
import { translate } from '@/i18n/messages'
import { getServerAppLocale } from '@/lib/serverLocale'
import { cn } from '@/lib/legal/utils'

type Doc = Record<string, any>

function asDocs(value: unknown): Doc[] {
  return Array.isArray(value) ? (value as Doc[]) : []
}

function text(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function toNumber(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

function EmptyState({ children }: { children: string }) {
  return (
    <p className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">{children}</p>
  )
}

const ACTIVE_STATUSES = ['conflict_check', 'open', 'on_hold']

export default async function PortalPage() {
  const user = await requireClientUser()
  const locale = await getServerAppLocale()
  const timeZone = await resolveUserTimezone(user)
  const [mattersResult, docketsResult, invoicesResult] = await Promise.all([
    getClientMatters(user, locale),
    getClientDockets(user, locale),
    getClientInvoices(user, locale),
  ])

  const matters = asDocs(mattersResult?.docs)
  const activeMatters = matters.filter((matter) => ACTIVE_STATUSES.includes(matter.status))

  // Snapshot waktu saat render server; aman untuk server component.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now()
  const upcomingDockets = asDocs(docketsResult?.docs)
    .filter((docket) => {
      const timestamp = new Date(docket.startDateTime).getTime()
      return Number.isFinite(timestamp) && timestamp >= now
    })
    .sort((a, b) => new Date(a.startDateTime).getTime() - new Date(b.startDateTime).getTime())

  const invoices = asDocs(invoicesResult?.docs).filter((invoice) => invoice.status !== 'draft')
  const totalTagihan = invoices.reduce(
    (total, invoice) => total + toNumber(invoice.totalAmount ?? invoice.manualAmount),
    0,
  )
  const totalBelumDibayar = invoices.reduce(
    (total, invoice) => total + toNumber(invoice.balanceDue),
    0,
  )

  const stats = [
    {
      icon: FolderOpen,
      label: translate(locale, 'portal.summary.stats.activeMatters'),
      value: String(activeMatters.length),
    },
    {
      icon: CalendarClock,
      label: translate(locale, 'portal.summary.stats.upcomingDockets'),
      value: String(upcomingDockets.length),
    },
    {
      icon: ReceiptText,
      label: translate(locale, 'portal.summary.stats.totalInvoices'),
      value: formatIDR(totalTagihan, locale),
    },
    {
      icon: FileText,
      label: translate(locale, 'portal.summary.stats.unpaid'),
      value: formatIDR(totalBelumDibayar, locale),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 py-1">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">
            {translate(locale, 'portal.summary.eyebrow')}
          </p>
          <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
            {translate(locale, 'portal.summary.title')}
          </h1>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {translate(locale, 'portal.summary.subtitle')}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: 'var(--brand-primary, #18181b)' }}
          />
          {translate(locale, 'portal.summary.freshBadge')}
        </span>
      </div>

      <section
        aria-label={translate(locale, 'portal.summary.statsAria')}
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
      >
        {stats.map((stat) => {
          const Icon = stat.icon
          return (
            <Card className="shadow-none" key={stat.label}>
              <CardContent className="p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {stat.label}
                  </span>
                  <Icon
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 text-zinc-500"
                    strokeWidth={1.75}
                  />
                </div>
                <p className="truncate text-lg font-semibold tracking-tight tabular-nums sm:text-xl">
                  {stat.value}
                </p>
              </CardContent>
            </Card>
          )
        })}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader className="space-y-1 pb-3">
            <CardTitle className="text-sm">{translate(locale, 'portal.summary.matters.title')}</CardTitle>
            <CardDescription>
              {translate(locale, 'portal.summary.matters.description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {matters.length === 0 ? (
              <EmptyState>{translate(locale, 'portal.summary.matters.empty')}</EmptyState>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {matters.map((matter) => (
                  <li className="py-2.5 first:pt-0 last:pb-0" key={matter.id}>
                    <Link
                      className="app-focus-ring -mx-2 block rounded-lg p-2 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/60"
                      href={`/portal/matters/${matter.id}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="truncate text-sm font-medium">{text(matter.title)}</p>
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1',
                            badgeTone(matter.status),
                          )}
                        >
                          {statusLabel(matter.status, locale)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {text(matter.matterNumber)} · {matterTypeLabel(matter.matterType, locale)} ·{' '}
                        {formatDateID(matter.updatedAt ?? matter.createdAt, locale, timeZone)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader className="space-y-1 pb-3">
            <CardTitle className="text-sm">{translate(locale, 'portal.summary.dockets.title')}</CardTitle>
            <CardDescription>
              {translate(locale, 'portal.summary.dockets.description')}
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-0">
            {upcomingDockets.length === 0 ? (
              <EmptyState>{translate(locale, 'portal.summary.dockets.empty')}</EmptyState>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {upcomingDockets.slice(0, 5).map((docket) => (
                  <li className="py-2.5 first:pt-0 last:pb-0" key={docket.id}>
                    <p className="truncate text-sm font-medium">{text(docket.title)}</p>
                    <p className="mt-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {formatDateTimeID(docket.startDateTime, locale, timeZone)} ·{' '}
                      {relationLabel(docket.matter, locale)}
                    </p>
                    {text(docket.location) && (
                      <p className="mt-1 truncate text-[11px] text-zinc-400">{text(docket.location)}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-none">
        <CardHeader className="space-y-1 pb-3">
          <CardTitle className="text-sm">{translate(locale, 'portal.summary.invoices.title')}</CardTitle>
          <CardDescription>
            {translate(locale, 'portal.summary.invoices.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {invoices.length === 0 ? (
            <EmptyState>{translate(locale, 'portal.summary.invoices.empty')}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-left text-[10px] font-medium uppercase tracking-widest text-zinc-400 dark:border-zinc-800">
                    <th className="pb-2 font-medium">
                      {translate(locale, 'portal.summary.invoices.columns.number')}
                    </th>
                    <th className="pb-2 font-medium">
                      {translate(locale, 'portal.summary.invoices.columns.matter')}
                    </th>
                    <th className="pb-2 font-medium">
                      {translate(locale, 'portal.summary.invoices.columns.dueDate')}
                    </th>
                    <th className="pb-2 font-medium">
                      {translate(locale, 'portal.summary.invoices.columns.status')}
                    </th>
                    <th className="pb-2 text-right font-medium">
                      {translate(locale, 'portal.summary.invoices.columns.total')}
                    </th>
                    <th className="pb-2 text-right font-medium">
                      {translate(locale, 'portal.summary.invoices.columns.balance')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {invoices.map((invoice) => (
                    <tr className="transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/40" key={invoice.id}>
                      <td className="py-2.5 font-medium tabular-nums">{text(invoice.invoiceNumber)}</td>
                      <td className="py-2.5 text-zinc-500 dark:text-zinc-400">
                        {relationLabel(invoice.matter, locale)}
                      </td>
                      <td className="py-2.5 text-zinc-500 dark:text-zinc-400 tabular-nums">
                        {formatDateID(invoice.dueDate, locale, timeZone)}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-medium ring-1',
                            badgeTone(invoice.status),
                          )}
                        >
                          {statusLabel(invoice.status, locale)}
                        </span>
                      </td>
                      <td className="py-2.5 text-right tabular-nums">
                        {formatIDR(invoice.totalAmount ?? invoice.manualAmount, locale)}
                      </td>
                      <td className="py-2.5 text-right font-medium tabular-nums">
                        {formatIDR(invoice.balanceDue, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
