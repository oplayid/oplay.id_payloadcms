import type { Access, AccessResult, CollectionConfig } from 'payload'

import {
  LEGAL_LAWYER_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  canRequestAccessService,
  getClientProfileId,
  hasRequestServiceRole,
  isClient,
  isRequestLegalAssignment,
  isRequestLegalIntern,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'

// The generated types do not know about Phase 1/2 collection slugs yet.
const mattersRelation = 'matters' as never

const canWriteDocket: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  return hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LAWYER_ROLES)
}

const canReadDockets: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  if (canRequestAccessService(req, 'legal-cases')) {
    return true
  }

  // Administrasi melihat seluruh data perkara; internship melihat seluruh
  // agenda persidangan. Keduanya tidak boleh menulis jadwal.
  if (isRequestLegalAssignment(req) || isRequestLegalIntern(req)) {
    return true
  }

  if (isClient(user)) {
    const clientProfileId = getClientProfileId(user)

    if (clientProfileId) {
      return { 'matter.client': { equals: clientProfileId } }
    }
  }

  return false
}

export const Dockets: CollectionConfig = {
  slug: 'dockets',
  admin: {
    useAsTitle: 'title',
  },
  indexes: [{ fields: ['startDateTime', 'reminderSent'] }],
  access: {
    admin: ({ req }) =>
      canRequestAccessService(req, 'legal-cases') ||
      isRequestLegalAssignment(req) ||
      isRequestLegalIntern(req),
    create: canWriteDocket,
    read: canReadDockets,
    update: canWriteDocket,
    delete: ({ req }) =>
      hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES),
  },
  hooks: {
    afterChange: [
      async () => {
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
    afterDelete: [
      async () => {
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
  },
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: mattersRelation,
      required: true,
    },
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'eventType',
      type: 'select',
      options: ['hearing', 'statutory_deadline', 'internal_deadline', 'meeting'],
    },
    {
      name: 'startDateTime',
      type: 'date',
      required: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
        },
      },
    },
    {
      name: 'location',
      type: 'text',
    },
    {
      name: 'pic',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
    },
    {
      name: 'reminderSent',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        readOnly: true,
      },
    },
    {
      name: 'notes',
      type: 'textarea',
    },
    branchField,
  ],
}
