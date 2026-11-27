import { APIError, type CollectionConfig, type FieldAccess, type PayloadRequest } from 'payload'

import { branchField } from '@/collections/shared/branchField'
import {
  matterAdminAccess,
  matterClientFieldAccess,
  matterCreateAccess,
  matterDeleteAccess,
  matterReadAccess,
  matterRestrictedFieldAccess,
  matterUpdateAccess,
  type LegalFieldAccessRules,
} from '@/access/legal/matterAccess'
import { isClient, isRequestLegalAssignment } from '@/access/legal/roles'
import { conflictCheckEndpoint } from '@/endpoints/legal/conflictCheck'
import { generateMatterNumber } from '@/hooks/legal/generateMatterNumber'
import { CACHE_TAGS, invalidateContent } from '@/lib/webbuilder/contentCache'

/** Clients only receive the text of updates explicitly flagged as visible. */
const timelineTextReadAccess: FieldAccess = ({ req, siblingData }) => {
  if (!isClient(req.user)) return true
  return siblingData?.isVisibleToClient === true
}

const ASSIGNMENT_FIELDS = new Set(['client', 'leadLawyer', 'assignedTeam'])

/**
 * Field-level guard untuk role administrasi LBH/OBH: hanya klien dan tim
 * penanganan yang boleh diubah. Guard ini berlaku untuk REST/GraphQL/MCP.
 */
function mergeFieldAccess(
  previous: FieldAccess | undefined,
  next: FieldAccess,
): FieldAccess {
  if (!previous) return next
  return async (args) => {
    if ((await previous(args)) === false) return false
    return (await next(args)) !== false
  }
}

function withAssignmentFieldAccess(fields: any[]): any[] {
  return fields.map((field) => {
    if (!field?.name || typeof field.name !== 'string') return field
    const rules: LegalFieldAccessRules = ASSIGNMENT_FIELDS.has(field.name)
      ? matterClientFieldAccess
      : matterRestrictedFieldAccess
    const previous: Partial<LegalFieldAccessRules> = field.access ?? {}

    return {
      ...field,
      access: {
        read: mergeFieldAccess(previous.read, rules.read),
        create: mergeFieldAccess(previous.create, rules.create),
        update: mergeFieldAccess(previous.update, rules.update),
      },
    }
  })
}

/** Backstop untuk form/dashboard: buang semua field selain penugasan. */
const restrictAdministrativeMatterUpdate: any = async ({ data, req, operation }: any) => {
  if (operation !== 'update') return data
  if (!isRequestLegalAssignment(req)) return data

  const allowed = new Set([...ASSIGNMENT_FIELDS, 'id'])
  for (const key of Object.keys(data ?? {})) {
    if (!allowed.has(key)) delete data[key]
  }
  return data
}

export const Matters: CollectionConfig = {
  slug: 'matters',
  admin: {
    useAsTitle: 'title',
  },
  access: {
    read: matterReadAccess,
    create: matterCreateAccess,
    update: matterUpdateAccess,
    delete: matterDeleteAccess,
    admin: matterAdminAccess as (args: { req: PayloadRequest }) => boolean,
  },
  versions: true,
  indexes: [{ fields: ['client', 'status'] }],
  hooks: {
    beforeChange: [generateMatterNumber, restrictAdministrativeMatterUpdate],
    afterChange: [
      async () => {
        await invalidateContent([CACHE_TAGS.pages])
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
        await invalidateContent([CACHE_TAGS.pages])
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
  },
  endpoints: [conflictCheckEndpoint],
  fields: withAssignmentFieldAccess([
    {
      name: 'matterNumber',
      type: 'text',
      unique: true,
      admin: { readOnly: true },
    },
    { name: 'title', type: 'text', required: true },
    {
      name: 'matterType',
      type: 'select',
      options: ['litigation', 'non_litigation', 'pro_bono'],
    },
    {
      name: 'practiceArea',
      type: 'select',
      options: [
        'perdata',
        'pidana',
        'tun',
        'korporasi',
        'haki',
        'ketenagakerjaan',
        'keluarga',
      ],
    },
    {
      name: 'status',
      type: 'select',
      options: ['conflict_check', 'open', 'on_hold', 'closed_won', 'closed_lost', 'archived'],
      defaultValue: 'conflict_check',
    },
    {
      name: 'client',
      type: 'relationship',
      relationTo: 'contacts',
      required: true,
      filterOptions: { category: { equals: 'client' } },
    },
    {
      name: 'opposingParties',
      type: 'relationship',
      relationTo: 'contacts',
      hasMany: true,
    },
    {
      name: 'leadLawyer',
      type: 'relationship',
      relationTo: 'users',
      required: true,
    },
    {
      name: 'assignedTeam',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
    },
    {
      name: 'billingMethod',
      type: 'select',
      options: ['hourly', 'flat_fee', 'retainer', 'pro_bono'],
    },
    {
      name: 'retainerBalance',
      type: 'number',
      defaultValue: 0,
      admin: { readOnly: true },
    },
    {
      name: 'courtDetails',
      type: 'group',
      admin: {
        condition: (data: Record<string, unknown>) => data?.matterType === 'litigation',
      },
      fields: [
        { name: 'courtName', type: 'text' },
        { name: 'caseRegisterNumber', type: 'text' },
        {
          name: 'currentStage',
          type: 'select',
          options: [
            'pendaftaran',
            'mediasi',
            'jawaban',
            'replik_duplik',
            'pembuktian',
            'kesimpulan',
            'putusan',
            'banding_kasasi',
          ],
        },
      ],
    },
    {
      name: 'timelineUpdates',
      type: 'array',
      fields: [
        { name: 'date', type: 'date' },
        {
          name: 'title',
          type: 'text',
          access: { read: timelineTextReadAccess },
        },
        {
          name: 'description',
          type: 'textarea',
          access: { read: timelineTextReadAccess },
        },
        { name: 'isVisibleToClient', type: 'checkbox', defaultValue: false },
      ],
    },
    branchField,
  ]),
}
