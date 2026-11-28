import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type Access, type CollectionConfig, type Where } from 'payload'

import {
  canAssignMembershipRole,
  canManageTenant,
  effectiveTenantRole,
  getEntryBranchIDs,
  getEntryTenantID,
  getTenantAccessEntries,
  isRequestTenantManager,
  isSuperAdmin,
} from '@/access/legal/roles'
import { writeAuditLog } from '@/lib/platform/audit'
import { relationID } from '@/lib/platform/ids'
import { getTenantLimit } from '@/lib/platform/entitlements'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import { syncMembershipsToUser } from '@/lib/platform/membershipMirror'

const membershipReadWhere = (user: any): true | false | Where => {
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

const canManageMembership: Access = async ({ req, id }) => {
  if (!req.user) return false
  if (isSuperAdmin(req.user)) return impersonationAllowsControlPlane(req.user)
  if (!id) return isRequestTenantManager(req)

  const doc = await req.payload.findByID({
    collection: 'tenant-memberships',
    id: String(id),
    depth: 0,
    overrideAccess: true,
    req,
  })
  const tenantID = relationID(doc.tenant)
  if (!tenantID) return false
  return canManageTenant(req.user, tenantID, relationID(doc.branch))
}

export const TenantMemberships: CollectionConfig = {
  slug: 'tenant-memberships',
  labels: { singular: 'Keanggotaan Tenant', plural: 'Keanggotaan Tenant' },
  admin: {
    group: adminGroupLabel('platform'),
    useAsTitle: 'tenantRole',
    defaultColumns: ['user', 'tenant', 'tenantRole', 'branch', 'status'],
    description:
      'Sumber kebenaran keanggotaan dan wewenang ruang kerja. Sinkron otomatis ke users.tenants[].',
  },
  access: {
    read: ({ req }) => membershipReadWhere(req.user),
    create: ({ req }) =>
      Boolean(req.user) &&
      (isSuperAdmin(req.user)
        ? impersonationAllowsControlPlane(req.user)
        : isRequestTenantManager(req)),
    update: canManageMembership,
    delete: canManageMembership,
  },
  indexes: [
    { fields: ['tenant', 'tenantRole'] },
    { fields: ['tenant', 'branch'] },
  ],
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, operation, req }) => {
        if (!data) return data
        if (req.context?.skipMembershipValidation === true) return data

        const next = { ...(data as Record<string, unknown>) }
        const tenantID = relationID(next.tenant ?? (originalDoc as Record<string, unknown>)?.tenant)
        if (!tenantID) throw new APIError('Ruang kerja wajib dipilih.', 400)
        next.tenant = tenantID

        const branchID = relationID(next.branch ?? (originalDoc as Record<string, unknown>)?.branch)
        if (branchID) next.branch = branchID
        else delete next.branch

        if (!req.user) throw new APIError('Sesi pengguna tidak ditemukan.', 401)

        const tenant = await req.payload.findByID({
          collection: 'tenants',
          id: tenantID,
          depth: 0,
          overrideAccess: true,
          req,
        })

        if (!canAssignMembershipRole(req.user, { tenantID, tenantRole: next.tenantRole, branchID, tenantInfo: tenant as never })) {
          throw new APIError('Peran ruang kerja tidak sesuai hierarki wewenang.', 403)
        }

        if (branchID) {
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

        if (operation === 'create') {
          const maxUsers = getTenantLimit(tenant, 'maxUsers')
          if (maxUsers > 0) {
            const count = await req.payload.count({
              collection: 'tenant-memberships',
              where: { and: [{ tenant: { equals: tenantID } }, { status: { equals: 'active' } }] } as never,
              overrideAccess: true,
              req,
            })
            if (count.totalDocs >= maxUsers) {
              throw new APIError('Kuota anggota ruang kerja sudah habis.', 400)
            }
          }
          if (!next.assignedBy) next.assignedBy = relationID(req.user.id) ?? undefined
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
            action: operation === 'create' ? 'membership.create' : 'membership.update',
            tenant: doc.tenant,
            targetCollection: 'tenant-memberships',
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
            action: 'membership.delete',
            tenant: doc.tenant,
            targetCollection: 'tenant-memberships',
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
      name: 'tenantRole',
      type: 'select',
      required: true,
      defaultValue: 'member',
      options: [
        { label: 'Pengelola utama', value: 'owner' },
        { label: 'Pengelola cabang', value: 'branch_manager' },
        { label: 'Anggota', value: 'member' },
      ],
    },
    {
      name: 'branch',
      type: 'relationship',
      relationTo: 'branches',
      admin: {
        description: 'Wajib untuk pengelola cabang; opsional untuk anggota.',
      },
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
