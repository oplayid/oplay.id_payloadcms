import type { Access, AccessResult, CollectionConfig } from 'payload'

import {
  LEGAL_ASSOCIATE_ROLES,
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  canRequestManageMatters,
  hasRequestServiceRole,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { lockActivityRate } from '@/hooks/legal/lockActivityRate'
import { legalActivityUserFilterOptions } from '@/lib/legal/relationshipFilters'

// The generated types do not know about Phase 1/2 collection slugs yet.
const mattersRelation = 'matters' as never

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

  // Finance may read only approved time entries, for invoicing purposes.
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

  // Internal, non-finance staff may only remove their own unsubmitted drafts.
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
  },
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: mattersRelation,
      required: true,
    },
    {
      name: 'user',
      type: 'relationship',
      relationTo: 'users',
      defaultValue: ({ req }) => req.user?.id as never,
      filterOptions: legalActivityUserFilterOptions,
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
      ],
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
      options: ['draft', 'submitted', 'approved', 'rejected'],
      defaultValue: 'draft',
    },
    {
      name: 'billingStatus',
      type: 'select',
      options: ['unbilled', 'invoiced', 'paid'],
      defaultValue: 'unbilled',
      admin: {
        readOnly: true,
      },
    },
    {
      name: 'appliedRate',
      type: 'number',
      admin: {
        readOnly: true,
      },
    },
    branchField,
  ],
}
