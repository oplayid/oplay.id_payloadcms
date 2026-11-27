/**
 * Role helpers shared by collection access rules, field access rules and hooks.
 *
 * Model hierarki:
 * - `Users.role` adalah identitas platform: `superadmin`, `member`, `client`.
 *   `superadmin` adalah root/puncak dan berlaku global.
 * - `owner` pada `users.tenants[]` = manager utama tenant (domain utama).
 * - `branch_manager` = manager cabang, tepat satu branch/subdomain.
 * - Role layanan berada di baris tenant yang sama dan punya scope `tenant`
 *   (diberikan owner/superadmin, tampak di semua cabang) atau `branch`
 *   (diberikan manager cabang, hanya cabang itu).
 *
 * `user` sengaja bertipe `any`: helper ini dipakai oleh user Payload, JWT, dan
 * test double.
 */
import {
  impersonationAllowsModule,
  readImpersonationToken,
} from '@/lib/platform/impersonationTokens'

export const ROLES = {
  superadmin: 'superadmin',
  member: 'member',
  client: 'client',
  /** Legacy: masih dibaca untuk data lama sebelum migrasi. */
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

/** `manager` adalah alias legacy untuk `branch_manager`. */
export const TENANT_ROLES = ['owner', 'branch_manager', 'manager', 'member'] as const
export const ASSIGNABLE_TENANT_ROLES = ['owner', 'branch_manager', 'member'] as const
export type TenantRole = (typeof TENANT_ROLES)[number]

export type Role = (typeof ROLES)[keyof typeof ROLES]

/** Core service categories. A tenant activates one, two or all three. */
export const SERVICE_MODULES = ['web-builder', 'legal-cases', 'ecommerce-catalog'] as const
export type ServiceModule = (typeof SERVICE_MODULES)[number]

export const SERVICE_ROLE_FIELDS = {
  'web-builder': 'webServiceRole',
  'legal-cases': 'legalServiceRole',
  'ecommerce-catalog': 'catalogServiceRole',
} as const

export const SERVICE_SCOPE_FIELDS = {
  'web-builder': 'webServiceScope',
  'legal-cases': 'legalServiceScope',
  'ecommerce-catalog': 'catalogServiceScope',
} as const

export const SERVICE_BRANCH_FIELDS = {
  'web-builder': 'webServiceBranch',
  'legal-cases': 'legalServiceBranch',
  'ecommerce-catalog': 'catalogServiceBranch',
} as const

export const SERVICE_ROLE_VALUES = {
  'web-builder': ['none', 'editor'],
  // Union dari dua kategori organisasi Legal. Pilihan yang benar-benar
  // tersedia ditentukan oleh `LEGAL_ROLE_VALUES_BY_ORGANIZATION` dan
  // divalidasi lagi saat role ditulis.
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
  'ecommerce-catalog': ['none', 'marketing'],
} as const

export const SERVICE_SCOPES = ['tenant', 'branch'] as const
export type ServiceScope = (typeof SERVICE_SCOPES)[number]

export const MANAGER_SERVICE_ROLES = {
  'web-builder': 'editor',
  'legal-cases': 'managing_partner',
  'ecommerce-catalog': 'marketing',
} as const

/**
 * Tingkat kewenangan role layanan. Role dengan level `MANAGER_SERVICE_ROLE_LEVEL`
 * adalah padanan manager tenant dan tidak boleh diberikan sebagai role staf —
 * ia sudah otomatis melekat pada baris owner/branch_manager.
 */
export const MANAGER_SERVICE_ROLE_LEVEL = 3
export const SERVICE_ROLE_LEVELS: Record<ServiceModule, Readonly<Record<string, number>>> = {
  'web-builder': { editor: 1 },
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
  'ecommerce-catalog': { marketing: 1 },
}

export function serviceRoleLevel(module: ServiceModule, role: unknown): number | null {
  if (typeof role !== 'string') return null
  return SERVICE_ROLE_LEVELS[module][role] ?? null
}

/** Role staf yang boleh diberikan manager tenant (bukan padanan manager). */
export function isManagerAssignableServiceRole(module: ServiceModule, role: unknown): boolean {
  const level = serviceRoleLevel(module, role)
  return level !== null && level < MANAGER_SERVICE_ROLE_LEVEL
}

export type ServiceTenantInfo = {
  enabledModules?: unknown
  legalOrganizationType?: unknown
}

/**
 * Opsi role layanan yang sinkron dengan: modul aktif tenant, kategori org
 * Legal, dan hierarki actor. Hook penulisan tetap memakai data tenant dari
 * database sebagai sumber kebenaran.
 */
export function assignableServiceRoles(
  actor: any,
  module: ServiceModule,
  tenantInfo?: ServiceTenantInfo | null,
): string[] {
  if (!isAnyTenantManager(actor)) return []

  // Superadmin tidak terkecuali: ia menentukan modul aktif dan kategori org,
  // tetapi tetap tidak boleh menulis role padanan manager sebagai role staf.
  const rawModules = tenantInfo?.enabledModules
  const activeModules = Array.isArray(rawModules)
    ? rawModules.map(String)
    : typeof rawModules === 'string'
      ? [rawModules]
      : []
  if (!activeModules.includes(module)) return ['none']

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

/** Superadmin/owner memberi scope tenant; manager cabang hanya scope cabang. */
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
 * Validasi peran keanggotaan tenant untuk koleksi `tenant-memberships`.
 * Memakai resolver yang sama dengan dropdown dan hook `users.tenants`.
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

  // Manager cabang hanya boleh membuat anggota di cabang wewenangnya.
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
 * Validasi grant layanan untuk koleksi `service-grants`. Role padanan manager
 * ikut tersaring karena `assignableServiceRoles` tidak mengembalikannya.
 */
export function canAssignServiceGrant(
  actor: any,
  input: ServiceGrantAssignment,
): AssignmentResult {
  const allowedRoles = assignableServiceRoles(actor, input.module, input.tenantInfo)
  const role = typeof input.role === 'string' ? input.role : ''
  if (!role || role === 'none') return { ok: true }
  if (!allowedRoles.includes(role)) {
    return { ok: false, error: `Role "${role}" tidak tersedia untuk layanan ini.` }
  }

  const allowedScopes = assignableServiceScopes(actor, input.tenantID)
  const scope = typeof input.scope === 'string' ? input.scope : ''
  if (!allowedScopes.includes(scope as ServiceScope)) {
    return { ok: false, error: 'Scope akses layanan tidak sesuai wewenang.' }
  }

  if (scope === 'branch') {
    if (!input.branchID) {
      return { ok: false, error: 'Cabang wajib diisi untuk scope cabang.' }
    }
    if (!isSuperAdmin(actor) && !isTenantOwner(actor, input.tenantID)) {
      const branchIDs = getManagerBranchIDs(actor, input.tenantID)
      if (!branchIDs.includes(String(input.branchID))) {
        return { ok: false, error: 'Cabang berada di luar wewenang manager.' }
      }
    }
    return { ok: true }
  }

  if (input.branchID) {
    return { ok: false, error: 'Scope tenant tidak boleh memiliki cabang.' }
  }
  return { ok: true }
}

/**
 * Dua kategori organisasi Legal. Role lama (struktur yang sudah ada)
 * merupakan kategori `lawfirm`; LBH/OBH memakai padanan jabatan lokal.
 */
export const LEGAL_ORGANIZATION_TYPES = ['lawfirm', 'legal-aid'] as const
export type LegalOrganizationType = (typeof LEGAL_ORGANIZATION_TYPES)[number]

export const LEGAL_ORGANIZATION_LABELS: Record<LegalOrganizationType, string> = {
  lawfirm: 'Firma Hukum',
  'legal-aid': 'Organisasi Bantuan Hukum (LBH/OBH)',
}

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

/** Normalisasi nilai lama `workspaceCategory` ke kategori organisasi Legal. */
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

/** Padanan role lintas kategori: firma hukum <-> LBH/OBH. */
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

/** Role dengan akses penuh ke data Legal. Admin/intern sengaja dikecualikan. */
export const LEGAL_FULL_ACCESS_ROLES = [
  ...LEGAL_LAWYER_ROLES,
  ...LEGAL_FINANCE_ROLES,
  ...LEGAL_VIEWER_ROLES,
] as const

export type ServiceRole = (typeof SERVICE_ROLE_VALUES)[ServiceModule][number]

export type TenantAccessEntry = {
  tenant?: string | { id?: string } | null
  tenantRole?: TenantRole | null
  /** Alias legacy; dibaca sebagai `tenantRole`. */
  role?: TenantRole | null
  branch?: unknown
  branches?: unknown
  webServiceRole?: string | null
  legalServiceRole?: string | null
  catalogServiceRole?: string | null
  webServiceScope?: ServiceScope | null
  legalServiceScope?: ServiceScope | null
  catalogServiceScope?: ServiceScope | null
  webServiceBranch?: unknown
  legalServiceBranch?: unknown
  catalogServiceBranch?: unknown
}

export type ServiceGrant = {
  role: ServiceRole
  scope: ServiceScope
  branchID: string | null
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

/** Accept both the single `role` select and (legacy/JWT) `roles` arrays. */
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

/** Superadmin memenuhi semua kewenangan internal, tetapi bukan client. */
export function isSuperAdmin(user: any): boolean {
  return getUserRoles(user).includes(ROLES.superadmin)
}

/** Any recognized role other than `client`. */
export function isInternal(user: any): boolean {
  return isSuperAdmin(user) || getUserRoles(user).some((role) => role !== ROLES.client)
}

export function isClient(user: any): boolean {
  return hasRole(user, ROLES.client)
}

/**
 * Role tenant lama diturunkan dari `Users.role`. Dipakai hanya bila user belum
 * memiliki `users.tenants[]` hasil migrasi.
 */
export function legacyTenantRole(user: any): TenantRole | null {
  // Superadmin adalah operator platform. Di dalam tenant ia hanya bertindak
  // sebagai owner bila punya keanggotaan eksplisit atau sesi impersonasi.
  if (isSuperAdmin(user)) return null
  if (hasRole(user, ROLES.managing_partner)) return 'branch_manager'
  if (hasRole(user, ROLES.client)) return null
  return 'member'
}

export function getTenantAccessEntries(user: any): TenantAccessEntry[] {
  if (!user) return []

  const rows = asArray<any>(user.tenants)
  if (rows.length > 0) {
    return rows.map((row) => {
      const role = effectiveTenantRole({
        tenantRole: row?.tenantRole ?? row?.role,
      }) ?? legacyTenantRole(user) ?? 'member'

      return {
        tenant: row?.tenant ?? row,
        tenantRole: role,
        role,
        branch: row?.branch ?? null,
        branches: row?.branches ?? null,
        webServiceRole: row?.webServiceRole,
        legalServiceRole: row?.legalServiceRole,
        catalogServiceRole: row?.catalogServiceRole,
        webServiceScope: row?.webServiceScope,
        legalServiceScope: row?.legalServiceScope,
        catalogServiceScope: row?.catalogServiceScope,
        webServiceBranch: row?.webServiceBranch,
        legalServiceBranch: row?.legalServiceBranch,
        catalogServiceBranch: row?.catalogServiceBranch,
      }
    })
  }

  return asArray<TenantAccessEntry>(user.tenantAccess).map((entry) => {
    const role = effectiveTenantRole(entry) ?? legacyTenantRole(user) ?? 'member'
    return { ...entry, tenantRole: role, role }
  })
}

/** Semua tenant yang bisa dipakai user, dari `users.tenants[]` atau fallback. */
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
 * Semua baris keanggotaan untuk tenant yang sama. Satu user boleh memiliki
 * beberapa role; kewenangan final adalah gabungan dari baris-baris ini.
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

/** Manager/owner somewhere, without requiring an active tenant context. */
export function isAnyTenantManager(user: any): boolean {
  if (isSuperAdmin(user)) return true
  return getTenantAccessEntries(user).some((entry) => {
    const role = effectiveTenantRole(entry)
    return role === 'owner' || role === 'branch_manager'
  })
}

/**
 * Ambil tenant aktif dari request Payload/Next. Plugin multi-tenant menyimpan
 * pilihan tenant di cookie `payload-tenant`; dashboard juga meneruskannya
 * sebagai header untuk Local API.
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
 * Tenant aktif untuk helper request. Jika header/cookie biasa tidak ada,
 * superadmin memakai tenant dari sesi impersonasi yang masih aktif.
 */
export async function getRequestEffectiveTenantID(req?: any): Promise<string | null> {
  const direct = getRequestTenantID(req)
  if (direct) return direct
  if (!req || !isSuperAdmin(req.user)) return null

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

/** Branch aktif dari request. `null` berarti domain utama / semua cabang. */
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
 * Role tenant efektif adalah yang paling tinggi dari semua baris keanggotaan
 * pada tenant aktif. User dengan baris `owner` + `member` tetap berlaku sebagai
 * owner; sebaliknya branch_manager tidak boleh ditimpa baris member biasa.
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

  return legacyTenantRole(user)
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

/** Semua cabang dari baris keanggotaan (dipakai untuk scope data). */
function tenantBranchIDs(user: any, tenantID?: string | null): string[] {
  return [
    ...new Set(
      getTenantEntries(user, tenantID).flatMap((entry) => entryBranchIDs(entry)),
    ),
  ]
}

/** Cabang tempat actor berwenang sebagai manager (bukan sekadar anggota). */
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
 * Dropdown role tenant mengikuti hierarki: superadmin dapat menunjuk manager
 * utama, manager utama hanya manager cabang/anggota, manager cabang hanya
 * anggota di cabangnya.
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
 * Satu tenant hanya boleh memiliki satu peran aktif per layanan. Beberapa
 * baris tenant diperbolehkan untuk memisahkan cabang, tetapi tidak untuk
 * menggandakan role layanan yang sama.
 */
export function hasDuplicateServiceAssignments(entries: unknown): boolean {
  const seen = new Set<string>()
  for (const entry of asArray<TenantAccessEntry>(entries)) {
    const tenantID = entryTenantID(entry)
    if (!tenantID) continue
    for (const service of SERVICE_MODULES) {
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
 * Owner mengelola seluruh tenant; branch_manager hanya cabang yang diberikan.
 * Superadmin selalu lolos.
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

/** Hanya superadmin yang boleh berpindah tenant. */
export function canSwitchTenant(user: any): boolean {
  return isSuperAdmin(user)
}

/** Superadmin, owner, dan branch_manager boleh memakai switcher cabang. */
export function canSwitchBranch(user: any, tenantID?: string | null): boolean {
  return isTenantOwner(user, tenantID) || isBranchManager(user, tenantID)
}

/**
 * Daftar cabang yang boleh dipilih user pada tenant aktif. `null` berarti
 * semua cabang (owner tenant / grant scope tenant).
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

/** True bila user memiliki grant tenant-scope pada modul ini (atau lebih tinggi). */
export function hasTenantScopeGrant(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
): boolean {
  return getUserServiceGrants(user, module, tenantID).some((grant) => grant.scope === 'tenant')
}

/**
 * Cek apakah actor boleh mengelola semua tenant/branch milik target user.
 * Owner tidak boleh mengelola owner lain; branch_manager tidak boleh mengelola
 * owner/branch_manager serta tidak boleh keluar dari cabangnya.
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
 * - superadmin: boleh menetapkan owner dan branch_manager di tenant mana pun.
 * - owner: boleh membuat branch_manager/member; tidak boleh membuat owner.
 * - branch_manager: hanya membuat member di cabangnya dengan role layanan
 *   berscope cabang yang sama.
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

    // Role layanan padanan manager sudah otomatis melekat pada baris manager.
    // Menuliskannya lagi akan membuat duplikat/wewenang yang tumpang tindih.
    const managerRow = assignedRole === 'owner' || assignedRole === 'branch_manager'

    for (const service of SERVICE_MODULES) {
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
 * High-privilege legacy helpers. Wewenang tenant tetap harus berasal dari
 * keanggotaan/grant layanan; peran platform `superadmin` tidak memberi role
 * Legal secara implisit.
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

/** Relationship IDs arrive as strings or as populated documents (depth > 0). */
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
 * Role global lama dipetakan ke role kategori layanan hanya untuk data legacy
 * yang belum punya `users.tenants[]`.
 */
function legacyServiceRole(user: any, module: ServiceModule): ServiceRole | null {
  const roles = getUserRoles(user) as string[]

  // Superadmin tidak lagi menerima role layanan implisit. Wewenang di tenant
  // berasal dari keanggotaan eksplisit atau sesi impersonasi.
  if (module === 'legal-cases') {
    for (const role of ['managing_partner', 'senior_associate', 'associate', 'paralegal', 'finance']) {
      if (roles.includes(role)) return role as ServiceRole
    }
    return null
  }

  if (module === 'web-builder') {
    return roles.includes(ROLES.member) || LEGACY_ROLE_SET.some((role) => roles.includes(role as Role))
      ? 'editor'
      : null
  }

  return roles.includes(ROLES.member) || LEGACY_ROLE_SET.some((role) => roles.includes(role as Role))
    ? 'marketing'
    : null
}

/** Turunan role kategori lama, dipakai script migrasi. */
export function getLegacyServiceRoleForRole(role: unknown, module: ServiceModule): ServiceRole | null {
  return legacyServiceRole({ role }, module)
}

function branchGrants(role: ServiceRole, values: unknown[]): ServiceGrant[] {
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
 * Semua grant layanan untuk tenant aktif. Satu user dapat memiliki beberapa
 * baris keanggotaan; hasilnya adalah gabungan (union) dari semua grant itu.
 */
export function getUserServiceGrants(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
): ServiceGrant[] {
  if (!user) return []

  // Superadmin tidak lagi menerima grant otomatis. Keanggotaan eksplisit (atau
  // baris impersonasi yang disuntikkan afterRead) yang menentukan wewenangnya.
  const field = SERVICE_ROLE_FIELDS[module]

  if (hasExplicitTenantRows(user)) {
    if (!tenantID) return []

    const grants: ServiceGrant[] = []
    for (const entry of getTenantEntries(user, tenantID)) {
      const tenantRole = effectiveTenantRole(entry)
      if (tenantRole === 'owner') {
        grants.push({ role: MANAGER_SERVICE_ROLES[module], scope: 'tenant', branchID: null })
        continue
      }
      if (tenantRole === 'branch_manager') {
        grants.push(
          ...branchGrants(MANAGER_SERVICE_ROLES[module], entryBranchIDs(entry)),
        )
        continue
      }

      const explicit = entry[field]
      if (
        typeof explicit !== 'string' ||
        !(SERVICE_ROLE_VALUES[module] as readonly string[]).includes(explicit) ||
        explicit === 'none'
      ) {
        continue
      }

      const role = explicit as ServiceRole
      if (entry[SERVICE_SCOPE_FIELDS[module]] !== 'branch') {
        grants.push({ role, scope: 'tenant', branchID: null })
        continue
      }

      grants.push(
        ...branchGrants(role, [
          entry[SERVICE_BRANCH_FIELDS[module]],
          ...entryBranchIDs(entry),
        ]),
      )
    }
    return filterImpersonationGrants(user, module, grants)
  }

  const explicit = (user as Record<string, unknown>)[field]
  const role =
    typeof explicit === 'string' && (SERVICE_ROLE_VALUES[module] as readonly string[]).includes(explicit) && explicit !== 'none'
      ? (explicit as ServiceRole)
      : legacyServiceRole(user, module)

  return filterImpersonationGrants(
    user,
    module,
    role ? [{ role, scope: 'tenant', branchID: null }] : [],
  )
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
 * Grant efektif yang paling luas untuk branch yang diminta. Dipakai helper lama
 * yang mengharapkan satu grant; pengecekan izin sebaiknya memakai
 * `getUserServiceGrants` / `hasServiceRoleForTenant` agar union tidak hilang.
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

  // Branch tertentu diminta: grant cabang yang tidak cocok tidak boleh
  // jatuh ke grant pertama, karena itu akan membocorkan izin lintas cabang.
  if (branchID !== null && branchID !== undefined) {
    const needle = String(branchID)
    return grants.find((grant) => grant.branchID === needle) ?? null
  }

  return grants[0] ?? null
}

/** Role kategori layanan untuk user pada tenant aktif. */
export function getUserServiceRole(
  user: unknown,
  module: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): ServiceRole | null {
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
 * User memiliki akses penuh ke kategori layanan ini. Role `administrasi` dan
 * `internship` sengaja tidak termasuk: keduanya punya akses khusus yang
 * diterapkan masing-masing di koleksi dan dashboard.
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

/** Roles allowed to create and maintain matters (finance may only read). */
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

/** Internship hanya melihat agenda persidangan. */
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
    // Grant bercabang harus dipakai bersama header/cookie cabang aktif.
    return branchID !== null && grant.branchID === String(branchID)
  })
}

/**
 * Versi ketat untuk role dengan akses terbatas. Superadmin/manager tidak
 * dianggap memiliki role ini hanya karena helper normal memberi mereka bypass.
 */
export function hasExactRequestServiceRole(
  req: any,
  module: ServiceModule,
  ...roles: readonly string[]
): boolean {
  if (!req?.user || isSuperAdmin(req.user) || roles.length === 0) return false

  const tenantID = getRequestTenantID(req)
  if (!tenantID) return false
  const branchID = getRequestBranchID(req)
  const field = SERVICE_ROLE_FIELDS[module]

  return getTenantEntries(req.user, tenantID).some((entry) => {
    const role = entry[field]
    if (typeof role !== 'string' || !roles.includes(role)) return false

    if (entry[SERVICE_SCOPE_FIELDS[module]] !== 'branch') return true
    if (branchID === null || branchID === undefined) return false

    const allowedBranches = [
      entry[SERVICE_BRANCH_FIELDS[module]],
      ...entryBranchIDs(entry),
    ].map(toID)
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

/** Hanya superadmin dan manager utama tenant (bukan manager cabang). */
export function isRequestTenantOwner(req: any): boolean {
  return isTenantOwner(req?.user, getRequestTenantID(req))
}

/**
 * Modul aktif tenant adalah keputusan superadmin. Helper ini dipakai access
 * control layer untuk menolak REST/GraphQL/local API ke layanan yang belum
 * diaktifkan, walaupun role layanan pengguna sudah terisi.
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
