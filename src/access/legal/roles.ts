/**
 * Pembantu peran yang dipakai bersama oleh aturan akses koleksi, aturan akses
 * kolom, dan hook.
 *
 * Model hierarki:
 * - `Users.role` adalah identitas platform: `superadmin`, `member`, `client`.
 *   `superadmin` adalah puncak pengelola platform dan berlaku global.
 * - `owner` pada `users.tenants[]` = pengelola utama ruang kerja (domain utama).
 * - `branch_manager` = pengelola cabang, tepat satu cabang/subdomain.
 * - Peran layanan berada pada baris ruang kerja yang sama dan punya cakupan
 *   `tenant` (diberikan pengelola utama/pengelola platform, tampak di semua
 *   cabang) atau `branch` (diberikan pengelola cabang, hanya cabang itu).
 *
 * `user` sengaja bertipe `any`: helper ini dipakai oleh pengguna Payload, JWT,
 * dan pengganti pengujian.
 */
import { translate, type MessageKey } from '@/i18n/messages'
import {
  impersonationAllowsModule,
  readImpersonationToken,
} from '@/lib/platform/impersonationTokens'

export const ROLES = {
  superadmin: 'superadmin',
  member: 'member',
  client: 'client',
  /** Lawas: masih dibaca untuk data lama sebelum migrasi. */
  managing_partner: 'managing_partner',
  senior_associate: 'senior_associate',
  associate: 'associate',
  paralegal: 'paralegal',
  finance: 'finance',
} as const

export const PLATFORM_ROLES = ['superadmin', 'member', 'client'] as const
export const LEGACY_PLATFORM_ROLES = [
  'managing_partner',
  'senior_associate',
  'associate',
  'paralegal',
  'finance',
] as const

/** `manager` adalah alias lawas untuk `branch_manager`. */
export const TENANT_ROLES = ['owner', 'branch_manager', 'manager', 'member'] as const
export const ASSIGNABLE_TENANT_ROLES = ['owner', 'branch_manager', 'member'] as const
export type TenantRole = (typeof TENANT_ROLES)[number]

export type Role = (typeof ROLES)[keyof typeof ROLES]

/** Kategori layanan inti. Satu ruang kerja mengaktifkan satu, dua, atau ketiganya. */
export const SERVICE_MODULES = ['web-builder', 'legal-cases', 'ecommerce-catalog'] as const
export type ServiceModule = (typeof SERVICE_MODULES)[number]

/**
 * Web Builder dan E-Commerce tidak punya peran staf. Wewenang keduanya melekat
 * pada peran pengelola ruang kerja (`owner`/`branch_manager`) dan diturunkan
 * dari keanggotaan. Hanya Legal yang memakai `service-grants`.
 */
export const MANAGED_SERVICE_MODULES = ['web-builder', 'ecommerce-catalog'] as const
export type ManagedServiceModule = (typeof MANAGED_SERVICE_MODULES)[number]
export const GRANTABLE_SERVICE_MODULES = ['legal-cases'] as const
export type GrantableServiceModule = (typeof GRANTABLE_SERVICE_MODULES)[number]

const SERVICE_MODULE_LABEL_KEYS: Record<ServiceModule, MessageKey> = {
  'web-builder': 'admin.services.webBuilder',
  'legal-cases': 'admin.services.legal',
  'ecommerce-catalog': 'admin.services.ecommerce',
}

/** Label layanan sesuai locale; konstanta `SERVICE_MODULE_LABELS` tetap `id`. */
export function serviceModuleLabel(
  value: ServiceModule | string | null | undefined,
  locale?: unknown,
): string {
  const key = SERVICE_MODULE_LABEL_KEYS[value as ServiceModule]
  return key ? translate(locale, key) : String(value ?? '')
}

/** Nama layanan yang dipakai konsisten di Payload, dashboard, dan pengujian. */
export const SERVICE_MODULE_LABELS: Record<ServiceModule, string> = Object.fromEntries(
  SERVICE_MODULES.map((value) => [value, serviceModuleLabel(value, 'id')]),
) as Record<ServiceModule, string>

/**
 * Hanya Legal yang punya field grant tersimpan. Web Builder dan E-Commerce
 * memakai wewenang turunan dari `tenantRole`, jadi tidak punya field di sini.
 */
export const SERVICE_ROLE_FIELDS = {
  'legal-cases': 'legalServiceRole',
} as const

export const SERVICE_SCOPE_FIELDS = {
  'legal-cases': 'legalServiceScope',
} as const

export const SERVICE_BRANCH_FIELDS = {
  'legal-cases': 'legalServiceBranch',
} as const

export const SERVICE_ROLE_VALUES = {
  // Tidak ada peran staf: akses mengikuti `tenantRole` owner/branch_manager.
  'web-builder': ['none'],
  // Gabungan dari dua kategori organisasi hukum. Pilihan yang benar-benar
  // tersedia ditentukan oleh `LEGAL_ROLE_VALUES_BY_ORGANIZATION` dan
  // divalidasi lagi saat peran ditulis.
  'legal-cases': [
    'none',
    'managing_partner',
    'senior_associate',
    'associate',
    'paralegal',
    'finance',
    'viewer',
    'direktur',
    'pengacara_publik',
    'bendahara',
    'administrasi',
    'internship',
  ],
  'ecommerce-catalog': ['none'],
} as const

export const SERVICE_SCOPES = ['tenant', 'branch'] as const
export type ServiceScope = (typeof SERVICE_SCOPES)[number]

/**
 * Tingkat kewenangan peran layanan. Peran dengan level
 * `MANAGER_SERVICE_ROLE_LEVEL` adalah padanan pengelola ruang kerja dan tidak
 * boleh diberikan sebagai peran staf — ia sudah otomatis melekat pada baris
 * `owner`/`branch_manager`. Web Builder dan E-Commerce tidak punya peran staf.
 */
export const MANAGER_SERVICE_ROLE_LEVEL = 3
export const SERVICE_ROLE_LEVELS: Record<ServiceModule, Readonly<Record<string, number>>> = {
  'web-builder': {},
  'legal-cases': {
    managing_partner: MANAGER_SERVICE_ROLE_LEVEL,
    direktur: MANAGER_SERVICE_ROLE_LEVEL,
    senior_associate: 2,
    pengacara_publik: 2,
    associate: 1,
    paralegal: 1,
    finance: 1,
    bendahara: 1,
    viewer: 0,
    administrasi: 0,
    internship: 0,
  },
  'ecommerce-catalog': {},
}

export function serviceRoleLevel(module: ServiceModule, role: unknown): number | null {
  if (typeof role !== 'string') return null
  return SERVICE_ROLE_LEVELS[module][role] ?? null
}

