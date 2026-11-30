/**
 * Label dan peta navigasi yang aman untuk klien pada ruang kerja internal.
 *
 * Seluruh teks berasal dari `src/i18n/catalog.ts`. Berkas ini sengaja tidak
 * mengimpor modus khusus peladen agar halaman peladen dan komponen klien
 * memakai kata-kata yang sama untuk locale yang sama.
 */

import { normalizeAppLocale } from '@/i18n/locales'
import { getMessages, translate, type MessageKey, type Messages } from '@/i18n/messages'

import {
  getUserServiceRole,
  hasManagerServiceRoleForTenant,
  hasServiceRoleForTenant,
  isSuperAdmin,
  isTenantManager,
  MANAGED_SERVICE_MODULES,
  type ServiceModule,
} from '@/access/legal/roles'

type LocaleLike = string | null | undefined

const MODULE_LABEL_KEYS: Record<ServiceModule, MessageKey> = {
  'web-builder': 'admin.services.webBuilder',
  'legal-cases': 'admin.services.legal',
  'ecommerce-catalog': 'admin.services.ecommerce',
}

const ROLE_VALUE_KEYS: Record<string, keyof Messages['roles']> = {
  platform_owner: 'platformOwner',
  superadmin: 'superadmin',
  member: 'member',
  managing_partner: 'managingPartner',
  senior_associate: 'seniorAssociate',
  associate: 'associate',
  paralegal: 'paralegal',
  finance: 'finance',
  direktur: 'direktur',
  pengacara_publik: 'pengacaraPublik',
  bendahara: 'bendahara',
  administrasi: 'administrasi',
  internship: 'internship',
  lawfirm: 'lawfirm',
  'legal-aid': 'legalAid',
  client: 'client',
  owner: 'owner',
  branch_manager: 'branchManager',
  staff: 'staff',
  manager: 'manager',
  viewer: 'viewer',
  none: 'none',
}

const ORGANIZATION_KEYS: Record<string, keyof Messages['legal']['organizationType']> = {
  lawfirm: 'lawfirm',
  'legal-aid': 'legalAid',
}

function camelize(value: string): string {
  return value
    .replace(/[_-]+([a-z0-9])/gi, (_match, character: string) => character.toUpperCase())
    .replace(/^[A-Z]/, (character) => character.toLowerCase())
}

function hasOwn(source: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(source, key)
}

/** Kompatibilitas konsumen lama; nilainya tetap berasal dari katalog. */
export const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(ROLE_VALUE_KEYS).map(([value, key]) => [
    value,
    translate('id', `roles.${key}` as MessageKey),
  ]),
)

export function roleLabel(value?: string | null, locale?: LocaleLike): string {
  if (!value) return getMessages(normalizeAppLocale(locale)).common.empty
  const key = ROLE_VALUE_KEYS[String(value)]
  if (!key) return fieldLabel(value, locale)
  return translate(locale, `roles.${key}` as MessageKey)
}

export function serviceModuleLabel(value?: string | null, locale?: LocaleLike): string {
  if (!value) return getMessages(normalizeAppLocale(locale)).common.empty
  const key = MODULE_LABEL_KEYS[value as ServiceModule]
  if (!key) return fieldLabel(value, locale)
  return translate(locale, key)
}

export function organizationTypeLabel(value?: string | null, locale?: LocaleLike): string {
  if (!value) return getMessages(normalizeAppLocale(locale)).common.empty
  const key = ORGANIZATION_KEYS[String(value)]
  if (!key) return fieldLabel(value, locale)
  return translate(locale, `legal.organizationType.${key}` as MessageKey)
}

