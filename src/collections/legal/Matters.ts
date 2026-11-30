import {
  APIError,
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
  type CollectionConfig,
  type FieldAccess,
  type PayloadRequest,
} from 'payload'

import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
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
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import { generateMatterNumber } from '@/hooks/legal/generateMatterNumber'
import { revokePortalGrantsForMatter } from '@/lib/legal/portalGrants'
import {
  legalClientFilterOptions,
  legalScopedFilterOptions,
  legalUserFilterOptions,
} from '@/lib/legal/relationshipFilters'
import { emitServiceEvent } from '@/platform/events'

/** Klien hanya menerima teks pembaruan yang ditandai terlihat oleh klien. */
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

/**
 * Cadangan pengaman untuk formulir dan dasbor: buang semua kolom selain
 * penugasan.
 */
const restrictAdministrativeMatterUpdate: any = async ({ data, req, operation }: any) => {
  if (operation !== 'update') return data
  if (!isRequestLegalAssignment(req)) return data

  const allowed = new Set([...ASSIGNMENT_FIELDS, 'id'])
  for (const key of Object.keys(data ?? {})) {
    if (!allowed.has(key)) delete data[key]
  }
  return data
}

/**
 * Pengarsipan memutus akses dua lapis: query klien menyaring status archived
 * dan hook ini mencabut grant yang sudah diterbitkan. Membuka lagi perkara
 * tidak otomatis mengaktifkan grant lama.
 */
const revokeGrantsWhenArchived: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.skipPortalGrantRevoke === true) return
  if ((doc as Record<string, unknown>).status !== 'archived') return
  await revokePortalGrantsForMatter(req.payload, String((doc as { id?: unknown }).id), req)
}

const revokeGrantsOnDelete: CollectionAfterDeleteHook = async ({ doc, req, context }) => {
  if (context?.skipPortalGrantRevoke === true) return
  await revokePortalGrantsForMatter(req.payload, String((doc as { id?: unknown }).id), req)
}

export const Matters: CollectionConfig = {
  slug: 'matters',
  admin: {
    useAsTitle: 'title',
  },
  access: {
    read: matterReadAccess,
    readVersions: matterReadAccess,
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
        await emitServiceEvent('legal.matter.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // Tidak ada runtime Next dalam proses ini.
        }
      },
      revokeGrantsWhenArchived,
      catatPerubahanLegal('legal.matter.changed'),
    ],
    afterDelete: [
      async () => {
        await emitServiceEvent('legal.matter.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // Tidak ada runtime Next dalam proses ini.
        }
      },
      revokeGrantsOnDelete,
      catatPenghapusanLegal('legal.matter.changed'),
    ],
  },
  endpoints: [conflictCheckEndpoint],
  fields: withAssignmentFieldAccess([
    {
      name: 'matterNumber',
      type: 'text',
      unique: true,
      admin: { readOnly: true },
      access: {
        create: ({ req }: { req: PayloadRequest }) => Boolean(req.context?.trustedImport),
        update: () => false,
      },
    },
    { name: 'title', type: 'text', required: true },
    {
      name: 'matterType',
      type: 'select',
      options: ['litigation', 'non_litigation', 'pro_bono'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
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
      ].map((value) => ({ value, label: localizedFieldLabel(value) })),
    },
    {
      name: 'status',
      type: 'select',
      options: ['conflict_check', 'open', 'on_hold', 'closed_won', 'closed_lost', 'archived'].map(
        (value) => ({ value, label: localizedFieldLabel(value) }),
      ),
      defaultValue: 'conflict_check',
    },
    {
      name: 'client',
      type: 'relationship',
      relationTo: 'contacts',
      required: true,
      filterOptions: legalClientFilterOptions,
    },
    {
      name: 'opposingParties',
      type: 'relationship',
      relationTo: 'contacts',
      hasMany: true,
      filterOptions: legalScopedFilterOptions,
    },
    {
      name: 'leadLawyer',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      filterOptions: legalUserFilterOptions,
    },
    {
      name: 'assignedTeam',
      type: 'relationship',
      relationTo: 'users',
      hasMany: true,
      filterOptions: legalUserFilterOptions,
    },
    {
      name: 'billingMethod',
      type: 'select',
      options: ['hourly', 'flat_fee', 'retainer', 'pro_bono'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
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
          ].map((value) => ({ value, label: localizedFieldLabel(value) })),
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