/** Peran staf yang boleh diberikan pengelola ruang kerja (bukan padanan pengelola). */
export function isManagerAssignableServiceRole(module: ServiceModule, role: unknown): boolean {
  const level = serviceRoleLevel(module, role)
  return level !== null && level < MANAGER_SERVICE_ROLE_LEVEL
}

export type ServiceTenantInfo = {
  enabledModules?: unknown
  legalOrganizationType?: unknown
}

/**
 * Opsi peran layanan yang sinkron dengan: modul aktif ruang kerja, kategori
 * organisasi hukum, dan hierarki pelaku. Hook penulisan tetap memakai data
 * ruang kerja dari pangkalan data sebagai sumber kebenaran.
 */
export function assignableServiceRoles(
  actor: any,
  module: ServiceModule,
  tenantInfo?: ServiceTenantInfo | null,
): string[] {
  if (!isAnyTenantManager(actor)) return []

  // Pengelola platform tidak terkecuali: ia menentukan modul aktif dan kategori
  // organisasi, tetapi tetap tidak boleh menulis peran padanan pengelola sebagai
  // peran staf.
  const rawModules = tenantInfo?.enabledModules
  const activeModules = Array.isArray(rawModules)
    ? rawModules.map(String)
    : typeof rawModules === 'string'
      ? [rawModules]
      : []
  if (!activeModules.includes(module)) return ['none']
  if ((MANAGED_SERVICE_MODULES as readonly string[]).includes(module)) return ['none']

  let values: readonly string[] = SERVICE_ROLE_VALUES[module]
  if (module === 'legal-cases') {
    const organizationType = normalizeLegalOrganizationType(tenantInfo?.legalOrganizationType)
    if (!organizationType) return ['none']
    values = LEGAL_ROLE_VALUES_BY_ORGANIZATION[organizationType]
  }

  return values.filter(
    (role) => role === 'none' || isManagerAssignableServiceRole(module, role),
  )
}

/** Pengelola platform/utama memberi cakupan ruang kerja; pengelola cabang hanya cakupan cabang. */
export function assignableServiceScopes(actor: any, tenantID?: string | null): ServiceScope[] {
  if (isSuperAdmin(actor) || isTenantOwner(actor, tenantID)) return ['tenant']
  if (isAnyTenantManager(actor)) return ['branch']
  return []
}

export type TenantInfoForAssignment = {
  hasMultipleBranches?: unknown
  enabledModules?: unknown
  legalOrganizationType?: unknown
}

/**
 * Validasi peran keanggotaan ruang kerja untuk koleksi `tenant-memberships`.
 * Memakai resolver yang sama dengan pilihan drop-down dan hook `users.tenants`.
 */
export function canAssignMembershipRole(
  actor: any,
  input: {
    tenantID?: string | null
    tenantRole: unknown
    branchID?: string | null
    tenantInfo?: TenantInfoForAssignment | null
  },
): boolean {
  const role = effectiveTenantRole({ tenantRole: input.tenantRole } as never)
  if (!role) return false

  const allowed = getAssignableTenantRoles(actor, input.tenantID, input.tenantInfo)
  if (!allowed.includes(role)) return false

  if (role === 'branch_manager') {
    if (input.tenantInfo?.hasMultipleBranches === false) return false
    return Boolean(input.branchID)
  }

  // Pengelola cabang hanya boleh membuat anggota di cabang wewenangnya.
  if (
    role === 'member' &&
    !isSuperAdmin(actor) &&
    !isTenantOwner(actor, input.tenantID) &&
    isBranchManager(actor, input.tenantID)
  ) {
    const branchIDs = getManagerBranchIDs(actor, input.tenantID)
    return Boolean(input.branchID && branchIDs.includes(String(input.branchID)))
  }

  return true
}

export type ServiceGrantAssignment = {
  tenantID?: string | null
  module: ServiceModule
  role: unknown
  scope: unknown
  branchID?: string | null
  tenantInfo?: TenantInfoForAssignment | null
}

export type AssignmentResult = { ok: true } | { ok: false; error: string }

/**
 * Validasi pemberian layanan untuk koleksi `service-grants`. Peran padanan
 * pengelola ikut tersaring karena `assignableServiceRoles` tidak mengembalikannya.
 */
export function canAssignServiceGrant(
  actor: any,
  input: ServiceGrantAssignment,
  locale?: unknown,
): AssignmentResult {
  const allowedRoles = assignableServiceRoles(actor, input.module, input.tenantInfo)
  const role = typeof input.role === 'string' ? input.role : ''
  if (!role || role === 'none') return { ok: true }
  if (!allowedRoles.includes(role)) {
    return {
      ok: false,
      error: translate(locale, 'errors.roleUnavailableForService', { role }),
    }
  }

  const allowedScopes = assignableServiceScopes(actor, input.tenantID)
  const scope = typeof input.scope === 'string' ? input.scope : ''
  if (!allowedScopes.includes(scope as ServiceScope)) {
    return { ok: false, error: translate(locale, 'errors.serviceScopeDenied') }
  }

  if (scope === 'branch') {
    if (!input.branchID) {
      return { ok: false, error: translate(locale, 'errors.branchRequiredForScope') }
    }
    if (!isSuperAdmin(actor) && !isTenantOwner(actor, input.tenantID)) {
      const branchIDs = getManagerBranchIDs(actor, input.tenantID)
      if (!branchIDs.includes(String(input.branchID))) {
        return { ok: false, error: translate(locale, 'errors.branchOutsideManagerScope') }
      }
    }
    return { ok: true }
  }

  if (input.branchID) {
    return { ok: false, error: translate(locale, 'errors.tenantScopeWithBranch') }
  }
  return { ok: true }
}

/**
 * Dua kategori organisasi hukum. Peran lama (struktur yang sudah ada)
 * merupakan kategori `lawfirm`; LBH/OBH memakai padanan jabatan lokal.
 */
export const LEGAL_ORGANIZATION_TYPES = ['lawfirm', 'legal-aid'] as const
export type LegalOrganizationType = (typeof LEGAL_ORGANIZATION_TYPES)[number]

const LEGAL_ORGANIZATION_LABEL_KEYS: Record<LegalOrganizationType, MessageKey> = {
  lawfirm: 'legal.organizationType.lawfirm',
  'legal-aid': 'legal.organizationType.legalAid',
}

/** Label kategori organisasi hukum sesuai locale; konstanta lama tetap `id`. */
export function organizationTypeLabel(
  value: LegalOrganizationType | string | null | undefined,
  locale?: unknown,
): string {
  const key = LEGAL_ORGANIZATION_LABEL_KEYS[value as LegalOrganizationType]
  return key ? translate(locale, key) : String(value ?? '')
}