function fieldMessageKey(value: string): MessageKey | null {
  const messages = getMessages('id')
  const camel = camelize(value)

  if (ROLE_VALUE_KEYS[value]) return `roles.${ROLE_VALUE_KEYS[value]}` as MessageKey
  if (MODULE_LABEL_KEYS[value as ServiceModule]) return MODULE_LABEL_KEYS[value as ServiceModule]
  if (hasOwn(messages.legal.status, value)) return `legal.status.${value}` as MessageKey
  if (hasOwn(messages.legal.matterType, value)) return `legal.matterType.${value}` as MessageKey
  if (hasOwn(messages.legal.practiceArea, value)) return `legal.practiceArea.${value}` as MessageKey
  if (hasOwn(messages.legal.options.values, camel)) {
    return `legal.options.values.${camel}` as MessageKey
  }
  if (hasOwn(messages.legal.fields, value)) return `legal.fields.${value}` as MessageKey
  if (hasOwn(messages.ecommerce.dashboard.fields, value)) {
    return `ecommerce.dashboard.fields.${value}` as MessageKey
  }
  if (hasOwn(messages.ecommerce.dashboard.options.inquiryStatus, value)) {
    return `ecommerce.dashboard.options.inquiryStatus.${value}` as MessageKey
  }
  if (hasOwn(messages.ecommerce.dashboard.options.stockStatus, camel)) {
    return `ecommerce.dashboard.options.stockStatus.${camel}` as MessageKey
  }

  return null
}

/** Label field/kolom/opsi dari katalog, dengan fallback humanis. */
export function fieldLabel(value?: string | null, locale?: LocaleLike): string {
  if (!value) return getMessages(normalizeAppLocale(locale)).common.empty
  const key = String(value)
  const messageKey = fieldMessageKey(key)
  if (messageKey) return translate(locale, messageKey)

  return key
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/gu, (character) => character.toUpperCase())
}

/** Label Payload `{ id, en }` untuk sebuah nilai field/opsi. */
export function localizedFieldLabel(value: string): Record<string, string> {
  return {
    id: fieldLabel(value, 'id'),
    en: fieldLabel(value, 'en'),
  }
}

/** Label sederhana untuk relasi Payload (ID atau dokumen yang sudah diisi). */
export function relationLabel(value: unknown, locale?: LocaleLike): string {
  const empty = getMessages(normalizeAppLocale(locale)).common.empty
  if (value === null || value === undefined) return empty
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (typeof value === 'object') {
    const doc = value as Record<string, unknown>
    for (const key of ['title', 'fullName', 'name', 'description', 'invoiceNumber', 'filename', 'documentNumber']) {
      if (typeof doc[key] === 'string' && doc[key]) return doc[key] as string
    }
    if (doc.id !== undefined) return String(doc.id)
  }
  return empty
}

