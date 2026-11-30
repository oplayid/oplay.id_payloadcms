'use client'

import {
  BriefcaseBusiness,
  CalendarClock,
  CalendarDays,
  ChevronDown,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe2,
  Image as ImageIcon,
  Inbox,
  Landmark,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  LogOut,
  Menu,
  Package,
  Palette,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Tag,
  UserRound,
  UserCog,
  Users,
  Wallet,
  GitBranch,
  CornerUpRight,
  X,
  type LucideIcon,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'

import { logoutAction } from '@/app/(auth)/login/actions'
import TenantLogo from '@/components/ui/TenantLogo'
import TenantSwitcher from '@/components/ui/TenantSwitcher'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import type { TenantBranding } from '@/lib/webbuilder/tenantBranding'
import type { BranchOption } from '@/lib/branchSwitcher'
import type { TenantSwitcherOption } from '@/lib/tenantSwitcher'
import { translate } from '@/i18n/messages'
import { useAppLocale } from '@/i18n/useAppLocale'
import {
  initials,
  getVisibleNavGroups,
  isNavActive,
  pageTitleFromPath,
} from '@/lib/legal/dashboard'
import { IMPERSONATION_SCOPES_KEY } from '@/lib/platform/impersonationTokens'
import { cn } from '@/lib/legal/utils'

import { BranchSwitcher } from './branch-switcher'
import { CommandPalette, type CommandItem } from './command-palette'
import { DashboardLocaleSwitcher } from './locale-switcher'
import { ToastProvider } from './toast'

const ICONS: Record<string, LucideIcon> = {
  'layout-dashboard': LayoutDashboard,
  'calendar-days': CalendarDays,
  'calendar-clock': CalendarClock,
  'shield-check': ShieldCheck,
  briefcase: BriefcaseBusiness,
  users: Users,
  clock: Clock3,
  'folder-open': FolderOpen,
  'list-checks': ListChecks,
  receipt: ReceiptText,
  wallet: Wallet,
  landmark: Landmark,
  'user-cog': UserCog,
  globe: Globe2,
  'file-text': FileText,
  palette: Palette,
  settings: Settings,
  package: Package,
  tags: Tag,
  inbox: Inbox,
  image: ImageIcon,
  'git-branch': GitBranch,
  'corner-up-right': CornerUpRight,
  'user-round': UserRound,
  'layout-template': LayoutTemplate,
}

const SIDEBAR_STORAGE_KEY = 'oplay-sidebar'

const noopSubscribe = () => () => {}

function readStoredCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'collapsed'
  } catch {
    return false
  }
}

function readShortcutLabel(): string {
  return /mac|iphone|ipad/i.test(navigator.platform || '') ? '⌘K' : 'Ctrl K'
}

export type ShellUser = {
  email?: string
  id: string | number
  name?: string
  /** Identitas platform; role layanan ada di row `tenants[]`. */
  role?: string
  tenants?: unknown
  /** Field lama untuk akun belum termigrasi. */
  legalServiceRole?: string
  /** Scope sesi impersonasi aktif; null/undefined = akses normal. */
  impersonationScopes?: string[]
}

