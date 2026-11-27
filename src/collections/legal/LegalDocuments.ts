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

// The generated types do not know about Phase 1/2 collection slugs yet.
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
      return {
        and: [
          { isSharedWithClient: { equals: true } },
          { 'matter.client': { equals: clientProfileId } },
        ],
      }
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
    update: canWriteDocument,
    delete: ({ req }) =>
      hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES),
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
      ],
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
