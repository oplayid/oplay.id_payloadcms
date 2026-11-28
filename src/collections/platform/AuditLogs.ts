import { adminGroupLabel } from '@/i18n/adminGroups'
import type { CollectionConfig } from 'payload'
import { isSuperAdmin } from '@/access'

export const AuditLogs: CollectionConfig = {
  slug: 'audit-logs',
  labels: { singular: 'Log Audit', plural: 'Log Audit' },
  admin: {
    group: adminGroupLabel('platform'),
    useAsTitle: 'action',
    defaultColumns: ['action', 'tenant', 'actor', 'createdAt'],
    description: 'Jejak perubahan sensitif pada ruang kerja, keanggotaan, dan akses sementara.',
  },
  access: {
    read: ({ req }) => isSuperAdmin(req.user),
    create: ({ req }) => isSuperAdmin(req.user),
    update: () => false,
    delete: () => false,
  },
  indexes: [
    { fields: ['tenant', 'createdAt'] },
    { fields: ['actor', 'createdAt'] },
  ],
  fields: [
    {
      name: 'action',
      type: 'text',
      required: true,
      index: true,
    },
    {
      name: 'actor',
      type: 'relationship',
      relationTo: 'users',
      index: true,
    },
    {
      name: 'tenant',
      type: 'relationship',
      relationTo: 'tenants',
      index: true,
    },
    {
      name: 'targetCollection',
      type: 'text',
    },
    {
      name: 'targetID',
      type: 'text',
    },
    {
      name: 'before',
      type: 'json',
    },
    {
      name: 'after',
      type: 'json',
    },
    {
      name: 'ip',
      type: 'text',
    },
    {
      name: 'userAgent',
      type: 'text',
    },
    {
      name: 'impersonation',
      type: 'relationship',
      relationTo: 'impersonation-sessions',
    },
  ],
  timestamps: true,
}
