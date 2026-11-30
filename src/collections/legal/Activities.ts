import type { Access, AccessResult, CollectionConfig, FieldAccess } from 'payload'

import {
  LEGAL_ASSOCIATE_ROLES,
  LEGAL_FINANCE_ROLES,
  LEGAL_LAWYER_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  canRequestManageMatters,
  hasRequestServiceRole,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import { lockActivityRate } from '@/hooks/legal/lockActivityRate'
import {
  legalMatterFilterOptions,
  legalUserFilterOptions,
} from '@/lib/legal/relationshipFilters'

const mattersRelation = 'matters' as never

/** Pengesahan hanya boleh dilakukan pimpinan, senior, atau keuangan. */
const statusPersetujuanAccess: FieldAccess = ({ req, siblingData }) => {
  if (!req.user) return false
  const nilai = siblingData?.approvalStatus
  if (nilai === 'approved' || nilai === 'rejected') {
    return hasRequestServiceRole(
      req,
      'legal-cases',
      ...LEGAL_LEADERSHIP_ROLES,
      ...LEGAL_SENIOR_ROLES,
      ...LEGAL_FINANCE_ROLES,
    )
  }
  return hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LAWYER_ROLES)
}

/** Status tagihan dan tarif historis hanya ditulis oleh pemicu sistem. */
const onlySystem: FieldAccess = () => false

const canReadActivities: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  if (
    hasRequestServiceRole(
      req,
      'legal-cases',
      ...LEGAL_LEADERSHIP_ROLES,
      ...LEGAL_SENIOR_ROLES,
    )
  ) {
    return true
  }

  // Keuangan hanya membaca catatan waktu yang sudah disetujui untuk keperluan penagihan.
  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_FINANCE_ROLES)) {
    return { approvalStatus: { equals: 'approved' } }
  }

  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_ASSOCIATE_ROLES, 'paralegal')) {
    return {
      or: [
        { user: { equals: user.id } },
        { 'matter.leadLawyer': { equals: user.id } },
        { 'matter.assignedTeam': { contains: user.id } },
      ],
    }
  }

  return false
}

const canUpdateActivity: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  if (
    hasRequestServiceRole(
      req,
      'legal-cases',
      ...LEGAL_LEADERSHIP_ROLES,
      ...LEGAL_SENIOR_ROLES,
    )
  ) {
    return true
  }

  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_FINANCE_ROLES)) {
    return false
  }

  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_ASSOCIATE_ROLES, 'paralegal')) {
    return {
      and: [
        { user: { equals: user.id } },
        { approvalStatus: { in: ['draft', 'submitted'] } },
      ],
    }
  }

  return false
}

const canDeleteActivity: Access = ({ req }): AccessResult => {
  const user = req.user

  if (!user) {
    return false
  }

  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES)) {
    return true
  }

  // Staf internal di luar keuangan hanya boleh menghapus drafnya sendiri yang belum dikirim.
  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_ASSOCIATE_ROLES, 'paralegal')) {
    return {
      and: [
        { user: { equals: user.id } },
        { approvalStatus: { equals: 'draft' } },
      ],
    }
  }

  return false
}

export const Activities: CollectionConfig = {
  slug: 'activities',
  admin: {
    useAsTitle: 'description',
  },
  indexes: [{ fields: ['matter', 'billingStatus', 'approvalStatus'] }],
  access: {
    create: ({ req }) => (req.user ? canRequestManageMatters(req) : false),
    read: canReadActivities,
    update: canUpdateActivity,
    delete: canDeleteActivity,
  },
  hooks: {
    beforeChange: [lockActivityRate],
    afterChange: [catatPerubahanLegal('legal.activity.changed')],
    afterDelete: [catatPenghapusanLegal('legal.activity.changed')],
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
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      defaultValue: ({ req }) => req.user?.id as never,
      filterOptions: legalUserFilterOptions,
    },
    {
      name: 'date',
      type: 'date',
      required: true,
    },
    {
      name: 'activityType',
      type: 'select',
      options: [
        'drafting',
        'court_hearing',
        'client_meeting',
        'legal_research',
        'correspondence',
        'administration',
      ].map((value) => ({ value, label: localizedFieldLabel(value) })),
    },
    {
      name: 'description',
      type: 'textarea',
      required: true,
    },
    {
      name: 'durationHours',
      type: 'number',
      required: true,
      min: 0.1,
    },
    {
      name: 'isBillable',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'approvalStatus',
      type: 'select',
      options: ['draft', 'submitted', 'approved', 'rejected'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'draft',
      access: { create: statusPersetujuanAccess, update: statusPersetujuanAccess },
    },
    {
      name: 'billingStatus',
      type: 'select',
      options: ['unbilled', 'invoiced', 'paid'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'unbilled',
      admin: {
        readOnly: true,
      },
      access: { create: () => false, update: onlySystem },
    },
    {
      name: 'appliedRate',
      type: 'number',
      admin: {
        readOnly: true,
      },
      access: { create: () => false, update: onlySystem },
    },
    branchField,
  ],
}