export const LEGAL_ORGANIZATION_LABELS: Record<LegalOrganizationType, string> = Object.fromEntries(
  LEGAL_ORGANIZATION_TYPES.map((value) => [value, organizationTypeLabel(value, 'id')]),
) as Record<LegalOrganizationType, string>

export const LEGAL_ROLE_VALUES_BY_ORGANIZATION = {
  lawfirm: [
    'none',
    'managing_partner',
    'senior_associate',
    'associate',
    'paralegal',
    'finance',
    'viewer',
    'internship',
  ],
  'legal-aid': [
    'none',
    'direktur',
    'pengacara_publik',
    'paralegal',
    'bendahara',
    'viewer',
    'administrasi',
    'internship',
  ],
} as const satisfies Record<LegalOrganizationType, readonly string[]>

/** Normalisasi nilai lama `workspaceCategory` ke kategori organisasi hukum. */
export function normalizeLegalOrganizationType(value: unknown): LegalOrganizationType | null {
  if (value === 'lawfirm' || value === 'law-firm') return 'lawfirm'
  if (value === 'legal-aid' || value === 'lbh' || value === 'obh' || value === 'obh-nonprofit') {
    return 'legal-aid'
  }
  return null
}

export function legalRolesForOrganization(
  organizationType: LegalOrganizationType | null | undefined,
): readonly string[] {
  return organizationType ? LEGAL_ROLE_VALUES_BY_ORGANIZATION[organizationType] : []
}

export function isLegalRoleForOrganization(
  role: unknown,
  organizationType: LegalOrganizationType | null | undefined,
): boolean {
  if (typeof role !== 'string') return false
  return legalRolesForOrganization(organizationType).includes(role)
}

/** Padanan peran lintas kategori: firma hukum <-> LBH/OBH. */
export const LEGAL_LEADERSHIP_ROLES = ['managing_partner', 'direktur'] as const
export const LEGAL_SENIOR_ROLES = ['senior_associate', 'pengacara_publik'] as const
export const LEGAL_ASSOCIATE_ROLES = ['associate', 'pengacara_publik'] as const
export const LEGAL_FINANCE_ROLES = ['finance', 'bendahara'] as const
export const LEGAL_VIEWER_ROLES = ['viewer'] as const
export const LEGAL_ADMIN_ROLES = ['administrasi'] as const
export const LEGAL_INTERN_ROLES = ['internship'] as const

export const LEGAL_LAWYER_ROLES = [
  ...LEGAL_LEADERSHIP_ROLES,
  ...LEGAL_SENIOR_ROLES,
  'associate',
  'paralegal',
] as const

/** Peran dengan akses penuh ke data hukum. Administrasi/magang sengaja dikecualikan. */
export const LEGAL_FULL_ACCESS_ROLES = [
  ...LEGAL_LAWYER_ROLES,
  ...LEGAL_FINANCE_ROLES,
  ...LEGAL_VIEWER_ROLES,
] as const

export type ServiceRole = (typeof SERVICE_ROLE_VALUES)[ServiceModule][number]

export type TenantAccessEntry = {
  tenant?: string | { id?: string } | null
  tenantRole?: TenantRole | null
  /** Alias lawas; dibaca sebagai `tenantRole`. */
  role?: TenantRole | null
  branch?: unknown
  branches?: unknown
  legalServiceRole?: string | null
  legalServiceScope?: ServiceScope | null
  legalServiceBranch?: unknown
}

export type ServiceGrant = {
  /** `owner`/`branch_manager` adalah wewenang turunan, bukan grant tersimpan. */
  role: ServiceRole | 'owner' | 'branch_manager'
  scope: ServiceScope
  branchID: string | null
}

/** Wewenang Web Builder/E-Commerce yang diturunkan dari peran pengelola tenant. */
export function isManagerServiceGrant(grant: ServiceGrant): boolean {
  return grant.role === 'owner' || grant.role === 'branch_manager'
}

const ROLE_VALUES: readonly string[] = Object.values(ROLES)
const LEGACY_ROLE_SET: readonly string[] = LEGACY_PLATFORM_ROLES

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : []
}

function toID(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const record = value as { id?: unknown; _id?: unknown }
    const id = record.id ?? record._id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return String(value)
}

/** Menerima pilihan `role` tunggal maupun larik `roles` (lawas/JWT). */
function getUserRoles(user: any): Role[] {
  if (!user) return []

  const candidates: unknown[] = []
  if (typeof user.role === 'string') candidates.push(user.role)
  if (Array.isArray(user.roles)) candidates.push(...user.roles)
  else if (typeof user.roles === 'string') candidates.push(user.roles)

  return candidates.filter(
    (role): role is Role => typeof role === 'string' && ROLE_VALUES.includes(role),
  )
}

export function effectiveTenantRole(entry: TenantAccessEntry | null | undefined): TenantRole | null {
  const role = entry?.tenantRole ?? entry?.role ?? null
  return role === 'manager' ? 'branch_manager' : role
}

function entryTenantID(entry: TenantAccessEntry): string | null {
  return toID(entry?.tenant)
}

function entryBranchIDs(entry: TenantAccessEntry): string[] {
  const values = [...asArray<unknown>(entry?.branches), entry?.branch]
  return [...new Set(values.map(toID).filter((id): id is string => Boolean(id)))]
}

export function getEntryBranchIDs(entry: TenantAccessEntry | null | undefined): string[] {
  return entry ? entryBranchIDs(entry) : []
}

export function getEntryBranchID(entry: TenantAccessEntry | null | undefined): string | null {
  return getEntryBranchIDs(entry)[0] ?? null
}

export function getEntryTenantID(entry: TenantAccessEntry | null | undefined): string | null {
  return entry ? entryTenantID(entry) : null
}

function getUserRolesOrLegacy(user: any): Role[] {
  return getUserRoles(user)
}

export function hasRole(user: any, ...roles: Role[]): boolean {
  if (roles.length === 0) return false
  const userRoles = getUserRolesOrLegacy(user)
  return roles.some((role) => userRoles.includes(role))
}

/** Pengelola platform memenuhi semua kewenangan internal, tetapi bukan klien. */
export function isSuperAdmin(user: any): boolean {
  return getUserRoles(user).includes(ROLES.superadmin)
}

/** Peran apa pun yang dikenal selain `client`. */
export function isInternal(user: any): boolean {
  return isSuperAdmin(user) || getUserRoles(user).some((role) => role !== ROLES.client)
}

