import { adminGroupLabel } from '@/i18n/adminGroups'
import { randomUUID } from 'node:crypto'
import { APIError, type CollectionConfig } from 'payload'
import { isSuperAdmin, superAdminOnly } from '@/access'
import { SERVICE_MODULE_LABELS, SERVICE_MODULES } from '@/access/legal/roles'
import { writeAuditLog } from '@/lib/platform/audit'
import { relationID } from '@/lib/platform/ids'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'

const IMPERSONATION_SCOPES = ['platform', ...SERVICE_MODULES] as const
const MAX_LIFETIME_MS = 24 * 60 * 60 * 1000

export const ImpersonationSessions: CollectionConfig = {
  slug: 'impersonation-sessions',
  labels: {
    singular: 'Sesi Impersonasi',
    plural: 'Sesi Impersonasi',
  },
  admin: {
    group: adminGroupLabel('platform'),
    useAsTitle: 'tenant',
    defaultColumns: ['actor', 'tenant', 'status', 'expiresAt'],
    description:
      'Akses bantuan pengelola platform ke ruang kerja tertentu. Setiap sesi tercatat di log audit dan kedaluwarsa otomatis.',
  },
  access: {
    // Daftar sesi akses sementara termasuk control plane. Sesi scoped tidak
    // boleh melihatnya; hanya superadmin di luar impersonasi terbatas.
    read: superAdminOnly,
    create: ({ req }) => isSuperAdmin(req.user) && impersonationAllowsControlPlane(req.user),
    update: async ({ req, id }) => {
      if (!isSuperAdmin(req.user)) return false
      if (!impersonationAllowsControlPlane(req.user)) return false
      if (!id) return true
      const doc = await req.payload.findByID({
        collection: 'impersonation-sessions' as never,
        id: String(id),
        depth: 0,
        overrideAccess: true,
        req,
      })
      return relationID((doc as Record<string, unknown> | null)?.actor) === relationID(req.user?.id)
    },
    delete: () => false,
  },
  hooks: {
    beforeValidate: [
      async ({ data, operation, req }) => {
        if (!data) return data
        const next = { ...(data as Record<string, unknown>) }

        if (operation === 'create' && !next.token) next.token = randomUUID()
        if (!isSuperAdmin(req.user) && req.context?.skipImpersonationValidation !== true) {
          throw new APIError('Hanya pengelola platform yang dapat membuat sesi akses sementara.', 403)
        }
        if (operation === 'create') {
          const actorID = relationID(req.user?.id)
          const requestedActor = relationID(next.actor)
          if (!actorID) throw new APIError('Sesi pengguna tidak ditemukan.', 401)
          if (requestedActor && requestedActor !== actorID && req.context?.skipImpersonationValidation !== true) {
            throw new APIError('Sesi akses sementara hanya dapat dibuat untuk diri sendiri.', 403)
          }
          next.actor = actorID
        }
        if (operation === 'create' && !relationID(next.tenant)) {
          throw new APIError('Ruang kerja tujuan wajib dipilih.', 400)
        }
        if (operation === 'create' && !next.reason) {
          throw new APIError('Alasan akses sementara wajib diisi.', 400)
        }
        if (operation === 'create') {
          const expiresAt = next.expiresAt
            ? new Date(String(next.expiresAt))
            : new Date(Date.now() + 30 * 60 * 1000)
          if (Number.isNaN(expiresAt.getTime())) {
            throw new APIError('Waktu kedaluwarsa tidak valid.', 400)
          }
          if (expiresAt.getTime() > Date.now() + MAX_LIFETIME_MS) {
            throw new APIError('Durasi akses sementara maksimal 24 jam.', 400)
          }
          next.expiresAt = expiresAt.toISOString()

          const rawScopes = Array.isArray(next.scopes) ? next.scopes : ['platform']
          const scopes = rawScopes
            .map(String)
            .filter((scope): scope is (typeof IMPERSONATION_SCOPES)[number] =>
              (IMPERSONATION_SCOPES as readonly string[]).includes(scope),
            )
          next.scopes = scopes.length > 0 ? scopes : ['platform']
        } else if (next.expiresAt) {
          const expiresAt = new Date(String(next.expiresAt))
          if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() > Date.now() + MAX_LIFETIME_MS) {
            throw new APIError('Durasi akses sementara maksimal 24 jam.', 400)
          }
        }
        if (next.status === 'revoked' && !next.revokedAt) {
          next.revokedAt = new Date().toISOString()
        }
        return next
      },
    ],
    afterChange: [
      async ({ doc, operation, previousDoc, req }) => {
        if (req.context?.skipAuditLog === true) return
        const action = operation === 'create' ? 'impersonation.start' : 'impersonation.revoke'
        if (operation !== 'create' && doc.status === previousDoc?.status) return
        await writeAuditLog({
          action,
          tenant: doc.tenant,
          targetCollection: 'impersonation-sessions',
          targetID: doc.id,
          after: { status: doc.status, scopes: doc.scopes },
          req,
        })
      },
    ],
  },
  fields: [
    {
      name: 'actor',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      access: {
        create: ({ req }) => isSuperAdmin(req.user),
        update: ({ req }) => isSuperAdmin(req.user),
      },
    },
    {
      name: 'tenant',
      type: 'relationship',
      relationTo: 'tenants',
      required: true,
    },
    {
      name: 'token',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true },
      // Token hanya dibutuhkan oleh endpoint impersonasi (Local API dengan
      // overrideAccess). REST/admin/MCP tidak boleh mengembalikannya.
      access: { read: () => false },
    },
    {
      name: 'reason',
      type: 'textarea',
      required: true,
      label: 'Alasan',
    },
    {
      name: 'scopes',
      type: 'select',
      hasMany: true,
      defaultValue: ['platform'],
      options: IMPERSONATION_SCOPES.map((value) => ({
        label:
          value === 'platform' ? 'Platform' : SERVICE_MODULE_LABELS[value as (typeof SERVICE_MODULES)[number]],
        value,
      })),
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Aktif', value: 'active' },
        { label: 'Dicabut', value: 'revoked' },
      ],
    },
    {
      name: 'expiresAt',
      type: 'date',
      required: true,
    },
    {
      name: 'revokedAt',
      type: 'date',
    },
    {
      name: 'revokedBy',
      type: 'relationship',
      relationTo: 'users',
    },
    {
      name: 'ip',
      type: 'text',
    },
    {
      name: 'userAgent',
      type: 'text',
    },
  ],
  timestamps: true,
}