export function DashboardShell({
  children,
  roleLabel,
  user,
  branding,
  tenantOptions,
  enabledModules = [],
  quickActions = [],
  branchOptions = [],
  tenantID,
  branchID,
}: {
  children: ReactNode
  roleLabel: string
  user: ShellUser
  branding: TenantBranding
  tenantOptions: TenantSwitcherOption[]
  enabledModules?: readonly string[]
  quickActions?: Array<{ href: string; label: string; icon: string }>
  branchOptions?: BranchOption[]
  tenantID?: string | null
  branchID?: string | null
}) {
  const pathname = usePathname()
  const router = useRouter()
  const locale = useAppLocale()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userOpen, setUserOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [collapsedOverride, setCollapsedOverride] = useState<boolean | null>(null)
  const storedCollapsed = useSyncExternalStore(noopSubscribe, readStoredCollapsed, () => false)
  const collapsed = collapsedOverride ?? storedCollapsed
  const shortcutLabel = useSyncExternalStore(noopSubscribe, readShortcutLabel, () => '⌘K')
  const [lastPath, setLastPath] = useState(pathname)

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsedOverride(next)
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? 'collapsed' : 'expanded')
    } catch {
      // abaikan bila storage tidak tersedia
    }
  }

  // Close transient UI when navigation happens (derived state, no effect).
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setMobileOpen(false)
    setUserOpen(false)
    setPaletteOpen(false)
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
      if (event.key === 'Escape') {
        setPaletteOpen(false)
        setUserOpen(false)
        setMobileOpen(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const displayName = user.name || user.email || translate(locale, 'dashboard.shell.userFallback')
  const canAccessAdmin = user.role === 'superadmin'
  // Helper RBAC membaca scope impersonasi dari field sementara pada user.
  // Field itu tidak ikut terserialisasi dari Server Component, jadi pasang
  // kembali versi ringkasnya sebelum menghitung menu.
  const navUser = useMemo(
    () =>
      user.impersonationScopes
        ? { ...user, [IMPERSONATION_SCOPES_KEY]: user.impersonationScopes }
        : user,
    [user],
  )
  const visibleGroups = getVisibleNavGroups(enabledModules, navUser, tenantID, branchID, locale)

  const commandItems = useMemo<CommandItem[]>(
    () => [
      ...quickActions.map((action) => ({
        id: `create-${action.href}`,
        group: translate(locale, 'dashboard.shell.quickActions'),
        label: action.label,
        detail: translate(locale, 'dashboard.shell.createDocument'),
        href: action.href,
        icon: ICONS[action.icon] ?? Plus,
      })),
      ...visibleGroups.flatMap((group) =>
        group.items.map((item) => ({
          id: `nav-${item.href}`,
          group: translate(locale, 'dashboard.shell.navigation'),
          label: item.label,
          detail: group.label,
          href: item.href,
          icon: ICONS[item.icon] ?? LayoutDashboard,
        })),
      ),
    ],
    [locale, quickActions, visibleGroups],
  )

  const activeGroup = visibleGroups.find((group) =>
    group.items.some((item) => isNavActive(pathname, item.href)),
  )?.label

  const sidebar = (
    <div className="flex h-full flex-col bg-[#F4F4F5] text-zinc-700 dark:bg-[#0C0C0E] dark:text-zinc-300">
      <div className="flex h-14 items-center gap-2.5 border-b border-zinc-200 px-3 dark:border-zinc-800">
        <TenantLogo branding={branding} className="h-8 w-8 shrink-0 rounded-lg" />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">{branding.brandName}</p>
            <p className="truncate text-[10px] uppercase tracking-widest text-zinc-500">
              {translate(locale, 'dashboard.shell.workspace')}
            </p>
          </div>
        )}
        <button
          aria-expanded={!collapsed}
          aria-label={
            collapsed
              ? translate(locale, 'dashboard.shell.expandSidebar')
              : translate(locale, 'dashboard.shell.collapseSidebar')
          }
          className="app-focus-ring hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-950 lg:flex dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
          onClick={toggleCollapsed}
          type="button"
        >
          {collapsed ? (
            <ChevronsRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <ChevronsLeft aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
        <button
          aria-label={translate(locale, 'dashboard.shell.closeMenu')}
          className="app-focus-ring ml-auto rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200 lg:hidden dark:hover:bg-zinc-800"
          onClick={() => setMobileOpen(false)}
          type="button"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      {!collapsed && tenantOptions.length > 0 && (
        <div className="px-3 pt-3">
          <TenantSwitcher options={tenantOptions} className="block" compact />
        </div>
      )}
      {!collapsed && branchOptions.length > 0 && (
        <div className="px-3 pt-2">
          <BranchSwitcher options={branchOptions} />
        </div>
      )}
      {collapsed && branchOptions.length > 0 && (
        <div className="pt-3">
          <BranchSwitcher options={branchOptions} collapsed />
        </div>
      )}

      <button
        aria-label={translate(locale, 'dashboard.shell.openQuickSearch')}
        className={cn(
          'app-focus-ring mx-3 mt-3 flex items-center gap-2 rounded-lg border border-zinc-200 bg-white/70 text-zinc-500 transition-colors hover:bg-white hover:text-zinc-950 dark:border-zinc-800 dark:bg-white/[0.03] dark:hover:bg-white/[0.08] dark:hover:text-zinc-50',
          collapsed ? 'h-9 justify-center px-0' : 'px-3 py-2 text-left text-xs',
        )}
        onClick={() => setPaletteOpen(true)}
        type="button"
      >
        <Search aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
        {!collapsed && (
          <>
            <span className="flex-1">{translate(locale, 'dashboard.shell.quickSearch')}</span>
            <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[10px] dark:border-zinc-700 dark:bg-zinc-800">
              {shortcutLabel}
            </kbd>
          </>
        )}
      </button>

      <nav aria-label={translate(locale, 'dashboard.shell.navAria')} className="mt-4 flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {visibleGroups.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                {group.label}
              </p>
            )}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICONS[item.icon] ?? LayoutDashboard
                const active = isNavActive(pathname, item.href)
                return (
                  <li key={item.href}>
                    <Link
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'app-focus-ring group relative flex items-center gap-2.5 rounded-lg text-[13px] transition-colors',
                        collapsed ? 'h-9 justify-center px-0' : 'py-2 pr-2',
                        item.indent && !collapsed ? 'pl-6' : !collapsed ? 'pl-2.5' : '',
                        active
                          ? 'bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-950'
                          : 'text-zinc-600 hover:bg-zinc-200/70 hover:text-zinc-950 dark:text-zinc-400 dark:hover:bg-zinc-800/70 dark:hover:text-zinc-50',
                      )}
                      href={item.href}
                      title={collapsed ? item.label : undefined}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-r"
                          style={{ background: 'var(--brand-primary, #18181b)' }}
                        />
                      )}
                      <Icon aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                      {active && !collapsed && (
                        <span
                          aria-hidden="true"
                          className="ml-auto h-1.5 w-1.5 rounded-full"
                          style={{ background: 'var(--brand-primary, currentColor)' }}
                        />
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-zinc-200 p-3 dark:border-zinc-800">
        {canAccessAdmin && (
          <Link
            className={cn(
              'app-focus-ring flex items-center gap-2 rounded-lg py-2 text-[13px] text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-950 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
              collapsed ? 'justify-center px-0' : 'px-2',
            )}
            href="/admin"
            title={collapsed ? translate(locale, 'dashboard.shell.adminPanel') : undefined}
          >
            <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {!collapsed && (
              <>
                <span className="flex-1">{translate(locale, 'dashboard.shell.adminPanel')}</span>
                <ExternalLink aria-hidden="true" className="h-3 w-3" />
              </>
            )}
          </Link>
        )}
        {user.role === 'client' && (
          <Link
            className={cn(
              'app-focus-ring flex items-center gap-2 rounded-lg py-2 text-[13px] text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-950 dark:hover:bg-zinc-800 dark:hover:text-zinc-50',
              collapsed ? 'justify-center px-0' : 'px-2',
            )}
            href="/portal"
            title={collapsed ? translate(locale, 'dashboard.shell.clientPortal') : undefined}
          >
            <Users aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {!collapsed && <span>{translate(locale, 'dashboard.shell.clientPortal')}</span>}
          </Link>
        )}
        {!branding.hidePlatformCredit && !collapsed && (
          <p className="px-2 pt-2 text-[10px] text-zinc-400">
            {translate(locale, 'dashboard.shell.poweredBy', { platformName: branding.platformName })}
          </p>
        )}
      </div>
    </div>
  )

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#FAFAFA] text-zinc-950 dark:bg-[#09090B] dark:text-zinc-50">
        {mobileOpen && (
          <button
            aria-label={translate(locale, 'dashboard.shell.closeMenu')}
            className="fixed inset-0 z-40 bg-zinc-950/40 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileOpen(false)}
            type="button"
          />
        )}

        <aside
          className={cn(
            'fixed inset-y-0 left-0 z-50 flex flex-col border-r border-zinc-200 transition-[width,transform] duration-300 ease-out dark:border-zinc-800',
            collapsed ? 'w-60 lg:w-16' : 'w-60',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
            'lg:translate-x-0',
          )}
        >
          {sidebar}
        </aside>

        <div
          className={cn(
            'transition-[padding] duration-300 ease-out',
            collapsed ? 'lg:pl-16' : 'lg:pl-60',
          )}
        >
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-zinc-200 bg-white/85 px-4 backdrop-blur-xl dark:border-zinc-800 dark:bg-[#09090B]/85 sm:px-6">
            <button
              aria-label={translate(locale, 'dashboard.shell.openMenu')}
              className="app-focus-ring rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 lg:hidden dark:hover:bg-zinc-800"
              onClick={() => setMobileOpen(true)}
              type="button"
            >
              <Menu aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
            </button>

            <div className="min-w-0 flex-1">
              <p className="truncate text-[10px] font-medium uppercase tracking-widest text-zinc-400">
                {translate(locale, 'dashboard.shell.workspace')}
                {activeGroup ? ` / ${activeGroup}` : ''}
              </p>
              <h1 className="truncate text-sm font-semibold text-zinc-950 dark:text-zinc-50">
                {pageTitleFromPath(pathname, visibleGroups, locale)}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              {collapsed && tenantOptions.length > 0 && (
                <TenantSwitcher options={tenantOptions} className="hidden lg:block" compact />
              )}
              <button
                className="app-focus-ring hidden h-9 items-center gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-100 md:flex dark:border-zinc-800 dark:bg-[#111113] dark:text-zinc-400 dark:hover:bg-zinc-800"
                onClick={() => setPaletteOpen(true)}
                type="button"
              >
                <Search aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden xl:inline">{translate(locale, 'dashboard.shell.search')}</span>
                <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1 py-0.5 text-[10px] dark:border-zinc-700 dark:bg-zinc-800">
                  {shortcutLabel}
                </kbd>
              </button>

              {quickActions[0] && (
                <Link
                  className="app-focus-ring hidden h-9 items-center gap-1.5 rounded-lg bg-zinc-900 px-3 text-xs font-medium text-white transition-colors hover:bg-zinc-800 sm:inline-flex dark:bg-zinc-50 dark:text-zinc-950 dark:hover:bg-zinc-200"
                  href={quickActions[0].href}
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span className="hidden lg:inline">{quickActions[0].label}</span>
                </Link>
              )}

              <DashboardLocaleSwitcher />
              <ThemeToggle />

              <div className="relative">
                <button
                  aria-expanded={userOpen}
                  aria-haspopup="menu"
                  className="app-focus-ring flex items-center gap-1.5 rounded-lg p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  onClick={() => setUserOpen((open) => !open)}
                  type="button"
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-semibold"
                    style={{
                      background: 'color-mix(in srgb, var(--brand-primary, #18181b) 12%, white)',
                      color: 'var(--brand-primary, #18181b)',
                    }}
                  >
                    {initials(displayName, locale)}
                  </span>
                  <span className="hidden text-left sm:block">
                    <span className="block max-w-32 truncate text-xs font-medium text-zinc-950 dark:text-zinc-50">
                      {displayName}
                    </span>
                    <span className="block text-[10px] text-zinc-500">{roleLabel}</span>
                  </span>
                  <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 text-zinc-400" />
                </button>

                {userOpen && (
                  <div
                    className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-zinc-800 dark:bg-[#111113]"
                    role="menu"
                  >
                    <div className="border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
                      <p className="truncate text-sm font-medium">{displayName}</p>
                      <p className="truncate text-xs text-zinc-500">{user.email}</p>
                    </div>
                    {canAccessAdmin && (
                      <>
                        <Link
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          href="/admin"
                          role="menuitem"
                        >
                          <ExternalLink aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                          {translate(locale, 'dashboard.shell.adminPanel')}
                        </Link>
                        <Link
                          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                          href="/dashboard/platform/impersonation"
                          role="menuitem"
                        >
                          <UserCog aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                          {translate(locale, 'dashboard.nav.items.impersonation')}
                        </Link>
                      </>
                    )}
                    <form action={logoutAction}>
                      <button
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        role="menuitem"
                        type="submit"
                      >
                        <LogOut aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
                        {translate(locale, 'portal.layout.logout')}
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">{children}</main>
        </div>

        {paletteOpen && (
          <CommandPalette
            brandName={branding.brandName}
            commands={commandItems}
            onClose={() => setPaletteOpen(false)}
            onNavigate={(href) => {
              setPaletteOpen(false)
              router.push(href)
            }}
          />
        )}
      </div>
    </ToastProvider>
  )
}