export function isClient(user: any): boolean {
  return hasRole(user, ROLES.client)
}

/**
 * Penafsiran peran ruang kerja lama. Dipakai HANYA oleh skrip migrasi sekali
 * jalan; runtime tidak boleh menurunkan keanggotaan dari `Users.role`.
 */
export function legacyTenantRole(user: any): TenantRole | null {
  // Pengelola platform adalah operator platform. Di dalam ruang kerja ia hanya
  // bertindak sebagai pengelola utama bila punya keanggotaan eksplisit atau sesi
  // akses sementara.
  if (isSuperAdmin(user)) return null
  if (hasRole(user, ROLES.managing_partner)) return 'branch_manager'
  if (hasRole(user, ROLES.client)) return null
  return null
}

export function getTenantAccessEntries(user: any): TenantAccessEntry[] {
  if (!user) return []

  const rows = asArray<any>(user.tenants)
  if (rows.length > 0) {
    return rows.map((row) => {
      const role =
        effectiveTenantRole({ tenantRole: row?.tenantRole ?? row?.role }) ?? 'member'

      return {
        tenant: row?.tenant ?? row,
        tenantRole: role,
        role,
        branch: row?.branch ?? null,
        branches: row?.branches ?? null,
        legalServiceRole: row?.legalServiceRole,
        legalServiceScope: row?.legalServiceScope,
        legalServiceBranch: row?.legalServiceBranch,
      }
    })
  }

  // `tenantAccess` dipakai untuk baris sintetis impersonasi. Baris tanpa peran
  // valid tetap jadi anggota, tetapi tidak pernah dianggap sebagai owner hanya
  // karena role platformnya.
  return asArray<TenantAccessEntry>(user.tenantAccess).map((entry) => {
    const role = effectiveTenantRole(entry) ?? 'member'
    return { ...entry, tenantRole: role, role }
  })
}

/** Semua ruang kerja yang bisa dipakai pengguna, dari `users.tenants[]` atau cadangan. */
export function getUserTenantIDs(user: any): string[] {
  const ids = getTenantAccessEntries(user)
    .map(entryTenantID)
    .filter((id): id is string => Boolean(id))
  return [...new Set(ids)]
}

function hasExplicitTenantRows(user: any): boolean {
  return asArray<any>(user?.tenants).length > 0 || asArray<any>(user?.tenantAccess).length > 0
}

export function getTenantEntry(user: any, tenantID?: string | null): TenantAccessEntry | null {
  const entries = getTenantAccessEntries(user)
  if (!tenantID) return hasExplicitTenantRows(user) ? null : entries[0] ?? null
  const needle = String(tenantID)
  return entries.find((entry) => entryTenantID(entry) === needle) ?? null
}

/**
 * Semua baris keanggotaan untuk ruang kerja yang sama. Satu pengguna boleh
 * memiliki beberapa peran; kewenangan akhir adalah gabungan dari baris-baris ini.
 */
export function getTenantEntries(
  user: any,
  tenantID?: string | null,
): TenantAccessEntry[] {
  const entries = getTenantAccessEntries(user)
  if (!tenantID) return hasExplicitTenantRows(user) ? [] : entries
  const needle = String(tenantID)
  return entries.filter((entry) => entryTenantID(entry) === needle)
}

/** Pengelola utama/cabang di mana pun, tanpa mensyaratkan ruang kerja aktif. */
export function isAnyTenantManager(user: any): boolean {
  if (isSuperAdmin(user)) return true
  return getTenantAccessEntries(user).some((entry) => {
    const role = effectiveTenantRole(entry)
    return role === 'owner' || role === 'branch_manager'
  })
}

/**
 * Ambil ruang kerja aktif dari permintaan Payload/Next. Plugin multi-tenant
 * menyimpan pilihan ruang kerja di kuki `payload-tenant`; dasbor juga
 * meneruskannya sebagai tajuk untuk Local API.
 */
export function getRequestTenantID(req?: any): string | null {
  if (!req) return null

  const header = req.headers?.get?.('payload-tenant')
  if (header) return String(header)

  const cookieHeader =
    req.headers?.get?.('cookie') ??
    (typeof req.headers?.cookie === 'string' ? req.headers.cookie : null)
  if (cookieHeader) {
    const entry = String(cookieHeader)
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('payload-tenant='))
    if (entry) {
      const value = entry.slice('payload-tenant='.length)
      try {
        return toID(decodeURIComponent(value))
      } catch {
        return toID(value)
      }
    }
  }

  return toID(req.tenant ?? req.payloadTenantID)
}

/**
 * Ruang kerja aktif untuk helper permintaan. Jika tajuk/kuki biasa tidak ada,
 * klien memakai ruang kerja dari profilnya dan pengelola platform memakai ruang
 * kerja dari sesi akses sementara yang masih aktif.
 */
