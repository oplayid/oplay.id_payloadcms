import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type Access, type CollectionConfig, type Where } from 'payload'

import {
  GRANTABLE_SERVICE_MODULES,
  SERVICE_MODULE_LABELS,
  SERVICE_ROLE_VALUES,
  canAssignServiceGrant,
  canManageTenant,
  effectiveTenantRole,
  getEntryBranchIDs,
  getEntryTenantID,
  getTenantAccessEntries,
  isRequestTenantManager,
  isSuperAdmin,
  type GrantableServiceModule,
} from '@/access/legal/roles'
import { fieldLabel } from '@/lib/legal/dashboard'
import { writeAuditLog } from '@/lib/platform/audit'
import { relationID } from '@/lib/platform/ids'
import { syncMembershipsToUser } from '@/lib/platform/membershipMirror'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'

const grantReadWhere = (user: any): true | false | Where => {
  if (!user) return false
  if (isSuperAdmin(user)) return true

  const clauses: Where[] = [{ user: { equals: user.id } }]
  for (const entry of getTenantAccessEntries(user)) {
    const tenantID = getEntryTenantID(entry)
    if (!tenantID) continue
    const role = effectiveTenantRole(entry)
    if (role === 'owner') {
      clauses.push({ tenant: { equals: tenantID } })
      continue
    }
    if (role === 'branch_manager' || role === 'manager') {
      const branchIDs = getEntryBranchIDs(entry)
      clauses.push({
        and: [
          { tenant: { equals: tenantID } },
          ...(branchIDs.length > 0 ? [{ branch: { in: branchIDs } } as Where] : []),
        ],
      })
    }
  }
  return { or: clauses }
}

const canManageGrant: Access = async ({ req, id }) => {
  if (!req.user) return false
  if (isSuperAdmin(req.user)) return impersonationAllowsControlPlane(req.user)
  if (!id) return isRequestTenantManager(req)

  const doc = await req.payload.findByID({
    collection: 'service-grants',
    id: String(id),
    depth: 0,
    overrideAccess: true,
    req,
  })
  const tenantID = relationID(doc.tenant)
  if (!tenantID) return false
  return canManageTenant(req.user, tenantID, relationID(doc.branch))
}

