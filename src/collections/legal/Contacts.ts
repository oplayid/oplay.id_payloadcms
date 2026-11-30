import type { Access, CollectionConfig, PayloadRequest } from 'payload'

import {
  LEGAL_LEADERSHIP_ROLES,
  canRequestAccessService,
  canRequestManageMatters,
  getClientProfileId,
  hasRequestServiceRole,
  isClient,
  isRequestLegalAssignment,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'

const manageContactsAccess: Access = ({ req }) => canRequestManageMatters(req)
const canAdminContacts = ({ req }: { req: PayloadRequest }) =>
  canRequestAccessService(req, 'legal-cases')

export const Contacts: CollectionConfig = {
  slug: 'contacts',
  admin: {
    useAsTitle: 'fullName',
  },
  indexes: [{ fields: ['fullName', 'identityNumber'] }],
  hooks: {
    afterChange: [catatPerubahanLegal('legal.contact.changed')],
    afterDelete: [catatPenghapusanLegal('legal.contact.changed')],
  },
  access: {
    admin: canAdminContacts,
    read: ({ req }) => {
      if (canRequestAccessService(req, 'legal-cases')) return true
      // Administrasi LBH/OBH melihat seluruh data klien, tetapi tidak
      // menambah/mengubahnya.
      if (isRequestLegalAssignment(req)) return true
      if (!isClient(req.user)) return false

      const clientProfileId = getClientProfileId(req.user)
      return clientProfileId ? { id: { equals: clientProfileId } } : false
    },
    create: manageContactsAccess,
    update: manageContactsAccess,
    delete: ({ req }) =>
      hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES),
  },
  fields: [
    { name: 'fullName', type: 'text', required: true, index: true },
    {
      name: 'entityType',
      type: 'select',
      options: ['individual', 'corporation', 'government_institution'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
    },
    {
      name: 'category',
      type: 'select',
      options: ['client', 'opposing_party', 'witness', 'court_official', 'notary'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
    },
    { name: 'identityNumber', type: 'text', index: true },
    { name: 'email', type: 'email' },
    { name: 'phone', type: 'text' },
    { name: 'address', type: 'textarea' },
    {
      name: 'picName',
      type: 'text',
      admin: {
        condition: (data) => data?.entityType === 'corporation',
      },
    },
    branchField,
  ],
}
