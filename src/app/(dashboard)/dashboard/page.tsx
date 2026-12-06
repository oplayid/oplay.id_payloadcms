import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileCheck2,
  FileText,
  Globe2,
  Inbox,
  Package,
  Plus,
  ReceiptText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'

import { getChildTenantOverview } from '@/lib/dashboard/childTenants'
import type { DashboardTenantContext } from '@/lib/dashboardCrud'
import { getMessages, translate, type MessageKey } from '@/i18n/messages'
import { resolveTenantTimezone, zonedHour } from '@/lib/datetime'
import { requireInternalUser } from '@/lib/legal/auth'
import { fieldLabel, relationLabel, serviceModuleLabel } from '@/lib/legal/dashboard'
import { formatDateID, formatIDR, statusLabel } from '@/lib/legal/formatters'
import { effectiveRoleLabel } from '@/lib/platform/effectiveRole'
import { cn } from '@/lib/legal/utils'

import { ActivityTabs, type ActivityTab } from './components/activity-tabs'
import { QuickTaskItem } from './components/quick-task-item'
import { RangeTabs } from './components/range-tabs'
import {
  canCreate,
  canEdit,
  getUnifiedDashboardContext,
  isSlugVisible,
  normalizeTenantModules,
  unifiedScopeWhere,
  type TenantModule,
  type UnifiedSlug,
} from './unified-collection-meta'

type Doc = Record<string, any>
type Params = { range?: string | string[] }

const TENANT_CATEGORY_LABELS: Record<string, MessageKey> = {
  platform: 'admin.tenantCategories.platform',
  'law-firm': 'admin.tenantCategories.lawFirm',
  'obh-nonprofit': 'admin.tenantCategories.legalAid',
  'umkm-catalog': 'admin.tenantCategories.umkm',
  'company-profile': 'admin.tenantCategories.companyProfile',
}

type QueryEnv = {
  payload: any
  context: DashboardTenantContext
  enabledModules: TenantModule[]
  user: any
}

type Kpi = {
  icon: LucideIcon
  label: string
  value: string
  note: string
  badge: string
  href: string
  priority: number
}

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

function docs(value: unknown): Doc[] {
  return Array.isArray(value) ? (value as Doc[]) : []
}