export async function getRequestEffectiveTenantID(req?: any): Promise<string | null> {
  const direct = getRequestTenantID(req)
  if (direct) return direct
  if (!req) return null

  if (isClient(req.user)) {
    req.context ??= {}
    const actorID = toID(req.user?.id ?? req.user) ?? 'client'
    const cacheKey = `__oplayClientTenant:${actorID}`
    if (Object.prototype.hasOwnProperty.call(req.context, cacheKey)) {
      return toID(req.context[cacheKey])
    }

    let tenantID: string | null = null
    const profileID = getClientProfileId(req.user)
    if (profileID && req.payload?.findByID) {
      try {
        const profile = await req.payload.findByID({
          collection: 'contacts',
          id: profileID,
          depth: 0,
          overrideAccess: true,
          req,
        })
        tenantID = toID((profile as Record<string, unknown> | null)?.tenant)
      } catch {
        tenantID = null
      }
    }
    if (!tenantID) {
      tenantID = toID(getTenantEntries(req.user)[0]?.tenant)
    }
    req.context[cacheKey] = tenantID
    return tenantID
  }

  if (!isSuperAdmin(req.user)) return null

  const token = readImpersonationToken(req.headers)
  if (!token) return null

  const actorID = toID((req.user as { id?: unknown } | null)?.id ?? req.user)
  if (!actorID) return null

  req.context ??= {}
  const cacheKey = `__oplayImpersonationTenant:${actorID}:${token}`
  if (Object.prototype.hasOwnProperty.call(req.context, cacheKey)) {
    return toID(req.context[cacheKey])
  }

  try {
    const result = await req.payload.find({
      collection: 'impersonation-sessions',
      where: {
        and: [
          { token: { equals: token } },
          { actor: { equals: actorID } },
          { status: { equals: 'active' } },
          { expiresAt: { greater_than: new Date().toISOString() } },
        ],
      } as never,
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const tenantID = toID(result.docs[0]?.tenant)
    req.context[cacheKey] = tenantID
    return tenantID
  } catch {
    req.context[cacheKey] = null
    return null
  }
}

/** Cabang aktif dari permintaan. `null` berarti domain utama/semua cabang. */
export function getRequestBranchID(req?: any): string | null {
  if (!req) return null

  const header = req.headers?.get?.('payload-branch')
  if (header) return toID(header)

  const cookieHeader =
    req.headers?.get?.('cookie') ??
    (typeof req.headers?.cookie === 'string' ? req.headers.cookie : null)
  if (cookieHeader) {
    const entry = String(cookieHeader)
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('payload-branch='))
    if (entry) {
      const value = entry.slice('payload-branch='.length)
      try {
        return toID(decodeURIComponent(value))
      } catch {
        return toID(value)
      }
    }
  }

  return toID(req.branch ?? req.branchID ?? req.payloadBranchID)
}

export function hasTenantRole(
  user: any,
  tenantID: string | null | undefined,
  ...roles: TenantRole[]
): boolean {
  if (roles.length === 0) return false
  const current = getTenantRole(user, tenantID)
  return Boolean(current && roles.includes(current))
}

/**
 * Peran ruang kerja efektif adalah yang paling tinggi dari semua baris
 * keanggotaan pada ruang kerja aktif. Pengguna dengan baris `owner` + `member`
 * tetap berlaku sebagai pengelola utama; sebaliknya `branch_manager` tidak boleh
 * ditimpa baris `member` biasa.
 */
export function getTenantRole(
  user: any,
  tenantID?: string | null,
  _branchID?: string | null,
): TenantRole | null {
  if (!user) return null

  if (hasExplicitTenantRows(user)) {
    if (!tenantID) return null
    const roles = getTenantEntries(user, tenantID)
      .map(effectiveTenantRole)
      .filter((role): role is TenantRole => Boolean(role))
    if (roles.length === 0) return null
    if (roles.includes('owner')) return 'owner'
    if (roles.includes('branch_manager')) return 'branch_manager'
    return 'member'
  }

  // Tanpa baris keanggotaan eksplisit, tidak ada peran ruang kerja. Role
  // platform `member` tidak pernah menjadi jalan pintas ke tenant mana pun.
  return null
}

export function isTenantOwner(user: any, tenantID?: string | null): boolean {
  return hasTenantRole(user, tenantID, 'owner')
}

export function isBranchManager(
  user: any,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!hasTenantRole(user, tenantID, 'branch_manager')) return false
  if (!branchID) return true
  return getTenantEntries(user, tenantID).some((entry) =>
    effectiveTenantRole(entry) === 'branch_manager' &&
    entryBranchIDs(entry).includes(String(branchID)),
  )
}

/** Semua cabang dari baris keanggotaan (dipakai untuk cakupan data). */
function tenantBranchIDs(user: any, tenantID?: string | null): string[] {
  return [
    ...new Set(
      getTenantEntries(user, tenantID).flatMap((entry) => entryBranchIDs(entry)),
    ),
  ]
}

/** Cabang tempat pelaku berwenang sebagai pengelola (bukan sekadar anggota). */
export function getManagerBranchIDs(user: any, tenantID?: string | null): string[] {
  return [
    ...new Set(
      getTenantEntries(user, tenantID)
        .filter((entry) => effectiveTenantRole(entry) === 'branch_manager')
        .flatMap((entry) => entryBranchIDs(entry)),
    ),
  ]
}

function managerBranchIDs(user: any, tenantID?: string | null): string[] {
  return getManagerBranchIDs(user, tenantID)
}

/**
 * Pilihan peran ruang kerja mengikuti hierarki: pengelola platform dapat
 * menunjuk pengelola utama, pengelola utama hanya pengelola cabang/anggota,
 * pengelola cabang hanya anggota di cabangnya.
 */
export function getAssignableTenantRoles(
  actor: any,
  tenantID?: string | null,
  tenantInfo?: { hasMultipleBranches?: unknown } | null,
): readonly TenantRole[] {
  let roles: readonly TenantRole[]
  if (isSuperAdmin(actor)) roles = ASSIGNABLE_TENANT_ROLES
  else if (isTenantOwner(actor, tenantID)) roles = ['branch_manager', 'member']
  else if (isBranchManager(actor, tenantID)) roles = ['member']
  else return []

  if (tenantInfo && tenantInfo.hasMultipleBranches === false) {
    return roles.filter((role) => role !== 'branch_manager')
  }
  return roles
}

/**
 * Satu ruang kerja hanya boleh memiliki satu peran aktif per layanan. Beberapa
 * baris ruang kerja diperbolehkan untuk memisahkan cabang, tetapi tidak untuk
 * menggandakan peran layanan yang sama.
 */
export function hasDuplicateServiceAssignments(entries: unknown): boolean {
  const seen = new Set<string>()
  for (const entry of asArray<TenantAccessEntry>(entries)) {
    const tenantID = entryTenantID(entry)
    if (!tenantID) continue
    for (const service of GRANTABLE_SERVICE_MODULES) {
      const role = entry[SERVICE_ROLE_FIELDS[service]]
      if (role === null || role === undefined || role === '' || role === 'none') continue
      const key = `${tenantID}:${service}`
      if (seen.has(key)) return true
      seen.add(key)
    }
  }
  return false
}

/**
 * Pengelola utama mengelola seluruh ruang kerja; `branch_manager` hanya cabang
 * yang diberikan. Pengelola platform selalu lolos.
 */
export function isTenantManager(
  user: any,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (isSuperAdmin(user)) return true
  if (isTenantOwner(user, tenantID)) return true
  return isBranchManager(user, tenantID, branchID)
}

export function canManageTenant(
  user: any,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return isTenantManager(user, tenantID, branchID)
}

/** Hanya pengelola platform yang boleh berpindah ruang kerja. */
export function canSwitchTenant(user: any): boolean {
  return isSuperAdmin(user)
}

/** Pengelola platform, pengelola utama, dan `branch_manager` boleh memakai pengalih cabang. */
export function canSwitchBranch(user: any, tenantID?: string | null): boolean {
  return isTenantOwner(user, tenantID) || isBranchManager(user, tenantID)
}

/**
 * Daftar cabang yang boleh dipilih pengguna pada ruang kerja aktif. `null`
 * berarti semua cabang (pengelola utama / pemberian cakupan ruang kerja).
 */
