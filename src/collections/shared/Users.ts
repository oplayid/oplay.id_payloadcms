// src/collections/shared/Users.ts
import { adminGroupLabel } from '@/i18n/adminGroups'
import { localizedLabel, translate } from '@/i18n/messages'
import {
  APIError,
  type CollectionConfig,
  type FieldAccess,
  type PayloadRequest,
  type Where,
} from 'payload'
import { isSuperAdmin, superAdminFieldOnly } from '@/access'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { writeAuditLog } from '@/lib/platform/audit'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import { applyImpersonationToUser } from '@/lib/platform/impersonation'
import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  GRANTABLE_SERVICE_MODULES,
  SERVICE_BRANCH_FIELDS,
  SERVICE_ROLE_FIELDS,
  SERVICE_ROLE_VALUES,
  SERVICE_SCOPE_FIELDS,
  canAssignTenantAccess,
  canManageTenant,
  canManageUser,
  effectiveTenantRole,
  getEntryBranchID,
  getEntryTenantID,
  getManagerBranchIDs,
  getRequestBranchID,
  getRequestTenantID,
  getTenantAccessEntries,
  hasRequestServiceRole,
  isLegalRoleForOrganization,
  isManagerAssignableServiceRole,
  isRequestTenantManager,
  serviceModuleLabel,
  isSuperAdmin as isPlatformSuperAdmin,
  isTenantOwner,
  normalizeLegalOrganizationType,
  type GrantableServiceModule,
} from '@/access/legal/roles'

const canSuperadminManageAccounts = (req: PayloadRequest): boolean =>
  isSuperAdmin(req.user) && impersonationAllowsControlPlane(req.user)

const superAdminOrTenantManager: FieldAccess = ({ req }) =>
  Boolean(req.user) &&
  (canSuperadminManageAccounts(req) ||
    (!isSuperAdmin(req.user) && isRequestTenantManager(req)))

const roleWriteAccess: FieldAccess = ({ req }) => canSuperadminManageAccounts(req)

/**
 * Identitas platform hanya dibaca superadmin, pengelola tenant, atau pemilik
 * dokumen sendiri. Anggota biasa tidak perlu melihat `role` lintas akun.
 */
const roleReadAccess: FieldAccess = ({ req, id, doc }) => {
  const user = req.user
  if (!user) return false
  if (
    isPlatformSuperAdmin(user) ||
    canManageUser(
      user,
      doc ?? {},
      getRequestTenantID(req),
      getRequestBranchID(req),
    )
  ) {
    return true
  }
  const targetId = id ?? (doc as { id?: unknown } | undefined)?.id
  return targetId !== undefined && targetId !== null && String(targetId) === String(user.id)
}

const serviceRoleOptions = (values: readonly string[]) =>
  values.map((value) => ({
    label: localizedFieldLabel(value),
    value,
  }))

/** Peran layanan lama kini hanya bisa ditulis pengelola platform (cadangan migrasi). */
const legacyServiceRoleWrite: FieldAccess = ({ req }) => isSuperAdmin(req.user)

const rateFieldAccess: FieldAccess = ({ req }) =>
  hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES, ...LEGAL_FINANCE_ROLES)

