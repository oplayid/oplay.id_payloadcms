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
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPerubahanLegal, catatPenghapusanLegal } from '@/hooks/legal/auditLegal'
import { clientPortalRelatedWhere } from '@/lib/legal/portalAccessTokens'
import { legalMatterFilterOptions, legalUserFilterOptions } from '@/lib/legal/relationshipFilters'
import { emitServiceEvent } from '@/platform/events'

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
      return clientPortalRelatedWhere(user, {
        'matter.client': { equals: clientProfileId },
      })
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
        await emitServiceEvent('legal.docket.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // Tidak ada runtime Next dalam proses ini.
        }
      },
      catatPerubahanLegal('legal.docket.changed'),
    ],
    afterDelete: [
      async () => {
        await emitServiceEvent('legal.docket.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // Tidak ada runtime Next dalam proses ini.
        }
      },
      catatPenghapusanLegal('legal.docket.changed'),
    ],
  },
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: mattersRelation,
      required: true,
      filterOptions: legalMatterFilterOptions,
    },
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'eventType',
      type: 'select',
      options: ['hearing', 'statutory_deadline', 'internal_deadline', 'meeting'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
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
      filterOptions: legalUserFilterOptions,
    },
    {
      name: 'reminderSent',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        readOnly: true,
      },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'notes',
      type: 'textarea',
    },
    branchField,
  ],
}