export function initials(name?: string | null, locale?: LocaleLike): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return getMessages(normalizeAppLocale(locale)).common.initialFallback
  return `${parts[0][0] ?? ''}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase()
}

/** Kelas warna semantik untuk lencana status. */
export function badgeTone(value?: string | null): string {
  const key = String(value ?? '').toLowerCase()
  if (['approved', 'paid', 'done', 'open', 'closed_won', 'sent'].includes(key)) {
    return 'bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-zinc-100'
  }
  if (['rejected', 'overdue', 'void', 'closed_lost', 'urgent'].includes(key)) {
    return 'border border-zinc-400 bg-transparent text-zinc-900 ring-0 dark:border-zinc-600 dark:text-zinc-100'
  }
  if (['submitted', 'invoiced', 'partially_paid', 'in_progress', 'review', 'on_hold'].includes(key)) {
    return 'bg-zinc-200 text-zinc-800 ring-zinc-300 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700'
  }
  if (['draft', 'todo', 'conflict_check', 'unbilled', 'archived'].includes(key)) {
    return 'bg-zinc-100 text-zinc-500 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:ring-zinc-800'
  }
  return 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700'
}

export type TenantModule = 'web-builder' | 'legal-cases' | 'ecommerce-catalog'

export type NavItem = {
  href: string
  label: string
  labelKey: MessageKey
  icon: string
  badge?: string
  module?: TenantModule
  roles?: string[]
  hiddenRoles?: string[]
  superadminOnly?: boolean
  tenantManagerOnly?: boolean
  indent?: boolean
}

export type NavGroup = {
  label: string
  labelKey: MessageKey
  items: NavItem[]
  module?: TenantModule
  roles?: string[]
  hiddenRoles?: string[]
  superadminOnly?: boolean
  tenantManagerOnly?: boolean
}

/**
 * Web Builder dan E-Commerce tidak punya peran staf: menu keduanya hanya untuk
 * `owner`/`branch_manager` yang wewenangnya diturunkan dari keanggotaan. Legal
 * tetap memakai banyak peran grant.
 */
const LEGAL_MENU_ROLES = [
  'managing_partner',
  'direktur',
  'senior_associate',
  'associate',
  'pengacara_publik',
  'paralegal',
  'finance',
  'bendahara',
  'viewer',
  'administrasi',
]
const LEGAL_CALENDAR_ROLES = [...LEGAL_MENU_ROLES, 'internship']
const LEGAL_ADMIN_HIDDEN_ROLES = ['administrasi', 'internship']
const FINANCE_HIDDEN_ROLES = ['associate', 'paralegal', 'administrasi', 'internship']

function navItem(
  href: string,
  icon: string,
  labelKey: MessageKey,
  options: Partial<Omit<NavItem, 'href' | 'icon' | 'labelKey'>> = {},
): NavItem {
  return { href, icon, labelKey, label: translate('id', labelKey), ...options }
}

function navGroup(
  labelKey: MessageKey,
  options: Omit<NavGroup, 'label' | 'labelKey'>,
): NavGroup {
  return { labelKey, label: translate('id', labelKey), ...options }
}

export const NAV_GROUPS: NavGroup[] = [
  navGroup('dashboard.nav.groups.summary', {
    items: [
      navItem('/dashboard', 'layout-dashboard', 'dashboard.nav.items.overview'),
      navItem('/dashboard/calendar', 'calendar-days', 'dashboard.nav.items.calendar', {
        module: 'legal-cases',
        roles: LEGAL_CALENDAR_ROLES,
      }),
      navItem('/dashboard/conflict-check', 'shield-check', 'dashboard.nav.items.conflictCheck', {
        module: 'legal-cases',
        roles: LEGAL_MENU_ROLES,
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      }),
    ],
  }),
  navGroup('dashboard.nav.groups.webBuilder', {
    module: 'web-builder',
    items: [
      navItem('/dashboard/collections/pages', 'globe', 'dashboard.nav.items.pages'),
      navItem('/dashboard/collections/posts', 'file-text', 'dashboard.nav.items.posts'),
      navItem('/dashboard/collections/events', 'calendar-days', 'dashboard.nav.items.events'),
      navItem('/dashboard/collections/members', 'users', 'dashboard.nav.items.members'),
      navItem('/dashboard/collections/branches', 'git-branch', 'dashboard.nav.items.branches'),
      navItem('/dashboard/collections/media', 'image', 'dashboard.nav.items.media'),
      navItem('/dashboard/collections/redirects', 'corner-up-right', 'dashboard.nav.items.redirects'),
      navItem('/dashboard/collections/guests', 'user-round', 'dashboard.nav.items.guests'),
    ],
  }),
  navGroup('dashboard.nav.groups.legal', {
    module: 'legal-cases',
    roles: LEGAL_MENU_ROLES,
    items: [
      navItem('/dashboard/collections/matters', 'briefcase', 'dashboard.nav.items.matters'),
      navItem('/dashboard/collections/contacts', 'users', 'dashboard.nav.items.contacts'),
      navItem('/dashboard/collections/dockets', 'calendar-clock', 'dashboard.nav.items.dockets'),
      navItem('/dashboard/collections/legal-documents', 'folder-open', 'dashboard.nav.items.documents', {
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      }),
      navItem('/dashboard/collections/tasks', 'list-checks', 'dashboard.nav.items.tasks', {
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      }),
      navItem('/dashboard/collections/activities', 'clock', 'dashboard.nav.items.activities', {
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      }),
      navItem('/dashboard/collections/invoices', 'receipt', 'dashboard.nav.items.invoices', {
        hiddenRoles: FINANCE_HIDDEN_ROLES,
        indent: true,
      }),
      navItem('/dashboard/collections/expenses', 'wallet', 'dashboard.nav.items.expenses', {
        hiddenRoles: FINANCE_HIDDEN_ROLES,
        indent: true,
      }),
      navItem('/dashboard/collections/retainer-transactions', 'landmark', 'dashboard.nav.items.retainers', {
        hiddenRoles: FINANCE_HIDDEN_ROLES,
        indent: true,
      }),
    ],
  }),
  navGroup('dashboard.nav.groups.ecommerce', {
    module: 'ecommerce-catalog',
    items: [
      navItem('/dashboard/collections/products', 'package', 'dashboard.nav.items.products'),
      navItem('/dashboard/collections/product-categories', 'tags', 'dashboard.nav.items.productCategories'),
      navItem('/dashboard/collections/catalog-inquiries', 'inbox', 'dashboard.nav.items.inquiries'),
    ],
  }),
  navGroup('dashboard.nav.groups.platform', {
    superadminOnly: true,
    items: [
      navItem('/dashboard/collections/tenants', 'settings', 'dashboard.nav.items.tenants'),
      navItem('/dashboard/collections/templates', 'layout-template', 'dashboard.nav.items.templates'),
      navItem('/dashboard/collections/themes', 'palette', 'dashboard.nav.items.themes'),
      navItem('/dashboard/site-settings', 'settings', 'dashboard.nav.items.siteSettings'),
      navItem('/dashboard/platform/impersonation', 'user-cog', 'dashboard.nav.items.impersonation'),
    ],
  }),
  navGroup('dashboard.nav.groups.settings', {
    items: [
      navItem('/dashboard/collections/users', 'user-cog', 'dashboard.nav.items.users', {
        tenantManagerOnly: true,
      }),
    ],
  }),
]

function roleAllowed(
  user: unknown,
  item: NavItem | NavGroup,
  module?: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (item.superadminOnly && !isSuperAdmin(user)) return false
  if (
    item.tenantManagerOnly &&
    !isSuperAdmin(user) &&
    !isTenantManager(user, tenantID, branchID)
  ) {
    return false
  }

  if (module && (MANAGED_SERVICE_MODULES as readonly string[]).includes(module)) {
    if (!hasManagerServiceRoleForTenant(user, module, tenantID, branchID)) return false
  }

  if (item.roles) {
    const allowed = module
      ? hasServiceRoleForTenant(user, module, item.roles, tenantID, branchID)
      : item.roles.includes(String((user as { role?: unknown } | null)?.role ?? ''))
    if (!allowed) return false
  }

  const currentRole = module
    ? getUserServiceRole(user, module, tenantID, branchID)
    : (user as { role?: unknown } | null)?.role
  if (currentRole && item.hiddenRoles?.includes(String(currentRole))) return false

  return true
}

/**
 * Menu dasbor mengikuti modul aktif ruang kerja dan peran per kategori layanan.
 * Pengelola platform mendapat menu kendali terlepas dari ruang kerja, tetapi menu
 * layanan tetap mengikuti modul yang ia aktifkan pada ruang kerja aktif.
 */
export function getVisibleNavGroups(
  enabledModules: readonly unknown[] | string | null | undefined,
  userOrRole?: unknown,
  tenantID?: string | null,
  branchID?: string | null,
  locale?: LocaleLike,
): NavGroup[] {
  const modules = Array.isArray(enabledModules)
    ? enabledModules.map(String)
    : typeof enabledModules === 'string'
      ? [enabledModules]
      : []
  const user =
    typeof userOrRole === 'string'
      ? { role: userOrRole }
      : (userOrRole ?? {}) as Record<string, unknown>
  const moduleEnabled = (module: string) => modules.includes(module)

  return NAV_GROUPS.flatMap((group) => {
    const groupModule = (group.module as ServiceModule | undefined) ?? undefined
    if (group.module && !moduleEnabled(group.module)) return []
    if (!roleAllowed(user, group, groupModule, tenantID, branchID)) return []

    const items = group.items.filter((item) => {
      const itemModule = (item.module as ServiceModule | undefined) ?? groupModule
      if (item.module && !moduleEnabled(item.module)) return false
      return roleAllowed(user, item, itemModule, tenantID, branchID)
    })
    return items.length > 0 ? [{ ...group, items }] : []
  }).map((group) => ({
    ...group,
    label: translate(locale, group.labelKey),
    items: group.items.map((item) => ({ ...item, label: translate(locale, item.labelKey) })),
  }))
}

export function pageTitleFromPath(
  pathname: string,
  groups: NavGroup[] = NAV_GROUPS,
  locale?: LocaleLike,
): string {
  if (pathname === '/dashboard') return translate(locale, 'dashboard.nav.pageTitle.overview')
  for (const group of groups) {
    const match = group.items.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    if (match) return translate(locale, match.labelKey)
  }
  return translate(locale, 'dashboard.nav.pageTitle.workspace')
}

export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard'
  return pathname === href || pathname.startsWith(`${href}/`)
}