function tenantIDFromEntry(entry: unknown): string | null {
  if (!entry || typeof entry !== 'object') return null
  const tenant = (entry as { tenant?: unknown }).tenant
  if (tenant && typeof tenant === 'object') {
    const id = (tenant as { id?: unknown }).id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return tenant === null || tenant === undefined || tenant === '' ? null : String(tenant)
}

type TenantAssignmentInfo = {
  organizationType: ReturnType<typeof normalizeLegalOrganizationType>
  activeModules: string[]
  hasMultipleBranches: boolean
}

/**
 * Validasi akhir penulisan `users.tenants[]`. Memakai data tenant dari database,
 * bukan form klien, sehingga hierarki actor tidak bisa disiasati lewat REST,
 * GraphQL, Local API, atau MCP.
 */
async function validateTenantAssignments({
  entries,
  req,
}: {
  entries: unknown[]
  req: PayloadRequest
}): Promise<void> {
  const tenantIDs = [
    ...new Set(entries.map(tenantIDFromEntry).filter((id): id is string => Boolean(id))),
  ]
  if (tenantIDs.length === 0) return

  const tenants = await req.payload.find({
    collection: 'tenants',
    where: { id: { in: tenantIDs } } as never,
    limit: tenantIDs.length,
    depth: 0,
    overrideAccess: true,
    req,
  })

  const byID = new Map<string, TenantAssignmentInfo>()
  for (const tenant of tenants.docs as unknown as Array<Record<string, unknown>>) {
    const id = tenant.id
    if (!id) continue
    const modules = tenant.enabledModules
    const activeModules = Array.isArray(modules)
      ? modules.map(String)
      : typeof modules === 'string'
        ? [modules]
        : []
    byID.set(String(id), {
      organizationType: normalizeLegalOrganizationType(tenant.legalOrganizationType),
      activeModules,
      hasMultipleBranches: tenant.hasMultipleBranches === true,
    })
  }

  const actor = req.user
  const actorIsSuperAdmin = isPlatformSuperAdmin(actor)
  const seenServiceAssignments = new Set<string>()

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const tenantID = tenantIDFromEntry(row)
    if (!tenantID) continue

    const info = byID.get(tenantID)
    if (!info) {
      throw new APIError(translate(req.locale, 'errors.dashboard.workspaceUnavailable'), 400)
    }

    const tenantRole = effectiveTenantRole(row as never)
    const isManagerRow = tenantRole === 'owner' || tenantRole === 'branch_manager'
    if (tenantRole === 'branch_manager' && !info.hasMultipleBranches && actor) {
      throw new APIError(
        'Pengelola cabang hanya dapat ditetapkan pada ruang kerja yang memiliki banyak cabang.',
        400,
      )
    }

    const legalRole = row.legalServiceRole
    const hasLegalRole = typeof legalRole === 'string' && legalRole !== 'none'
    if (info.activeModules.includes('legal-cases') && !info.organizationType &&
      (isManagerRow || hasLegalRole)) {
      throw new APIError(
        'Pilih kategori organisasi hukum (Firma Hukum atau LBH/OBH) pada ruang kerja terlebih dahulu.',
        400,
      )
    }

    for (const serviceKey of GRANTABLE_SERVICE_MODULES) {
      const role = row[SERVICE_ROLE_FIELDS[serviceKey]]
      if (role === null || role === undefined || role === '' || role === 'none') continue

      if (isManagerRow) {
        throw new APIError(
          'Peran layanan sudah otomatis melekat pada pengelola; jangan ditulis ulang pada baris keanggotaan.',
          400,
        )
      }
      if (!info.activeModules.includes(serviceKey)) {
        throw new APIError(
          `${serviceModuleLabel(serviceKey, req.locale)} — ${translate(req.locale, 'errors.dashboard.moduleInactive')}`,
          400,
        )
      }
      if (!isManagerAssignableServiceRole(serviceKey, role)) {
        throw new APIError(
          `Peran "${String(role)}" adalah padanan pengelola dan tidak dapat diberikan sebagai peran staf.`,
          400,
        )
      }

      if (serviceKey === 'legal-cases') {
        if (!info.organizationType) {
          throw new APIError(
            'Pilih kategori organisasi hukum (Firma Hukum atau LBH/OBH) pada ruang kerja terlebih dahulu.',
            400,
          )
        }
        if (!isLegalRoleForOrganization(role, info.organizationType)) {
          throw new APIError(
            translate(req.locale, 'errors.roleUnavailableForService', { role: String(role) }),
            400,
          )
        }
      }

      const key = `${tenantID}:${serviceKey}`
      if (seenServiceAssignments.has(key)) {
        throw new APIError(
          `Peran ${serviceModuleLabel(serviceKey, req.locale)} hanya boleh ditetapkan sekali per ruang kerja.`,
          400,
        )
      }
      seenServiceAssignments.add(key)

      const scope = row[SERVICE_SCOPE_FIELDS[serviceKey]]
      if (!actor || actorIsSuperAdmin || isTenantOwner(actor, tenantID)) {
        if (scope === 'branch') {
          throw new APIError(translate(req.locale, 'errors.tenantScopeWithBranch'), 400)
        }
        continue
      }
      const actorBranches = getManagerBranchIDs(actor, tenantID)

      if (scope !== 'branch') {
        throw new APIError(translate(req.locale, 'errors.branchOutsideManagerScope'), 400)
      }
      const serviceBranch = tenantBranchIDFromEntry(row, serviceKey)
      if (!serviceBranch || !actorBranches.includes(serviceBranch)) {
        throw new APIError(translate(req.locale, 'errors.branchOutsideManagerScope'), 400)
      }
    }
  }
}