export function getUserAccessibleBranchIDs(
  user: any,
  tenantID?: string | null,
): string[] | null {
  if (isTenantOwner(user, tenantID)) return null

  const ids = new Set<string>(tenantBranchIDs(user, tenantID))

  for (const service of SERVICE_MODULES) {
    const serviceBranches = getServiceAccessibleBranchIDs(user, service, tenantID)
    if (serviceBranches === null) return null
    for (const branchID of serviceBranches) ids.add(branchID)
  }

  return [...ids]
}

/** Benar bila pengguna memiliki pemberian cakupan ruang kerja pada modul ini (atau lebih tinggi). */
export function hasTenantScopeGrant(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
): boolean {
  return getUserServiceGrants(user, module, tenantID).some((grant) => grant.scope === 'tenant')
}

/**
 * Cek apakah pelaku boleh mengelola semua ruang kerja/cabang milik pengguna
 * sasaran. Pengelola utama tidak boleh mengelola pengelola utama lain;
 * `branch_manager` tidak boleh mengelola pengelola utama/`branch_manager` serta
 * tidak boleh keluar dari cabangnya.
 */
export function canManageUser(
  actor: any,
  target: any,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!actor || !target) return false
  if (isSuperAdmin(actor)) return true

  const entries = getTenantAccessEntries(target)
  if (entries.length === 0) return false

  const actorIsOwner = isTenantOwner(actor, tenantID)
  const actorBranches = new Set(managerBranchIDs(actor, tenantID))

  return entries.every((entry) => {
    const targetTenantID = entryTenantID(entry)
    if (!targetTenantID || !canManageTenant(actor, targetTenantID, branchID)) return false

    const role = effectiveTenantRole(entry)
    if (role === 'owner') return false
    if (!actorIsOwner && role === 'branch_manager') return false

    if (!actorIsOwner) {
      const targetBranches = entryBranchIDs(entry)
      if (targetBranches.length !== 1 || !actorBranches.has(targetBranches[0])) return false
    }

    return true
  })
}

/**
 * Validasi penulisan `users.tenants[]`.
 *
 * - pengelola platform: boleh menetapkan `owner` dan `branch_manager` di ruang
 *   kerja mana pun.
 * - `owner`: boleh membuat `branch_manager`/`member`; tidak boleh membuat `owner`.
 * - `branch_manager`: hanya membuat `member` di cabangnya dengan peran layanan
 *   bercakupan cabang yang sama.
 */
export function canAssignTenantAccess(
  actor: any,
  entries: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  const rows = asArray<TenantAccessEntry>(entries)
  if (rows.length === 0) return false

  const actorIsSuperAdmin = isSuperAdmin(actor)
  if (!actorIsSuperAdmin && !canManageTenant(actor, tenantID, branchID)) return false
  if (hasDuplicateServiceAssignments(rows)) return false

  return rows.every((entry) => {
    const targetTenantID = entryTenantID(entry)
    if (!targetTenantID) return false
    if (!actorIsSuperAdmin && !canManageTenant(actor, targetTenantID, branchID)) return false

    const assignedRole = effectiveTenantRole(entry)
    const allowedRoles = getAssignableTenantRoles(actor, targetTenantID)
    if (!assignedRole || !allowedRoles.includes(assignedRole)) return false

    const targetBranches = entryBranchIDs(entry)
    const actorIsOwner = isTenantOwner(actor, targetTenantID)
    const actorBranches = new Set(getManagerBranchIDs(actor, targetTenantID))

    if (assignedRole === 'branch_manager') {
      if (targetBranches.length !== 1) return false
      if (!actorIsSuperAdmin && !actorIsOwner) return false
    }
    if (!actorIsSuperAdmin && !actorIsOwner) {
      if (targetBranches.length !== 1 || !actorBranches.has(targetBranches[0])) return false
    }

    // Peran layanan padanan pengelola sudah otomatis melekat pada baris pengelola.
    // Menuliskannya lagi akan membuat duplikat/wewenang yang tumpang tindih.
    const managerRow = assignedRole === 'owner' || assignedRole === 'branch_manager'

    for (const service of GRANTABLE_SERVICE_MODULES) {
      const role = entry[SERVICE_ROLE_FIELDS[service]]
      if (role === null || role === undefined || role === '' || role === 'none') continue
      if (managerRow) return false
      if (typeof role !== 'string' || !(SERVICE_ROLE_VALUES[service] as readonly string[]).includes(role)) {
        return false
      }
      if (!actorIsSuperAdmin && !isManagerAssignableServiceRole(service, role)) return false

      const requestedScope = entry[SERVICE_SCOPE_FIELDS[service]]
      if (actorIsSuperAdmin || actorIsOwner) {
        if (requestedScope === 'branch') return false
        continue
      }

      if (requestedScope !== 'branch') return false
      const serviceBranch = toID(entry[SERVICE_BRANCH_FIELDS[service]])
      if (!serviceBranch || !actorBranches.has(serviceBranch)) return false
      if (targetBranches[0] && serviceBranch !== targetBranches[0]) return false
    }

    return true
  })
}

/**
 * Pembantu lawas berhak tinggi. Wewenang ruang kerja tetap harus berasal dari
 * keanggotaan/pemberian layanan; peran platform `superadmin` tidak memberi peran
 * hukum secara implisit.
 */
export function isManagingPartner(user: any): boolean {
  return (
    hasRole(user, ROLES.managing_partner) ||
    hasServiceRole(user, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES)
  )
}

export function isSenior(user: any): boolean {
  return (
    hasRole(user, ROLES.senior_associate) ||
    hasServiceRole(user, 'legal-cases', ...LEGAL_SENIOR_ROLES, 'associate')
  )
}

export function isFinance(user: any): boolean {
  return (
    hasRole(user, ROLES.finance) ||
    hasServiceRole(user, 'legal-cases', ...LEGAL_FINANCE_ROLES)
  )
}

/** ID relasi datang sebagai teks atau dokumen yang sudah diisi (depth > 0). */
export function getClientProfileId(user: any): string | null {
  const profile = user?.clientProfile
  if (profile === null || profile === undefined || profile === '') return null

  if (typeof profile === 'object') {
    const id = profile.id ?? profile._id
    return id === null || id === undefined || id === '' ? null : String(id)
  }

  const id = String(profile)
  return id.length > 0 ? id : null
}

/**
 * Pemetaan peran global lama HANYA untuk skrip migrasi sekali jalan. Runtime
 * tidak memakai ini: `users.role = member` tidak boleh memberi grant otomatis.
 */