function number(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

function intlLocale(locale: unknown): string {
  return locale === 'en' ? 'en-US' : 'id-ID'
}

function greeting(locale: unknown, timeZone?: string): string {
  const hour = zonedHour(new Date(), timeZone)
  if (hour < 11) return translate(locale, 'dashboard.home.greeting.morning')
  if (hour < 15) return translate(locale, 'dashboard.home.greeting.afternoon')
  if (hour < 18) return translate(locale, 'dashboard.home.greeting.lateAfternoon')
  return translate(locale, 'dashboard.home.greeting.evening')
}

function hours(value: number, locale: unknown): string {
  const formatted = new Intl.NumberFormat(intlLocale(locale), {
    maximumFractionDigits: 1,
  }).format(value)
  return `${formatted} ${translate(locale, 'dashboard.home.hoursUnit')}`
}

async function findDashboardDocs(
  env: QueryEnv,
  collection: UnifiedSlug,
  options: { limit?: number; sort?: string; where?: any } = {},
): Promise<{ docs: Doc[]; totalDocs: number }> {
  try {
    const result = await env.payload.find({
      collection,
      depth: 1,
      limit: options.limit ?? 1000,
      locale: env.context.locale,
      overrideAccess: false,
      req: env.context.req,
      sort: options.sort,
      user: env.user,
      where: unifiedScopeWhere(collection, options.where, env.context, env.user),
    })
    return { docs: docs(result?.docs), totalDocs: number(result?.totalDocs) }
  } catch {
    return { docs: [], totalDocs: 0 }
  }
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await requireInternalUser()
  const { payload, context, enabledModules, tenant } = await getUnifiedDashboardContext(user)
  const timeZone = resolveTenantTimezone(tenant)
  const messages = getMessages(context.locale)
  const t = (key: MessageKey, variables?: Record<string, string | number>) =>
    translate(context.locale, key, variables)
  const roleLabel = await effectiveRoleLabel({
    payload,
    user,
    tenantID: context.tenantID,
    branchID: context.branchID,
    enabledModules,
    locale: context.locale,
  })
  const { range: rangeParam } = await searchParams

  const parsedRange = Number(first(rangeParam))
  const range = [7, 30, 90].includes(parsedRange) ? parsedRange : 30
  const now = new Date()
  const from = new Date(now.getTime() - range * 24 * 60 * 60 * 1000)
  const soon = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
  const env: QueryEnv = { payload, context, enabledModules, user }
  const childOverview = await getChildTenantOverview({ payload, user, context })

  const activeModules = normalizeTenantModules(enabledModules)
  const canWeb = activeModules.includes('web-builder')
  const canLegal = activeModules.includes('legal-cases')
  const canEcom = activeModules.includes('ecommerce-catalog')
  const canSee = (slug: UnifiedSlug) =>
    isSlugVisible(slug, enabledModules, user, context.tenantID, context.branchID)

  const [
    pageCount,
    postCount,
    matterResult,
    activityResult,
    invoiceResult,
    expenseResult,
    docketResult,
    taskResult,
    productCount,
    inquiryCount,
    recentPages,
    recentPosts,
    recentProducts,
    recentInquiries,
    draftPages,
  ] = await Promise.all([
    canSee('pages') ? findDashboardDocs(env, 'pages', { limit: 1 }) : null,
    canSee('posts') ? findDashboardDocs(env, 'posts', { limit: 1 }) : null,
    canSee('matters') ? findDashboardDocs(env, 'matters', { sort: '-updatedAt' }) : null,
    canSee('activities')
      ? findDashboardDocs(env, 'activities', {
          sort: '-date',
          where: {
            and: [
              { approvalStatus: { equals: 'approved' } },
              { isBillable: { equals: true } },
              { date: { greater_than_equal: from.toISOString() } },
            ],
          },
        })
      : null,
    canSee('invoices')
      ? findDashboardDocs(env, 'invoices', {
          sort: 'dueDate',
          where: { status: { in: ['sent', 'partially_paid', 'overdue'] } },
        })
      : null,
    canSee('expenses')
      ? findDashboardDocs(env, 'expenses', {
          sort: 'date',
          where: { approvalStatus: { equals: 'submitted' } },
        })
      : null,
    canSee('dockets')
      ? findDashboardDocs(env, 'dockets', {
          limit: 6,
          sort: 'startDateTime',
          where: {
            startDateTime: {
              greater_than_equal: now.toISOString(),
              less_than_equal: soon.toISOString(),
            },
          },
        })
      : null,
    canSee('tasks')
      ? findDashboardDocs(env, 'tasks', {
          limit: 6,
          sort: 'dueDate',
          where: {
            and: [
              { assignedTo: { equals: user.id } },
              { status: { not_equals: 'done' } },
            ],
          },
        })
      : null,
    canSee('products') ? findDashboardDocs(env, 'products', { limit: 1 }) : null,
    canSee('catalog-inquiries')
      ? findDashboardDocs(env, 'catalog-inquiries', {
          limit: 1,
          where: { status: { equals: 'new' } },
        })
      : null,
    canSee('pages') ? findDashboardDocs(env, 'pages', { limit: 3, sort: '-updatedAt' }) : null,
    canSee('posts') ? findDashboardDocs(env, 'posts', { limit: 3, sort: '-updatedAt' }) : null,
    canSee('products') ? findDashboardDocs(env, 'products', { limit: 5, sort: '-updatedAt' }) : null,
    canSee('catalog-inquiries')
      ? findDashboardDocs(env, 'catalog-inquiries', { limit: 5, sort: '-createdAt' })
      : null,
    canSee('pages')
      ? findDashboardDocs(env, 'pages', {
          limit: 4,
          sort: '-updatedAt',
          where: { _status: { equals: 'draft' } },
        })
      : null,
  ])

  const kpiCandidates: Kpi[] = []

  if (childOverview.available) {
    kpiCandidates.push({
      icon: Building2,
      label: t('dashboard.home.kpi.childTenant'),
      value: String(childOverview.total),
      note: t('dashboard.home.kpi.childTenantNote'),
      badge: t('dashboard.home.kpi.governance'),
      href: '/dashboard/collections/tenants',
      priority: 11,
    })
  }

  if (canWeb) {
    kpiCandidates.push(
      {
        icon: FileText,
        label: t('dashboard.home.kpi.websitePages'),
        value: String(pageCount?.totalDocs ?? 0),
        note: t('dashboard.home.kpi.websitePagesNote'),
        badge: t('dashboard.home.kpi.web'),
        href: '/dashboard/collections/pages',
        priority: 5,
      },
      {
        icon: Globe2,
        label: t('dashboard.home.kpi.articles'),
        value: String(postCount?.totalDocs ?? 0),
        note: t('dashboard.home.kpi.articlesNote'),
        badge: t('dashboard.home.kpi.publication'),
        href: '/dashboard/collections/posts',
        priority: 4,
      },
    )
  }

  if (canLegal) {
    const matterDocs = matterResult?.docs ?? []
    const activeMatters = matterDocs.filter((matter) => ['open', 'on_hold'].includes(String(matter.status)))
    const activityDocs = activityResult?.docs ?? []
    const billableHours = activityDocs.reduce((total, activity) => total + number(activity.durationHours), 0)
    const agingDocs = (invoiceResult?.docs ?? []).filter((invoice) => {
      const due = new Date(invoice.dueDate).getTime()
      return Number.isFinite(due) && due < now.getTime()
    })
    const agingAmount = agingDocs.reduce(
      (total, invoice) => total + number(invoice.balanceDue ?? invoice.totalAmount),
      0,
    )

    kpiCandidates.push(
      {
        icon: BriefcaseBusiness,
        label: t('dashboard.home.kpi.activeMatters'),
        value: String(activeMatters.length),
        note: t('dashboard.home.kpi.activeMattersNote', { total: matterDocs.length }),
        badge: t('dashboard.home.kpi.active'),
        href: '/dashboard/collections/matters?status=open,on_hold',
        priority: 10,
      },
      {
        icon: CalendarClock,
        label: t('dashboard.home.kpi.hearings', { days: 14 }),
        value: String(docketResult?.totalDocs ?? 0),
        note: t('dashboard.home.kpi.hearingsNote'),
        badge: t('dashboard.home.kpi.upcoming'),
        href: '/dashboard/collections/dockets',
        priority: 9,
      },
    )

    if (canSee('activities')) {
      kpiCandidates.push({
        icon: Clock3,
        label: t('dashboard.home.kpi.billableHours'),
        value: hours(billableHours, context.locale),
        note: t('dashboard.home.kpi.billableNote', { days: range }),
        badge: t('dashboard.home.kpi.days', { days: range }),
        href: '/dashboard/collections/activities',
        priority: 3,
      })
    }

    if (canSee('invoices')) {
      kpiCandidates.push({
        icon: ReceiptText,
        label: t('dashboard.home.kpi.overdueReceivables'),
        value: formatIDR(agingAmount, context.locale),
        note: t('dashboard.home.kpi.overdueNote', { total: agingDocs.length }),
        badge: t('dashboard.home.kpi.overdue'),
        href: '/dashboard/collections/invoices?status=sent,partially_paid,overdue',
        priority: 7,
      })
    }

    if (canSee('expenses')) {
      kpiCandidates.push({
        icon: FileCheck2,
        label: t('dashboard.home.kpi.pendingExpenses'),
        value: String(expenseResult?.totalDocs ?? 0),
        note: t('dashboard.home.kpi.pendingExpensesNote'),
        badge: messages.common.pending,
        href: '/dashboard/collections/expenses?approvalStatus=submitted',
        priority: 8,
      })
    }
  }

  if (canEcom) {
    kpiCandidates.push(
      {
        icon: Package,
        label: t('dashboard.home.kpi.catalogProducts'),
        value: String(productCount?.totalDocs ?? 0),
        note: t('dashboard.home.kpi.catalogProductsNote'),
        badge: t('dashboard.home.kpi.catalog'),
        href: '/dashboard/collections/products',
        priority: 6,
      },
      {
        icon: Inbox,
        label: t('dashboard.home.kpi.newInquiries'),
        value: String(inquiryCount?.totalDocs ?? 0),
        note: t('dashboard.home.kpi.newInquiriesNote'),
        badge: t('dashboard.home.newBadge'),
        href: '/dashboard/collections/catalog-inquiries',
        priority: 8,
      },
    )
  }

  const kpis = [...kpiCandidates].sort((a, b) => b.priority - a.priority).slice(0, 4)

  const canCreateVisible = (slug: UnifiedSlug) =>
    canSee(slug) && canCreate(slug, user, context.tenantID, context.branchID)

  const quickActions = [
    canCreateVisible('pages')
      ? { href: '/dashboard/collections/pages/new', icon: FileText, label: t('dashboard.home.quick.newPage') }
      : null,
    canCreateVisible('matters')
      ? { href: '/dashboard/collections/matters/new', icon: BriefcaseBusiness, label: t('dashboard.home.quick.newMatter') }
      : null,
    canCreateVisible('dockets')
      ? { href: '/dashboard/collections/dockets/new', icon: CalendarDays, label: t('dashboard.home.quick.addDocket') }
      : null,
    canCreateVisible('products')
      ? { href: '/dashboard/collections/products/new', icon: Package, label: t('dashboard.home.quick.newProduct') }
      : null,
    canSee('tenants') && canEdit('tenants', user, context.tenantID, context.branchID)
      ? { href: '/dashboard/site-settings', icon: Settings, label: t('dashboard.home.quick.siteSettings') }
      : null,
    canSee('matters')
      ? { href: '/dashboard/conflict-check', icon: ShieldCheck, label: t('dashboard.home.quick.conflictCheck') }
      : null,
  ].filter((action): action is { href: string; icon: LucideIcon; label: string } => Boolean(action)).slice(0, 6)

  const pendingItems: Array<{ id: string; title: string; detail: string; href: string; badge: string }> = []

  if (canSee('expenses')) {
    for (const expense of (expenseResult?.docs ?? []).slice(0, 3)) {
      pendingItems.push({
        id: `expense-${expense.id}`,
        title: String(expense.title ?? expense.description ?? t('dashboard.home.pending.expenseFallback')),
        detail: `${fieldLabel(String(expense.category ?? ''), context.locale)} · ${formatIDR(expense.amount, context.locale)}`,
        href: `/dashboard/collections/expenses/${expense.id}`,
        badge: t('dashboard.home.pending.expenseBadge'),
      })
    }
  }

  if (canSee('pages')) {
    for (const page of (draftPages?.docs ?? []).slice(0, 2)) {
      pendingItems.push({
        id: `page-${page.id}`,
        title: String(page.title ?? t('dashboard.home.pending.pageFallback')),
        detail: t('dashboard.home.pending.draftWaiting'),
        href: `/dashboard/collections/pages/${page.id}`,
        badge: messages.common.draft,
      })
    }
  }

  if (canSee('catalog-inquiries')) {
    for (const inquiry of (recentInquiries?.docs ?? []).filter((doc) => doc.status === 'new').slice(0, 2)) {
      pendingItems.push({
        id: `inquiry-${inquiry.id}`,
        title: String(inquiry.customerName ?? inquiry.id),
        detail: String(inquiry.customerPhone ?? t('dashboard.home.pending.inquiryFallback')),
        href: `/dashboard/collections/catalog-inquiries/${inquiry.id}`,
        badge: t('dashboard.home.pending.lead'),
      })
    }
  }

  const tabs: ActivityTab[] = []

  if (canSee('dockets')) {
    tabs.push({
      id: 'dockets',
      label: t('dashboard.home.tabs.dockets'),
      icon: 'calendar',
      items: (docketResult?.docs ?? []).map((docket) => {
        const date = new Date(docket.startDateTime)
        return {
          id: String(docket.id),
          title: String(docket.title ?? t('dashboard.home.tabs.eventFallback')),
          subtitle: `${relationLabel(docket.matter, context.locale)} · ${date.toLocaleTimeString(intlLocale(context.locale), { hour: '2-digit', minute: '2-digit', timeZone })}`,
          meta: Number.isNaN(date.getTime())
            ? messages.common.empty
            : date.toLocaleDateString(intlLocale(context.locale), { day: '2-digit', month: 'short', timeZone }),
          status: String(docket.eventType ?? ''),
          statusLabel: statusLabel(String(docket.eventType ?? ''), context.locale),
          href: `/dashboard/collections/dockets/${docket.id}`,
        }
      }),
    })
  }

  if (canSee('matters')) {
    tabs.push({
      id: 'matters',
      label: t('dashboard.home.tabs.matters'),
      icon: 'briefcase',
      items: (matterResult?.docs ?? []).slice(0, 8).map((matter) => ({
        id: String(matter.id),
        title: String(matter.title ?? matter.matterNumber ?? t('dashboard.home.tabs.matterFallback')),
        subtitle: `${relationLabel(matter.client, context.locale)} · ${formatDateID(matter.updatedAt, context.locale, timeZone)}`,
        meta: String(matter.matterNumber ?? '').slice(0, 4) || t('dashboard.home.matterCode'),
        status: String(matter.status ?? ''),
        statusLabel: statusLabel(String(matter.status ?? ''), context.locale),
        href: `/dashboard/collections/matters/${matter.id}`,
      })),
    })
  }

  if (canSee('catalog-inquiries')) {
    tabs.push({
      id: 'inquiries',
      label: t('dashboard.home.tabs.inquiries'),
      icon: 'inbox',
      items: (recentInquiries?.docs ?? []).map((inquiry) => ({
        id: String(inquiry.id),
        title: String(inquiry.customerName ?? inquiry.id),
        subtitle: `${String(inquiry.customerPhone ?? '')} · ${formatDateID(inquiry.createdAt, context.locale, timeZone)}`,
        meta: t('dashboard.home.inquiryCode'),
        status: String(inquiry.status ?? ''),
        statusLabel: statusLabel(String(inquiry.status ?? ''), context.locale),
        href: `/dashboard/collections/catalog-inquiries/${inquiry.id}`,
      })),
    })
  }

  if (canWeb) {
    const webRecent = [
      ...(recentPages?.docs ?? []).map((doc) => ({ doc, slug: 'pages' as const })),
      ...(recentPosts?.docs ?? []).map((doc) => ({ doc, slug: 'posts' as const })),
    ]
      .sort((a, b) => new Date(b.doc.updatedAt ?? 0).getTime() - new Date(a.doc.updatedAt ?? 0).getTime())
      .slice(0, 8)

    tabs.push({
      id: 'content',
      label: t('dashboard.home.tabs.webContent'),
      icon: 'globe',
      items: webRecent.map(({ doc, slug }) => ({
        id: String(doc.id),
        title: String(doc.title ?? doc.id),
        subtitle: `${t(slug === 'pages' ? 'dashboard.nav.items.pages' : 'dashboard.nav.items.posts')} · ${formatDateID(doc.updatedAt, context.locale, timeZone)}`,
        meta: slug === 'pages' ? 'PG' : 'PS',
        status: String(doc._status ?? slug),
        statusLabel:
          doc._status === 'draft'
            ? messages.common.draft
            : t(slug === 'pages' ? 'dashboard.nav.items.pages' : 'dashboard.nav.items.posts'),
        href: `/dashboard/collections/${slug}/${doc.id}`,
      })),
    })
  }

  const matterDocs = matterResult?.docs ?? []
  const statusCounts = matterDocs.reduce<Record<string, number>>((counts, matter) => {
    const key = String(matter.status ?? 'lainnya')
    counts[key] = (counts[key] ?? 0) + 1
    return counts
  }, {})
  const distribution = [
    { key: 'open', label: t('dashboard.home.distribution.running'), shade: 'bg-zinc-900 dark:bg-zinc-100' },
    { key: 'on_hold', label: t('dashboard.home.distribution.onHold'), shade: 'bg-zinc-400 dark:bg-zinc-600' },
    { key: 'conflict_check', label: t('dashboard.home.distribution.conflictCheck'), shade: 'bg-zinc-200 dark:bg-zinc-700' },
    { key: 'closed_won', label: t('dashboard.home.distribution.completed'), shade: 'bg-zinc-500 dark:bg-zinc-400' },
  ]
  const taskDocs = taskResult?.docs ?? []
  const activityDocs = activityResult?.docs ?? []
  const perLawyer = activityDocs.reduce<Record<string, number>>((accumulator, activity) => {
    const person = activity.user && typeof activity.user === 'object' ? activity.user : null
    const key = String(person?.name ?? person?.email ?? messages.common.unnamed)
    accumulator[key] = (accumulator[key] ?? 0) + number(activity.durationHours)
    return accumulator
  }, {})
  const topLawyers = Object.entries(perLawyer)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  const maxHours = Math.max(1, ...topLawyers.map((entry) => entry[1]))

  const moduleLabel = activeModules
    .map((module) => serviceModuleLabel(module, context.locale))
    .join(' · ')

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">
            {new Intl.DateTimeFormat(intlLocale(context.locale), {
              day: 'numeric',
              month: 'long',
              timeZone,
              year: 'numeric',
              weekday: 'long',
            }).format(now)}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
            {greeting(context.locale, timeZone)}, {user.name?.split(' ')[0] ?? t('dashboard.home.colleague')}
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {roleLabel} ·{' '}
            {moduleLabel
              ? t('dashboard.home.activeModules', { modules: moduleLabel })
              : t('dashboard.home.noActiveModules')}
          </p>
        </div>
        <RangeTabs value={range} />
      </section>

      {kpis.length === 0 ? (
        <section className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <p className="font-medium">{t('dashboard.home.noModules.title')}</p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {t('dashboard.home.noModules.description')}
          </p>
        </section>
      ) : (
        <section aria-label={t('dashboard.home.aria.indicators')} className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {kpis.map((kpi) => {
            const Icon = kpi.icon
            return (
              <Link className="group block" href={kpi.href} key={kpi.label}>
                <div className="h-full rounded-xl border border-zinc-200 bg-white p-4 transition-colors hover:border-zinc-300 hover:bg-zinc-50/60 dark:border-zinc-800 dark:bg-[#111113] dark:hover:border-zinc-700 dark:hover:bg-zinc-900/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">{kpi.label}</span>
                    <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-zinc-500" strokeWidth={1.75} />
                  </div>
                  <p className="mt-3 truncate text-2xl font-semibold tracking-tight tabular-nums">{kpi.value}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] text-zinc-400">{kpi.note}</span>
                    <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {kpi.badge}
                    </span>
                  </div>
                </div>
              </Link>
            )
          })}
        </section>
      )}

      {childOverview.available && (
        <section
          aria-label={t('dashboard.home.aria.childTenants')}
          className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">{t('dashboard.home.child.title')}</h2>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {t('dashboard.home.child.description')}
              </p>
            </div>
            <Link
              className="app-focus-ring rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-900"
              href="/dashboard/collections/tenants"
            >
              {t('dashboard.home.child.manage')}
            </Link>
          </div>

          {childOverview.items.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {t('dashboard.home.child.empty')}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {childOverview.items.map((item) => (
                <Link
                  className="app-focus-ring rounded-lg border border-zinc-200 p-3 transition-colors hover:border-zinc-300 hover:bg-zinc-50/60 dark:border-zinc-800 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/40"
                  href={`/dashboard/collections/tenants/${item.id}`}
                  key={item.id}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      <p className="truncate text-[11px] text-zinc-400">
                        {item.slug || t('dashboard.home.child.noSlug')} ·{' '}
                        {TENANT_CATEGORY_LABELS[item.workspaceCategory]
                          ? t(TENANT_CATEGORY_LABELS[item.workspaceCategory])
                          : item.workspaceCategory || t('dashboard.home.child.general')}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium',
                        item.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
                      )}
                    >
                      {item.status === 'active' ? messages.common.active : messages.common.suspended}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-zinc-100 pt-2 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                    <span>{t('dashboard.home.child.matters', { count: item.activeMatters })}</span>
                    <span>{t('dashboard.home.child.products', { count: item.products })}</span>
                    <span>{t('dashboard.home.child.pages', { count: item.pages })}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <ActivityTabs tabs={tabs} />

        <div className="space-y-4">
          {quickActions.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{t('dashboard.shell.quickActions')}</h3>
                <Plus aria-hidden="true" className="h-4 w-4 text-zinc-400" strokeWidth={1.75} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {quickActions.map((action) => {
                  const Icon = action.icon
                  return (
                    <Link
                      className="app-focus-ring flex items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-2 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
                      href={action.href}
                      key={action.href}
                    >
                      <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-zinc-500" strokeWidth={1.75} />
                      <span className="truncate">{action.label}</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t('dashboard.home.pending.title')}</h3>
              <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950">
                {pendingItems.length}
              </span>
            </div>
            {pendingItems.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-zinc-300 dark:text-zinc-600" strokeWidth={1.75} />
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {t('dashboard.home.pending.allHandled')}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {pendingItems.slice(0, 4).map((item) => (
                  <li className="flex items-center gap-2 py-2.5 first:pt-0 last:pb-0" key={item.id}>
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: 'var(--brand-primary, #18181b)' }}
                    />
                    <div className="min-w-0 flex-1">
                      <Link className="block truncate text-xs font-medium hover:underline" href={item.href}>
                        {item.title}
                      </Link>
                      <p className="truncate text-[10px] text-zinc-400">{item.detail}</p>
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-400">{item.badge}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {canSee('tasks') && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-1 flex items-center justify-between">
                <h3 className="text-sm font-semibold">{t('dashboard.home.tasks.title')}</h3>
                <Link
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-50"
                  href="/dashboard/collections/tasks"
                >
                  {t('dashboard.home.tasks.all')} <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              {taskDocs.length === 0 ? (
                <p className="py-4 text-xs text-zinc-500 dark:text-zinc-400">
                  {t('dashboard.home.tasks.empty')}
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {taskDocs.slice(0, 3).map((task) => (
                    <QuickTaskItem
                      dueDate={formatDateID(task.dueDate, context.locale, timeZone)}
                      id={String(task.id)}
                      key={task.id}
                      matter={relationLabel(task.matter, context.locale)}
                      title={String(task.title ?? t('dashboard.home.tasks.fallback'))}
                      done={false}
                    />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {(canLegal && canSee('matters') && matterDocs.length > 0) ||
      (canLegal && canSee('activities') && topLawyers.length > 0) ? (
        <section className="grid gap-4 lg:grid-cols-2">
          {canLegal && canSee('matters') && matterDocs.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">{t('dashboard.home.composition.title')}</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t('dashboard.home.composition.description')}
                  </p>
                </div>
                <Link
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-50"
                  href="/dashboard/collections/matters"
                >
                  {t('dashboard.home.composition.manage')} <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                {distribution.map((item) => {
                  const count = statusCounts[item.key] ?? 0
                  if (count === 0) return null
                  return (
                    <div
                      className={item.shade}
                      key={item.key}
                      style={{ width: `${(count / Math.max(1, matterDocs.length)) * 100}%` }}
                      title={`${item.label}: ${count}`}
                    />
                  )
                })}
              </div>
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2">
                {distribution.map((item) => (
                  <li className="flex items-center justify-between text-xs" key={item.key}>
                    <span className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                      <span className={cn('h-2 w-2 rounded-full', item.shade)} />
                      {item.label}
                    </span>
                    <span className="font-semibold tabular-nums">{statusCounts[item.key] ?? 0}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {canLegal && canSee('activities') && topLawyers.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">{t('dashboard.home.team.title')}</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t('dashboard.home.team.description')}
                  </p>
                </div>
                <TrendingUp aria-hidden="true" className="h-4 w-4 text-zinc-400" strokeWidth={1.75} />
              </div>
              <ul className="space-y-3">
                {topLawyers.map(([name, hoursValue]) => (
                  <li key={name}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium">{name}</span>
                      <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                        {hours(hoursValue, context.locale)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
                        style={{ width: `${Math.max(4, (hoursValue / maxHours) * 100)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : null}

      {canEcom && (recentProducts?.docs.length ?? 0) > 0 && (
        <section className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold">{t('dashboard.home.productsRecent.title')}</h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {t('dashboard.home.productsRecent.description')}
              </p>
            </div>
            <ShoppingBag aria-hidden="true" className="h-4 w-4 text-zinc-400" strokeWidth={1.75} />
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(recentProducts?.docs ?? []).slice(0, 6).map((product) => (
              <li key={product.id}>
                <Link
                  className="app-focus-ring flex items-center gap-3 rounded-lg border border-zinc-200 px-3 py-2 transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60"
                  href={`/dashboard/collections/products/${product.id}`}
                >
                  <Package aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-zinc-500" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium">{String(product.name ?? product.id)}</span>
                  <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                    {product.price ? formatIDR(product.price, context.locale) : messages.common.empty}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
