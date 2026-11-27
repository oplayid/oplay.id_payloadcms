// src/collections/shared/Users.ts
import {
  APIError,
  type CollectionConfig,
  type FieldAccess,
  type PayloadRequest,
  type Where,
} from 'payload'
import { isSuperAdmin, superAdminFieldOnly } from '@/access'
import { writeAuditLog } from '@/lib/platform/audit'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import { applyImpersonationToUser } from '@/lib/platform/impersonation'
import { syncUserToMemberships } from '@/lib/platform/membershipMirror'
import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  SERVICE_BRANCH_FIELDS,
  SERVICE_MODULES,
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
  isSuperAdmin as isPlatformSuperAdmin,
  isTenantOwner,
  normalizeLegalOrganizationType,
  type ServiceModule,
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
    label: value === 'none' ? 'Tanpa akses' : value.replace(/_/g, ' '),
    value,
  }))

/** Role layanan lama kini hanya bisa ditulis superadmin (fallback migrasi). */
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

const SERVICE_MODULE_LABELS: Record<ServiceModule, string> = {
  'web-builder': 'Web Builder',
  'legal-cases': 'Legal Management',
  'ecommerce-catalog': 'E-Commerce',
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
      throw new APIError('Tenant pada keanggotaan tidak ditemukan.', 400)
    }

    const tenantRole = effectiveTenantRole(row as never)
    const isManagerRow = tenantRole === 'owner' || tenantRole === 'branch_manager'
    if (tenantRole === 'branch_manager' && !info.hasMultipleBranches && actor) {
      throw new APIError(
        'Manager cabang hanya dapat ditetapkan pada tenant yang memiliki banyak cabang.',
        400,
      )
    }

    const legalRole = row.legalServiceRole
    const hasLegalRole = typeof legalRole === 'string' && legalRole !== 'none'
    if (info.activeModules.includes('legal-cases') && !info.organizationType &&
      (isManagerRow || hasLegalRole)) {
      throw new APIError(
        'Pilih kategori organisasi Legal (Firma Hukum atau LBH/OBH) pada tenant terlebih dahulu.',
        400,
      )
    }

    for (const serviceKey of SERVICE_MODULES) {
      const role = row[SERVICE_ROLE_FIELDS[serviceKey]]
      if (role === null || role === undefined || role === '' || role === 'none') continue

      if (isManagerRow) {
        throw new APIError(
          'Role layanan sudah otomatis melekat pada manager; jangan ditulis ulang pada baris keanggotaan.',
          400,
        )
      }
      if (!info.activeModules.includes(serviceKey)) {
        throw new APIError(
          `Modul ${SERVICE_MODULE_LABELS[serviceKey]} belum diaktifkan superadmin pada tenant ini.`,
          400,
        )
      }
      if (!isManagerAssignableServiceRole(serviceKey, role)) {
        throw new APIError(
          `Role "${String(role)}" adalah padanan manager dan tidak dapat diberikan sebagai role staf.`,
          400,
        )
      }

      if (serviceKey === 'legal-cases') {
        if (!info.organizationType) {
          throw new APIError(
            'Pilih kategori organisasi Legal (Firma Hukum atau LBH/OBH) pada tenant terlebih dahulu.',
            400,
          )
        }
        if (!isLegalRoleForOrganization(role, info.organizationType)) {
          throw new APIError(
            `Role "${String(role)}" tidak tersedia untuk kategori organisasi Legal ini.`,
            400,
          )
        }
      }

      const key = `${tenantID}:${serviceKey}`
      if (seenServiceAssignments.has(key)) {
        throw new APIError(
          `Role ${SERVICE_MODULE_LABELS[serviceKey]} hanya boleh ditetapkan sekali per tenant.`,
          400,
        )
      }
      seenServiceAssignments.add(key)

      const scope = row[SERVICE_SCOPE_FIELDS[serviceKey]]
      if (!actor || actorIsSuperAdmin || isTenantOwner(actor, tenantID)) {
        if (scope === 'branch') {
          throw new APIError('Manager utama hanya dapat memberikan akses seluruh cabang.', 400)
        }
        continue
      }
      const actorBranches = getManagerBranchIDs(actor, tenantID)

      if (scope !== 'branch') {
        throw new APIError('Manager cabang hanya dapat memberikan akses pada cabangnya.', 400)
      }
      const serviceBranch = tenantBranchIDFromEntry(row, serviceKey)
      if (!serviceBranch || !actorBranches.includes(serviceBranch)) {
        throw new APIError('Cabang akses layanan harus berada di bawah wewenang manager cabang.', 400)
      }
    }
  }
}

function tenantBranchIDFromEntry(row: Record<string, unknown>, serviceKey: ServiceModule): string | null {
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
    group: 'Web Builder',
    useAsTitle: 'email',
    defaultColumns: ['email', 'role', 'tenants', 'updatedAt'],
  },
  auth: true,
  access: {
    // Panel admin Payload bukan antarmuka input untuk pengguna biasa. Semua
    // CRUD dilakukan di dashboard layanan; /admin hanya backend superadmin.
    admin: ({ req }) => isSuperAdmin(req.user),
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
            throw new APIError('Email tidak dapat diubah sendiri. Hubungi superadmin.', 403)
          }
        }

        if (!isSuperAdmin(req.user)) {
          if (data?.role === 'superadmin') {
            throw new APIError('Hanya superadmin platform yang dapat menetapkan role superadmin.', 403)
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
                'Anda hanya dapat menambahkan anggota ke tenant yang Anda kelola.',
                403,
              )
            }

            // Manager tidak boleh menghapus keanggotaan tenant yang tidak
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
                throw new APIError('Keanggotaan tenant yang Anda kelola tidak dapat dihapus.', 403)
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

        await syncUserToMemberships({
          userID: String(doc.id),
          entries,
          req,
          context,
        })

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
      label: 'Nama',
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      defaultValue: 'member',
      saveToJWT: true,
      options: [
        { label: 'Member', value: 'member' },
        { label: 'Superadmin', value: 'superadmin' },
        { label: 'Client', value: 'client' },
      ],
      access: {
        create: roleWriteAccess,
        update: roleWriteAccess,
        read: roleReadAccess,
      },
      admin: {
        position: 'sidebar',
        description:
          'Identitas platform. Superadmin berlaku global; role tenant dan role layanan ada di Keanggotaan Tenant.',
      },
    },
    // Field lama tetap ada sebagai fallback migrasi, tetapi disembunyikan dan
    // hanya bisa ditulis superadmin. Sumber kebenaran baru ada di `tenants[]`
    // row fields yang di-inject plugin multi-tenant.
    ...(['web-builder', 'legal-cases', 'ecommerce-catalog'] as ServiceModule[]).map((module) => ({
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
    { name: 'phoneNumber', type: 'text', label: 'No. Telepon' },
    {
      name: 'clientProfile',
      type: 'relationship',
      relationTo: 'contacts',
      saveToJWT: true,
      admin: {
        condition: (data) => data?.role === 'client',
        description: 'Link ke data kontak klien (untuk role Client).',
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
      label: 'Akun dikelola SSO',
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Dikelola otomatis oleh alur SSO. Jangan diubah manual.',
      },
      access: {
        update: superAdminFieldOnly,
      },
    },
  ],
}