function legacyServiceRole(user: any, module: ServiceModule): ServiceRole | null {
  const roles = getUserRoles(user) as string[]

  // Pengelola platform tidak lagi menerima peran layanan implisit. Wewenang di
  // ruang kerja berasal dari keanggotaan eksplisit atau sesi akses sementara.
  // Web Builder/E-Commerce tidak punya peran staf lagi; wewenangnya diwariskan
  // dari `tenantRole`, jadi tidak ada yang perlu dipetakan dari role platform.
  if (module !== 'legal-cases') return null

  for (const role of ['managing_partner', 'senior_associate', 'associate', 'paralegal', 'finance']) {
    if (roles.includes(role)) return role as ServiceRole
  }
  return null
}

/** Turunan peran kategori lama, dipakai skrip migrasi. */
export function getLegacyServiceRoleForRole(role: unknown, module: ServiceModule): ServiceRole | null {
  return legacyServiceRole({ role }, module)
}

function branchGrants(role: ServiceGrant['role'], values: unknown[]): ServiceGrant[] {
  const ids = [...new Set(values.map(toID).filter((id): id is string => Boolean(id)))]
  return ids.map((branchID) => ({ role, scope: 'branch', branchID }))
}

function filterImpersonationGrants(
  user: unknown,
  module: ServiceModule,
  grants: ServiceGrant[],
): ServiceGrant[] {
  return impersonationAllowsModule(user, module) ? grants : []
}

/**
 * Semua pemberian layanan untuk ruang kerja aktif. Satu pengguna dapat memiliki
 * beberapa baris keanggotaan; hasilnya adalah gabungan dari semua pemberian itu.
 */
export function getUserServiceGrants(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
): ServiceGrant[] {
  if (!user) return []

  // Pengelola platform tidak menerima wewenang otomatis. Keanggotaan eksplisit
  // (atau baris sintetis sesi impersonasi) yang menentukan wewenangnya.
  if (!hasExplicitTenantRows(user) || !tenantID) return []

  const entries = getTenantEntries(user, tenantID)
  const grants: ServiceGrant[] = []

  if ((MANAGED_SERVICE_MODULES as readonly string[]).includes(module)) {
    // Web Builder dan E-Commerce: wewenang melekat pada jabatan pengelola,
    // bukan pada field grant tersimpan. `isTenantManager()` sengaja tidak
    // dipakai karena itu juga membenarkan superadmin di tenant mana pun.
    for (const entry of entries) {
      const tenantRole = effectiveTenantRole(entry)
      if (tenantRole === 'owner') {
        grants.push({ role: 'owner', scope: 'tenant', branchID: null })
      } else if (tenantRole === 'branch_manager') {
        grants.push(...branchGrants('branch_manager', entryBranchIDs(entry)))
      }
    }
    return filterImpersonationGrants(user, module, grants)
  }

  const grantableModule = module as GrantableServiceModule
  const field = SERVICE_ROLE_FIELDS[grantableModule]
  const scopeField = SERVICE_SCOPE_FIELDS[grantableModule]
  const branchField = SERVICE_BRANCH_FIELDS[grantableModule]

  for (const entry of entries) {
    const tenantRole = effectiveTenantRole(entry)

    if (tenantRole === 'owner') {
      grants.push({ role: 'managing_partner', scope: 'tenant', branchID: null })
      continue
    }
    if (tenantRole === 'branch_manager') {
      grants.push(...branchGrants('managing_partner', entryBranchIDs(entry)))
      continue
    }

    const explicit = entry[field]
    if (
      typeof explicit !== 'string' ||
      !(SERVICE_ROLE_VALUES[grantableModule] as readonly string[]).includes(explicit) ||
      explicit === 'none'
    ) {
      continue
    }

    const role = explicit as ServiceRole
    if (entry[scopeField] !== 'branch') {
      grants.push({ role, scope: 'tenant', branchID: null })
      continue
    }

    grants.push(...branchGrants(role, [entry[branchField], ...entryBranchIDs(entry)]))
  }

  return filterImpersonationGrants(user, module, grants)
}

/** Cabang yang terlihat untuk satu modul layanan. `null` = semua cabang. */
export function getServiceAccessibleBranchIDs(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
): string[] | null {
  const grants = getUserServiceGrants(user, module, tenantID)
  if (grants.some((grant) => grant.scope === 'tenant')) return null
  return [...new Set(grants.map((grant) => grant.branchID).filter((id): id is string => Boolean(id)))]
}

/**
 * Pemberian efektif paling luas untuk cabang yang diminta. Dipakai helper lama
 * yang mengharapkan satu pemberian; pengecekan izin sebaiknya memakai
 * `getUserServiceGrants` / `hasServiceRoleForTenant` agar gabungan tidak hilang.
 */
export function getUserServiceGrant(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): ServiceGrant | null {
  const grants = getUserServiceGrants(user, module, tenantID)
  if (grants.length === 0) return null

  const tenantGrant = grants.find((grant) => grant.scope === 'tenant')
  if (tenantGrant) return tenantGrant

  // Cabang tertentu diminta: pemberian cabang yang tidak cocok tidak boleh
  // jatuh ke pemberian pertama, karena itu akan membocorkan izin lintas cabang.
  if (branchID !== null && branchID !== undefined) {
    const needle = String(branchID)
    return grants.find((grant) => grant.branchID === needle) ?? null
  }

  return grants[0] ?? null
}

/** Peran kategori layanan untuk pengguna pada ruang kerja aktif. */
export function getUserServiceRole(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): ServiceGrant['role'] | null {
  return getUserServiceGrant(user, module, tenantID, branchID)?.role ?? null
}

export function hasServiceRole(
  user: unknown,
  module: ServiceModule,
  ...roles: readonly string[]
): boolean {
  if (roles.length === 0) return false

  const current = getUserServiceRole(user, module)
  return Boolean(current && roles.includes(current))
}

export function hasServiceRoleForTenant(
  user: unknown,
  module: ServiceModule,
  allowed: readonly string[],
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (allowed.length === 0) return false

  return getUserServiceGrants(user, module, tenantID).some((grant) => {
    if (!allowed.includes(grant.role)) return false
    if (grant.scope === 'tenant') return true
    return branchID === null || branchID === undefined || grant.branchID === String(branchID)
  })
}

/**
 * Pengguna memiliki akses penuh ke kategori layanan ini. Peran `administrasi`
 * dan `internship` sengaja tidak termasuk: keduanya punya akses khusus yang
 * diterapkan masing-masing di koleksi dan dasbor.
 */
export function canAccessService(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  const allowed: readonly string[] =
    module === 'legal-cases'
      ? LEGAL_FULL_ACCESS_ROLES
      : SERVICE_ROLE_VALUES[module].filter((role) => role !== 'none')
  return hasServiceRoleForTenant(user, module, allowed, tenantID, branchID)
}