export const ServiceGrants: CollectionConfig = {
  slug: 'service-grants',
  labels: { singular: 'Grant Layanan', plural: 'Grant Layanan' },
  admin: {
    group: adminGroupLabel('platform'),
    useAsTitle: 'role',
    defaultColumns: ['user', 'tenant', 'module', 'role', 'scope'],
    description:
      'Satu peran aktif per layanan per ruang kerja. Sinkron otomatis ke users.tenants[].',
  },
  access: {
    read: ({ req }) => grantReadWhere(req.user),
    create: ({ req }) =>
      Boolean(req.user) &&
      (isSuperAdmin(req.user)
        ? impersonationAllowsControlPlane(req.user)
        : isRequestTenantManager(req)),
    update: canManageGrant,
    delete: canManageGrant,
  },
  indexes: [
    { fields: ['tenant', 'user', 'module'], unique: true },
    { fields: ['tenant', 'module', 'branch'] },
  ],
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, operation, req }) => {
        if (!data) return data
        if (req.context?.skipGrantValidation === true) return data

        const next = { ...(data as Record<string, unknown>) }
        const tenantID = relationID(next.tenant ?? (originalDoc as Record<string, unknown>)?.tenant)
        const userID = relationID(next.user ?? (originalDoc as Record<string, unknown>)?.user)
        if (!tenantID) throw new APIError('Ruang kerja wajib dipilih.', 400)
        if (!userID) throw new APIError('Pengguna wajib dipilih.', 400)
        next.tenant = tenantID
        next.user = userID

        const serviceKey = String(
          next.module ?? (originalDoc as Record<string, unknown>)?.module ?? '',
        ) as GrantableServiceModule
        if (!(GRANTABLE_SERVICE_MODULES as readonly string[]).includes(serviceKey)) {
          throw new APIError('Layanan tidak dikenal.', 400)
        }
        next.module = serviceKey

        const branchID = relationID(next.branch ?? (originalDoc as Record<string, unknown>)?.branch)
        if (branchID) next.branch = branchID
        else delete next.branch

        if (next.role !== 'none' && !(SERVICE_ROLE_VALUES[serviceKey] as readonly unknown[]).includes(next.role)) {
          throw new APIError('Peran layanan tidak dikenal.', 400)
        }

        if (!req.user) throw new APIError('Sesi pengguna tidak ditemukan.', 401)

        const tenant = await req.payload.findByID({
          collection: 'tenants',
          id: tenantID,
          depth: 0,
          overrideAccess: true,
          req,
        })

        const result = canAssignServiceGrant(req.user, {
          tenantID,
          module: serviceKey,
          role: next.role,
          scope: next.scope ?? 'tenant',
          branchID,
          tenantInfo: tenant as never,
        }, req.locale)
        if (!result.ok) throw new APIError(result.error, 403)
        next.scope = next.scope ?? 'tenant'

        if (next.role !== 'none' && branchID) {
          const branch = await req.payload.findByID({
            collection: 'branches',
            id: branchID,
            depth: 0,
            overrideAccess: true,
            req,
          })
          if (relationID(branch.tenant) !== tenantID) {
            throw new APIError('Cabang tidak milik ruang kerja yang dipilih.', 400)
          }
        }

        const membership = await req.payload.find({
          collection: 'tenant-memberships',
          where: {
            and: [
              { user: { equals: userID } },
              { tenant: { equals: tenantID } },
              { status: { equals: 'active' } },
            ],
          } as never,
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (membership.docs.length === 0) {
          throw new APIError('Pengguna belum menjadi anggota aktif ruang kerja ini.', 400)
        }
        if (!next.membership) next.membership = String(membership.docs[0].id)

        const duplicate = await req.payload.find({
          collection: 'service-grants',
          where: {
            and: [
              { tenant: { equals: tenantID } },
              { user: { equals: userID } },
              { module: { equals: serviceKey } },
              ...(operation === 'update' && originalDoc?.id
                ? [{ id: { not_equals: String(originalDoc.id) } } as Where]
                : []),
            ],
          } as never,
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })
        if (duplicate.docs.length > 0) {
          throw new APIError(
            'Peran untuk layanan ini sudah diberikan pada ruang kerja tersebut.',
            400,
          )
        }

        if (operation === 'create' && !next.assignedBy) {
          next.assignedBy = relationID(req.user.id) ?? undefined
        }
        next.status = next.status ?? 'active'
        return next
      },
    ],
    afterChange: [
      async ({ doc, operation, previousDoc, req }) => {
        const userID = relationID(doc.user)
        if (!userID) return

        if (req.context?.skipAuditLog !== true) {
          await writeAuditLog({
            action: operation === 'create' ? 'grant.create' : 'grant.update',
            tenant: doc.tenant,
            targetCollection: 'service-grants',
            targetID: doc.id,
            before: previousDoc,
            after: doc,
            req,
          })
        }

        if (req.context?.skipMirrorSync !== true) {
          await syncMembershipsToUser({ userID, req })
        }
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        const userID = relationID(doc.user)
        if (req.context?.skipAuditLog !== true) {
          await writeAuditLog({
            action: 'grant.delete',
            tenant: doc.tenant,
            targetCollection: 'service-grants',
            targetID: doc.id,
            before: doc,
            req,
          })
        }
        if (!userID || req.context?.skipMirrorSync === true) return
        await syncMembershipsToUser({ userID, req })
      },
    ],
  },
  fields: [
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    {
      name: 'tenant',
      type: 'relationship',
      relationTo: 'tenants',
      required: true,
      index: true,
    },
    {
      name: 'membership',
      type: 'relationship',
      relationTo: 'tenant-memberships',
      required: true,
    },
    {
      name: 'module',
      type: 'select',
      required: true,
      options: GRANTABLE_SERVICE_MODULES.map((value) => ({
        label: SERVICE_MODULE_LABELS[value],
        value,
      })),
    },
    {
      name: 'role',
      type: 'select',
      required: true,
      options: Object.values(SERVICE_ROLE_VALUES)
        .flatMap((values) => [...values])
        .filter((value, index, all) => all.indexOf(value) === index)
        .map((value) => ({
          label: fieldLabel(value),
          value,
        })),
    },
    {
      name: 'scope',
      type: 'select',
      required: true,
      defaultValue: 'tenant',
      options: [
        { label: 'Seluruh ruang kerja', value: 'tenant' },
        { label: 'Cabang tertentu', value: 'branch' },
      ],
    },
    {
      name: 'branch',
      type: 'relationship',
      relationTo: 'branches',
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Aktif', value: 'active' },
        { label: 'Nonaktif', value: 'inactive' },
      ],
    },
    {
      name: 'assignedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: { readOnly: true },
    },
  ],
  timestamps: true,
}
