import type { Access, AccessResult, CollectionConfig, FieldHook } from 'payload'

import {
  LEGAL_LAWYER_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  canRequestAccessService,
  getClientProfileId,
  hasRequestServiceRole,
  isClient,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import { clientPortalRelatedWhere } from '@/lib/legal/portalAccessTokens'
import {
  legalMatterFilterOptions,
  legalUserFilterOptions,
} from '@/lib/legal/relationshipFilters'

const mattersRelation = 'matters' as never

const setUploadedBy: FieldHook = ({ operation, req, value }) => {
  if (operation === 'create') {
    return req.user?.id
  }

  return value
}

const canWriteDocument: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  return hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LAWYER_ROLES)
}

const canReadDocuments: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  if (canRequestAccessService(req, 'legal-cases')) {
    return true
  }

  if (isClient(user)) {
    const clientProfileId = getClientProfileId(user)

    if (clientProfileId) {
      return clientPortalRelatedWhere(user, {
        and: [
          { isSharedWithClient: { equals: true } },
          { 'matter.client': { equals: clientProfileId } },
        ],
      })
    }
  }

  return false
}

export const LegalDocuments: CollectionConfig = {
  slug: 'legal-documents',
  admin: {
    useAsTitle: 'documentNumber',
  },
  access: {
    create: canWriteDocument,
    read: canReadDocuments,
    readVersions: canReadDocuments,
    update: canWriteDocument,
    delete: ({ req }) =>
      hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES),
  },
  hooks: {
    afterChange: [catatPerubahanLegal('legal.document.changed')],
    afterDelete: [catatPenghapusanLegal('legal.document.changed')],
  },
  upload: {
    mimeTypes: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/*',
    ],
  },
  versions: true,
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: mattersRelation,
      required: true,
      filterOptions: legalMatterFilterOptions,
    },
    {
      name: 'documentCategory',
      type: 'select',
      options: [
        'power_of_attorney',
        'pleading',
        'evidence',
        'court_decision',
        'contract',
        'correspondence',
      ].map((value) => ({ value, label: localizedFieldLabel(value) })),
    },
    {
      name: 'documentNumber',
      type: 'text',
    },
    {
      name: 'isSharedWithClient',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      name: 'uploadedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: {
        readOnly: true,
      },
      filterOptions: legalUserFilterOptions,
      hooks: {
        beforeChange: [setUploadedBy],
      },
    },
    {
      name: 'notes',
      type: 'textarea',
    },
    branchField,
  ],
}
