import {
  ArrowRight,
  BriefcaseBusiness,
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

import type { DashboardTenantContext } from '@/lib/dashboardCrud'
import { requireInternalUser } from '@/lib/legal/auth'
import { fieldLabel, relationLabel, ROLE_LABELS } from '@/lib/legal/dashboard'
import { formatDateID, formatIDR, statusLabel } from '@/lib/legal/formatters'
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

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 11) return 'Selamat pagi'
  if (hour < 15) return 'Selamat siang'
  if (hour < 18) return 'Selamat sore'
  return 'Selamat malam'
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
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)
  const { range: rangeParam } = await searchParams

  const parsedRange = Number(first(rangeParam))
  const range = [7, 30, 90].includes(parsedRange) ? parsedRange : 30
  const now = new Date()
  const from = new Date(now.getTime() - range * 24 * 60 * 60 * 1000)
  const soon = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
  const env: QueryEnv = { payload, context, enabledModules, user }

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

  if (canWeb) {
    kpiCandidates.push(
      {
        icon: FileText,
        label: 'Halaman website',
        value: String(pageCount?.totalDocs ?? 0),
        note: 'halaman pada workspace aktif',
        badge: 'Web',
        href: '/dashboard/collections/pages',
        priority: 5,
      },
      {
        icon: Globe2,
        label: 'Artikel',
        value: String(postCount?.totalDocs ?? 0),
        note: 'artikel dan berita',
        badge: 'Publikasi',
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
        label: 'Perkara aktif',
        value: String(activeMatters.length),
        note: `dari ${matterDocs.length} perkara terlihat`,
        badge: 'Aktif',
        href: '/dashboard/collections/matters?status=open,on_hold',
        priority: 10,
      },
      {
        icon: CalendarClock,
        label: 'Sidang 14 hari',
        value: String(docketResult?.totalDocs ?? 0),
        note: 'agenda dan tenggat terdekat',
        badge: 'Mendatang',
        href: '/dashboard/collections/dockets',
        priority: 9,
      },
    )

    if (canSee('activities')) {
      kpiCandidates.push({
        icon: Clock3,
        label: 'Jam dapat ditagih',
        value: `${billableHours.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`,
        note: `${range} hari terakhir`,
        badge: `${range} hari`,
        href: '/dashboard/collections/activities',
        priority: 3,
      })
    }

    if (canSee('invoices')) {
      kpiCandidates.push({
        icon: ReceiptText,
        label: 'Piutang jatuh tempo',
        value: formatIDR(agingAmount),
        note: `${agingDocs.length} tagihan perlu ditindaklanjuti`,
        badge: 'Jatuh tempo',
        href: '/dashboard/collections/invoices?status=sent,partially_paid,overdue',
        priority: 7,
      })
    }

    if (canSee('expenses')) {
      kpiCandidates.push({
        icon: FileCheck2,
        label: 'SPJ menunggu',
        value: String(expenseResult?.totalDocs ?? 0),
        note: 'biaya perlu diperiksa',
        badge: 'Pending',
        href: '/dashboard/collections/expenses?approvalStatus=submitted',
        priority: 8,
      })
    }
  }

  if (canEcom) {
    kpiCandidates.push(
      {
        icon: Package,
        label: 'Produk katalog',
        value: String(productCount?.totalDocs ?? 0),
        note: 'produk yang dikelola tenant',
        badge: 'Katalog',
        href: '/dashboard/collections/products',
        priority: 6,
      },
      {
        icon: Inbox,
        label: 'Pertanyaan baru',
        value: String(inquiryCount?.totalDocs ?? 0),
        note: 'lead katalog belum dihubungi',
        badge: 'Baru',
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
      ? { href: '/dashboard/collections/pages/new', icon: FileText, label: 'Halaman baru' }
      : null,
    canCreateVisible('matters')
      ? { href: '/dashboard/collections/matters/new', icon: BriefcaseBusiness, label: 'Perkara baru' }
      : null,
    canCreateVisible('dockets')
      ? { href: '/dashboard/collections/dockets/new', icon: CalendarDays, label: 'Tambah jadwal' }
      : null,
    canCreateVisible('products')
      ? { href: '/dashboard/collections/products/new', icon: Package, label: 'Produk baru' }
      : null,
    canSee('tenants') && canEdit('tenants', user, context.tenantID, context.branchID)
      ? { href: '/dashboard/site-settings', icon: Settings, label: 'Pengaturan situs' }
      : null,
    canSee('matters')
      ? { href: '/dashboard/conflict-check', icon: ShieldCheck, label: 'Cek benturan' }
      : null,
  ].filter((action): action is { href: string; icon: LucideIcon; label: string } => Boolean(action)).slice(0, 6)

  const pendingItems: Array<{ id: string; title: string; detail: string; href: string; badge: string }> = []

  if (canSee('expenses')) {
    for (const expense of (expenseResult?.docs ?? []).slice(0, 3)) {
      pendingItems.push({
        id: `expense-${expense.id}`,
        title: String(expense.title ?? expense.description ?? 'Biaya'),
        detail: `${fieldLabel(String(expense.category ?? ''))} · ${formatIDR(expense.amount)}`,
        href: `/dashboard/collections/expenses/${expense.id}`,
        badge: 'SPJ',
      })
    }
  }

  if (canSee('pages')) {
    for (const page of (draftPages?.docs ?? []).slice(0, 2)) {
      pendingItems.push({
        id: `page-${page.id}`,
        title: String(page.title ?? 'Halaman'),
        detail: 'Draf menunggu publikasi',
        href: `/dashboard/collections/pages/${page.id}`,
        badge: 'Draf',
      })
    }
  }

  if (canSee('catalog-inquiries')) {
    for (const inquiry of (recentInquiries?.docs ?? []).filter((doc) => doc.status === 'new').slice(0, 2)) {
      pendingItems.push({
        id: `inquiry-${inquiry.id}`,
        title: String(inquiry.customerName ?? inquiry.id),
        detail: String(inquiry.customerPhone ?? 'Pertanyaan katalog baru'),
        href: `/dashboard/collections/catalog-inquiries/${inquiry.id}`,
        badge: 'Lead',
      })
    }
  }

  const tabs: ActivityTab[] = []

  if (canSee('dockets')) {
    tabs.push({
      id: 'dockets',
      label: 'Jadwal Sidang',
      icon: 'calendar',
      items: (docketResult?.docs ?? []).map((docket) => {
        const date = new Date(docket.startDateTime)
        return {
          id: String(docket.id),
          title: String(docket.title ?? 'Agenda'),
          subtitle: `${relationLabel(docket.matter)} · ${date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
          meta: Number.isNaN(date.getTime())
            ? '—'
            : date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }),
          status: String(docket.eventType ?? ''),
          statusLabel: statusLabel(String(docket.eventType ?? '')),
          href: `/dashboard/collections/dockets/${docket.id}`,
        }
      }),
    })
  }

  if (canSee('matters')) {
    tabs.push({
      id: 'matters',
      label: 'Perkara Terbaru',
      icon: 'briefcase',
      items: (matterResult?.docs ?? []).slice(0, 8).map((matter) => ({
        id: String(matter.id),
        title: String(matter.title ?? matter.matterNumber ?? 'Perkara'),
        subtitle: `${relationLabel(matter.client)} · ${formatDateID(matter.updatedAt)}`,
        meta: String(matter.matterNumber ?? '').slice(0, 4) || 'PM',
        status: String(matter.status ?? ''),
        statusLabel: statusLabel(String(matter.status ?? '')),
        href: `/dashboard/collections/matters/${matter.id}`,
      })),
    })
  }

  if (canSee('catalog-inquiries')) {
    tabs.push({
      id: 'inquiries',
      label: 'Inquiry Katalog',
      icon: 'inbox',
      items: (recentInquiries?.docs ?? []).map((inquiry) => ({
        id: String(inquiry.id),
        title: String(inquiry.customerName ?? inquiry.id),
        subtitle: `${String(inquiry.customerPhone ?? '')} · ${formatDateID(inquiry.createdAt)}`,
        meta: 'IN',
        status: String(inquiry.status ?? ''),
        statusLabel: statusLabel(String(inquiry.status ?? '')),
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
      label: 'Konten Web',
      icon: 'globe',
      items: webRecent.map(({ doc, slug }) => ({
        id: String(doc.id),
        title: String(doc.title ?? doc.id),
        subtitle: `${slug === 'pages' ? 'Halaman' : 'Artikel'} · ${formatDateID(doc.updatedAt)}`,
        meta: slug === 'pages' ? 'PG' : 'PS',
        status: String(doc._status ?? slug),
        statusLabel: doc._status === 'draft' ? 'Draf' : slug === 'pages' ? 'Halaman' : 'Artikel',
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
    { key: 'open', label: 'Berjalan', shade: 'bg-zinc-900 dark:bg-zinc-100' },
    { key: 'on_hold', label: 'Ditunda', shade: 'bg-zinc-400 dark:bg-zinc-600' },
    { key: 'conflict_check', label: 'Cek konflik', shade: 'bg-zinc-200 dark:bg-zinc-700' },
    { key: 'closed_won', label: 'Selesai', shade: 'bg-zinc-500 dark:bg-zinc-400' },
  ]
  const taskDocs = taskResult?.docs ?? []
  const activityDocs = activityResult?.docs ?? []
  const perLawyer = activityDocs.reduce<Record<string, number>>((accumulator, activity) => {
    const person = activity.user && typeof activity.user === 'object' ? activity.user : null
    const key = String(person?.name ?? person?.email ?? 'Tanpa nama')
    accumulator[key] = (accumulator[key] ?? 0) + number(activity.durationHours)
    return accumulator
  }, {})
  const topLawyers = Object.entries(perLawyer)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
  const maxHours = Math.max(1, ...topLawyers.map((entry) => entry[1]))

  const moduleLabel = activeModules
    .map((module) =>
      module === 'web-builder'
        ? 'Web Builder'
        : module === 'legal-cases'
          ? 'Legal Management'
          : 'E-Commerce Katalog',
    )
    .join(' · ')

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">
            {new Intl.DateTimeFormat('id-ID', {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              weekday: 'long',
            }).format(now)}
          </p>
          <h2 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl">
            {greeting()}, {user.name?.split(' ')[0] ?? 'rekan'}
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {ROLE_LABELS[user.role ?? ''] ?? 'Staf'} ·{' '}
            {moduleLabel ? `Modul aktif: ${moduleLabel}` : 'Belum ada modul aktif pada workspace ini.'}
          </p>
        </div>
        <RangeTabs value={range} />
      </section>

      {kpis.length === 0 ? (
        <section className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-[#111113]">
          <p className="font-medium">Belum ada modul yang dapat ditampilkan</p>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Aktifkan Web Builder, Legal Cases, atau E-Commerce Catalog pada tenant ini, lalu muat ulang halaman.
          </p>
        </section>
      ) : (
        <section aria-label="Indikator utama" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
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

      <section className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <ActivityTabs tabs={tabs} />

        <div className="space-y-4">
          {quickActions.length > 0 && (
            <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-[#111113]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Aksi cepat</h3>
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
              <h3 className="text-sm font-semibold">Menunggu tindakan</h3>
              <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-950">
                {pendingItems.length}
              </span>
            </div>
            {pendingItems.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-zinc-300 dark:text-zinc-600" strokeWidth={1.75} />
                <p className="text-xs text-zinc-500 dark:text-zinc-400">Semua sudah tertangani.</p>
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
                <h3 className="text-sm font-semibold">Tugas saya</h3>
                <Link
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-50"
                  href="/dashboard/collections/tasks"
                >
                  Semua <ArrowRight aria-hidden="true" className="h-3 w-3" />
                </Link>
              </div>
              {taskDocs.length === 0 ? (
                <p className="py-4 text-xs text-zinc-500 dark:text-zinc-400">Tidak ada tugas terbuka.</p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                  {taskDocs.slice(0, 3).map((task) => (
                    <QuickTaskItem
                      dueDate={formatDateID(task.dueDate)}
                      id={String(task.id)}
                      key={task.id}
                      matter={relationLabel(task.matter)}
                      title={String(task.title ?? 'Tugas')}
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
                  <h3 className="text-sm font-semibold">Komposisi perkara</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Status perkara yang terlihat oleh Anda.</p>
                </div>
                <Link
                  className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-50"
                  href="/dashboard/collections/matters"
                >
                  Kelola <ArrowRight aria-hidden="true" className="h-3 w-3" />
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
                  <h3 className="text-sm font-semibold">Utilitas tim</h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Jam dapat ditagih dalam rentang ini.</p>
                </div>
                <TrendingUp aria-hidden="true" className="h-4 w-4 text-zinc-400" strokeWidth={1.75} />
              </div>
              <ul className="space-y-3">
                {topLawyers.map(([name, hours]) => (
                  <li key={name}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-medium">{name}</span>
                      <span className="tabular-nums text-zinc-500 dark:text-zinc-400">
                        {hours.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-zinc-900 dark:bg-zinc-100"
                        style={{ width: `${Math.max(4, (hours / maxHours) * 100)}%` }}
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
              <h3 className="text-sm font-semibold">Produk terbaru</h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Katalog yang baru diperbarui tenant ini.</p>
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
                    {product.price ? formatIDR(product.price) : '—'}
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