/** Peran yang boleh membuat dan mengelola perkara (keuangan hanya membaca). */
export function canManageMatters(
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(user, 'legal-cases', LEGAL_LAWYER_ROLES, tenantID, branchID)
}

/** Administrasi LBH/OBH hanya menetapkan klien dan tim penanganan perkara. */
export function isLegalAssignmentRole(
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(user, 'legal-cases', LEGAL_ADMIN_ROLES, tenantID, branchID)
}

/** Peran magang hanya melihat agenda persidangan. */
export function isLegalInternRole(
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return hasServiceRoleForTenant(user, 'legal-cases', LEGAL_INTERN_ROLES, tenantID, branchID)
}

export function hasRequestServiceRole(
  req: any,
  module: ServiceModule,
  ...roles: readonly string[]
): boolean {
  if (!req?.user || roles.length === 0) return false

  const tenantID = getRequestTenantID(req)
  const branchID = getRequestBranchID(req)
  return getUserServiceGrants(req.user, module, tenantID).some((grant) => {
    if (!roles.includes(grant.role)) return false
    if (grant.scope === 'tenant') return true
    // Pemberian bercabang harus dipakai bersama tajuk/kuki cabang aktif.
    return branchID !== null && grant.branchID === String(branchID)
  })
}

/** Pemeriksaan Web Builder/E-Commerce: wewenang pengelola tenant yang sah. */
export function hasManagerServiceRoleForTenant(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (!(MANAGED_SERVICE_MODULES as readonly string[]).includes(module)) return false

  return getUserServiceGrants(user, module, tenantID).some((grant) => {
    if (!isManagerServiceGrant(grant)) return false
    if (grant.scope === 'tenant') return true
    return branchID !== null && branchID !== undefined && grant.branchID === String(branchID)
  })
}

export function hasRequestManagerServiceRole(req: any, module: ServiceModule): boolean {
  if (!req?.user) return false
  return hasManagerServiceRoleForTenant(
    req.user,
    module,
    getRequestTenantID(req),
    getRequestBranchID(req),
  )
}

/**
 * Versi ketat untuk peran dengan akses terbatas. Pengelola platform/pengelola
 * tidak dianggap memiliki peran ini hanya karena helper normal memberi mereka
 * jalan pintas.
 */
export function hasExactRequestServiceRole(
  req: any,
  module: ServiceModule,
  ...roles: readonly string[]
): boolean {
  if (
    !req?.user ||
    isSuperAdmin(req.user) ||
    roles.length === 0 ||
    (MANAGED_SERVICE_MODULES as readonly string[]).includes(module)
  ) {
    return false
  }

  const tenantID = getRequestTenantID(req)
  if (!tenantID) return false
  const branchID = getRequestBranchID(req)
  const field = SERVICE_ROLE_FIELDS[module as GrantableServiceModule]

  return getTenantEntries(req.user, tenantID).some((entry) => {
    const role = entry[field]
    if (typeof role !== 'string' || !roles.includes(role)) return false

    if (entry.legalServiceScope !== 'branch') return true
    if (branchID === null || branchID === undefined) return false

    const allowedBranches = [entry.legalServiceBranch, ...entryBranchIDs(entry)].map(toID)
    return allowedBranches.includes(String(branchID))
  })
}

export function canRequestAccessService(req: any, module: ServiceModule): boolean {
  const roles: readonly string[] =
    module === 'legal-cases'
      ? LEGAL_FULL_ACCESS_ROLES
      : SERVICE_ROLE_VALUES[module].filter((role) => role !== 'none')
  return hasRequestServiceRole(req, module, ...roles)
}

export function canRequestManageMatters(req: any): boolean {
  return hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LAWYER_ROLES)
}

export function isRequestTenantManager(req: any): boolean {
  return isTenantManager(req?.user, getRequestTenantID(req), getRequestBranchID(req))
}

/** Hanya pengelola platform dan pengelola utama ruang kerja (bukan pengelola cabang). */
export function isRequestTenantOwner(req: any): boolean {
  return isTenantOwner(req?.user, getRequestTenantID(req))
}

/**
 * Modul aktif ruang kerja adalah keputusan pengelola platform. Helper ini
 * dipakai lapisan kendali akses untuk menolak REST/GraphQL/Local API ke layanan
 * yang belum diaktifkan, walaupun peran layanan pengguna sudah terisi.
 */
export async function getRequestEnabledModules(req: any): Promise<ServiceModule[]> {
  if (!req?.user) return []

  const tenantID = await getRequestEffectiveTenantID(req)
  if (!tenantID) return []

  req.context ??= {}
  const cacheKey = `__oplayEnabledModules:${tenantID}`
  const cached = req.context[cacheKey]
  if (Array.isArray(cached)) return cached as ServiceModule[]

  let modules: ServiceModule[] = []
  try {
    const tenant = await req.payload.findByID({
      collection: 'tenants',
      id: tenantID,
      depth: 0,
      overrideAccess: true,
      req,
    })
    const raw = (tenant as Record<string, unknown> | null)?.enabledModules
    const values = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : []
    modules = values.filter(
      (value): value is ServiceModule =>
        (SERVICE_MODULES as readonly string[]).includes(String(value)) &&
        impersonationAllowsModule(req.user, String(value)),
    )
  } catch {
    modules = []
  }

  req.context[cacheKey] = modules
  return modules
}

export async function isRequestServiceModuleEnabled(
  req: any,
  module: ServiceModule,
): Promise<boolean> {
  if (!req?.user) return false
  return (await getRequestEnabledModules(req)).includes(module)
}

export function isRequestManagingPartner(req: any): boolean {
  return (
    hasRole(req?.user, ROLES.managing_partner) ||
    hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES)
  )
}

export function isRequestSenior(req: any): boolean {
  return (
    hasRole(req?.user, ROLES.senior_associate) ||
    hasRequestServiceRole(req, 'legal-cases', ...LEGAL_SENIOR_ROLES, 'associate')
  )
}

export function isRequestFinance(req: any): boolean {
  return (
    hasRole(req?.user, ROLES.finance) ||
    hasRequestServiceRole(req, 'legal-cases', ...LEGAL_FINANCE_ROLES)
  )
}

export function isRequestLegalAssignment(req: any): boolean {
  return hasExactRequestServiceRole(req, 'legal-cases', ...LEGAL_ADMIN_ROLES)
}

export function isRequestLegalIntern(req: any): boolean {
  return hasExactRequestServiceRole(req, 'legal-cases', ...LEGAL_INTERN_ROLES)
}