function tenantBranchIDFromEntry(
  row: Record<string, unknown>,
  serviceKey: GrantableServiceModule,
): string | null {
  const value = row[SERVICE_BRANCH_FIELDS[serviceKey]]
  if (value && typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return value === null || value === undefined || value === '' ? null : String(value)
}

/**
 * Pembacaan daftar pengguna mengikuti hierarki:
 * superadmin semua, owner seluruh tenant, branch_manager hanya cabangnya,
 * service role hanya akunnya sendiri.
 */
function userReadWhere(user: any): true | false | Where {
  if (!user) return false
  // Akun adalah control plane. Sesi impersonasi scoped tidak boleh membaca
  // daftar pengguna, termasuk saat pemiliknya adalah superadmin.
  if (isPlatformSuperAdmin(user) && !impersonationAllowsControlPlane(user)) return false
  if (isPlatformSuperAdmin(user)) return true

  const clauses: Where[] = [{ id: { equals: user.id } }]
  for (const entry of getTenantAccessEntries(user)) {
    const tenantID = getEntryTenantID(entry)
    if (!tenantID) continue

    const role = entry.tenantRole ?? entry.role
    if (role === 'owner') {
      clauses.push({ 'tenants.tenant': { equals: tenantID } })
      continue
    }
    if (role === 'branch_manager' || role === 'manager') {
      const branchID = getEntryBranchID(entry)
      clauses.push({
        and: [
          { 'tenants.tenant': { equals: tenantID } },
          ...(branchID ? [{ 'tenants.branch': { equals: branchID } } as Where] : []),
        ],
      })
    }
  }

  return clauses.length === 1 ? clauses[0] : { or: clauses }
}

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    group: adminGroupLabel('webBuilder'),
    useAsTitle: 'email',
    defaultColumns: ['email', 'role', 'tenants', 'updatedAt'],
  },
  auth: true,
  access: {
    // Panel admin Payload bukan antarmuka input untuk pengguna biasa. Semua
    // operasi tambah, baca, ubah, dan hapus dilakukan di dasbor layanan; /admin hanya untuk pengelola platform.
    admin: ({ req }) => canSuperadminManageAccounts(req),
    read: ({ req }) => userReadWhere(req.user),
    create: ({ req }) =>
      Boolean(req.user) &&
      (canSuperadminManageAccounts(req) || (!isSuperAdmin(req.user) && isRequestTenantManager(req))),
    delete: async ({ req, id }) => {
      if (!req.user || !id) return false
      if (isSuperAdmin(req.user)) return canSuperadminManageAccounts(req)

      const target = await req.payload.findByID({
        collection: 'users',
        id,
        depth: 0,
        overrideAccess: true,
        req,
      })
      return canManageUser(
        req.user,
        target,
        getRequestTenantID(req),
        getRequestBranchID(req),
      )
    },
    update: async ({ req, id }) => {
      if (!req.user) return false
      if (isSuperAdmin(req.user)) return canSuperadminManageAccounts(req)
      if (id !== undefined && id !== null && String(id) === String(req.user.id)) return true
      if (!id) return false

      const target = await req.payload.findByID({
        collection: 'users',
        id,
        depth: 0,
        overrideAccess: true,
        req,
      })
      return canManageUser(
        req.user,
        target,
        getRequestTenantID(req),
        getRequestBranchID(req),
      )
    },
  },
  hooks: {
    afterRead: [
      async ({ doc, req }) => applyImpersonationToUser(doc as any, req),
    ],
    beforeChange: [
      async ({ data, originalDoc, operation, req, context }: { data: any; originalDoc?: any; operation: string; req: PayloadRequest; context?: Record<string, unknown> }) => {
        if (!req.user) return data

        if (operation === 'update' && !isSuperAdmin(req.user)) {
          const nextEmail =
            typeof data?.email === 'string' ? data.email.trim().toLowerCase() : null
          const previousEmail =
            typeof originalDoc?.email === 'string' ? originalDoc.email.toLowerCase() : null
          if (nextEmail && previousEmail && nextEmail !== previousEmail) {
            throw new APIError(
              'Alamat surat elektronik tidak dapat diubah sendiri. Hubungi pengelola platform.',
              403,
            )
          }
        }

        if (!isSuperAdmin(req.user)) {
          if (data?.role === 'superadmin') {
            throw new APIError(
              'Hanya pengelola platform yang dapat menetapkan peran pengelola platform.',
              403,
            )
          }

          if (Array.isArray(data?.tenants)) {
            if (
              !canAssignTenantAccess(
                req.user,
                data.tenants,
                getRequestTenantID(req),
                getRequestBranchID(req),
              )
            ) {
              throw new APIError(
                'Anda hanya dapat menambahkan anggota ke ruang kerja yang Anda kelola.',
                403,
              )
            }

            // Pengelola tidak boleh menghapus keanggotaan ruang kerja yang tidak
            // berada di bawah wewenangnya.
            const originalTenants = new Set(
              getTenantAccessEntries(originalDoc)
                .map((entry) => tenantIDFromEntry(entry))
                .filter((value): value is string => Boolean(value)),
            )
            const nextTenants = new Set(
              data.tenants
                .map((entry: unknown) => tenantIDFromEntry(entry))
                .filter((value: string | null): value is string => Boolean(value)),
            )
            for (const tenantID of originalTenants) {
              if (
                canManageTenant(
                  req.user,
                  tenantID,
                  getRequestBranchID(req),
                ) &&
                !nextTenants.has(tenantID)
              ) {
                throw new APIError(
                'Keanggotaan ruang kerja yang Anda kelola tidak dapat dihapus.',
                403,
              )
              }
            }
          }
        }

        if (
          Array.isArray(data?.tenants) &&
          context?.skipTenantAssignmentValidation !== true
        ) {
          await validateTenantAssignments({ entries: data.tenants, req })
        }

        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req, context }) => {
        if (!req.user || context?.skipMembershipSync === true) return
        const entries = Array.isArray(doc.tenants) ? doc.tenants : []

        if (
          context?.skipAuditLog !== true &&
          JSON.stringify(previousDoc?.tenants ?? []) !== JSON.stringify(entries)
        ) {
          await writeAuditLog({
            action: 'user.tenants.sync',
            tenant: getRequestTenantID(req),
            targetCollection: 'users',
            targetID: doc.id,
            before: previousDoc?.tenants ?? [],
            after: entries,
            req,
          })
        }
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      label: localizedFieldLabel('name'),
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'member',
      saveToJWT: true,
      options: [
        { label: localizedFieldLabel('member'), value: 'member' },
        { label: localizedFieldLabel('superadmin'), value: 'superadmin' },
        { label: localizedFieldLabel('client'), value: 'client' },
      ],
      access: {
        create: roleWriteAccess,
        update: roleWriteAccess,
        read: roleReadAccess,
      },
      admin: {
        position: 'sidebar',
        description:
          'Identitas platform. Pengelola platform berlaku global; peran ruang kerja dan peran layanan ada di keanggotaan ruang kerja.',
      },
    },
    // Kolom lama tetap ada sebagai cadangan migrasi, tetapi disembunyikan dan
    // hanya bisa ditulis pengelola platform. Sumber kebenaran baru ada pada
    // kolom baris `tenants[]` yang disuntikkan oleh plugin multi-tenant.
    // Web Builder/E-Commerce tidak punya role staf; akses keduanya turunan
    // dari `tenantRole`, sehingga hanya field Legal yang tersisa.
    ...GRANTABLE_SERVICE_MODULES.map((module) => ({
      name: SERVICE_ROLE_FIELDS[module],
      type: 'select' as const,
      options: serviceRoleOptions(SERVICE_ROLE_VALUES[module]),
      saveToJWT: true,
      access: {
        create: legacyServiceRoleWrite,
        update: legacyServiceRoleWrite,
        read: roleReadAccess,
      },
      admin: {
        hidden: true,
      },
    })),
    {
      name: 'hourlyRate',
      type: 'number',
      defaultValue: 0,
      access: {
        create: rateFieldAccess,
        read: rateFieldAccess,
        update: rateFieldAccess,
      },
    },
    { name: 'phoneNumber', type: 'text', label: localizedFieldLabel('phoneNumber') },
    {
      name: 'clientProfile',
      type: 'relationship',
      relationTo: 'contacts',
      saveToJWT: true,
      admin: {
        condition: (data) => data?.role === 'client',
        description: localizedLabel('admin.fields.contactLink.description'),
      },
      access: {
        create: superAdminOrTenantManager,
        update: superAdminOrTenantManager,
      },
    },
    {
      name: 'ssoManaged',
      type: 'checkbox',
      defaultValue: false,
      label: localizedLabel('admin.fields.ssoManaged.label'),
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: localizedLabel('admin.fields.ssoManaged.description'),
      },
      access: {
        update: superAdminFieldOnly,
      },
    },
  ],
}
