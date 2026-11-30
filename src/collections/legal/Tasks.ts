import {
  LEGAL_LEADERSHIP_ROLES,
  canRequestAccessService,
  hasRequestServiceRole,
  isClient,
  isRequestManagingPartner,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import {
  legalMatterFilterOptions,
  legalUserFilterOptions,
} from '@/lib/legal/relationshipFilters'
import type {
  CollectionBeforeChangeHook,
  CollectionConfig,
  CollectionSlug,
  PayloadRequest,
} from 'payload'

const slug = (value: string): CollectionSlug => value as CollectionSlug

type RolePredicate = (input: any) => unknown

const roleAllows = (predicate: RolePredicate, req: PayloadRequest): boolean => {
  if (!req.user) {
    return false
  }
  return predicate(req.user) === true || predicate({ req }) === true
}

const roleNames = (req: PayloadRequest): string[] => {
  const user = req.user as { role?: unknown; roles?: unknown } | null
  if (!user) {
    return []
  }
  if (Array.isArray(user.roles)) {
    return user.roles.filter((role): role is string => typeof role === 'string')
  }
  return typeof user.role === 'string' ? [user.role] : []
}

const hasRoleName = (req: PayloadRequest, ...names: string[]): boolean =>
  roleNames(req).some((role) => names.includes(role)) ||
  hasRequestServiceRole(req, 'legal-cases', ...names)

const isInternalRole = (req: PayloadRequest): boolean =>
  canRequestAccessService(req, 'legal-cases')

const isClientRole = (req: PayloadRequest): boolean =>
  roleAllows(isClient, req) || hasRoleName(req, 'client')

const isPartner = (req: PayloadRequest): boolean =>
  isRequestManagingPartner(req) || hasRoleName(req, ...LEGAL_LEADERSHIP_ROLES)

const internalOnly = ({ req }: { req: PayloadRequest }): boolean =>
  isInternalRole(req) && !isClientRole(req)

const setAssignedBy: CollectionBeforeChangeHook = ({ data, operation, req }) => {
  if (operation === 'create' && req.user?.id) {
    const values = data as Record<string, unknown>
    if (values.assignedBy === undefined || values.assignedBy === null) {
      values.assignedBy = req.user.id
    }
  }
  return data
}

export const Tasks: CollectionConfig = {
  slug: 'tasks',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'matter', 'assignedTo', 'priority', 'status', 'dueDate'],
  },
  indexes: [{ fields: ['matter', 'status'] }, { fields: ['assignedTo', 'status'] }],
  hooks: {
    beforeChange: [setAssignedBy],
    afterChange: [catatPerubahanLegal('legal.task.changed')],
    afterDelete: [catatPenghapusanLegal('legal.task.changed')],
  },
  access: {
    admin: internalOnly,
    create: internalOnly,
    read: internalOnly,
    update: internalOnly,
    delete: ({ req }) => isPartner(req),
  },
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: slug('matters'),
      required: true,
      filterOptions: legalMatterFilterOptions,
    },
    { name: 'title', type: 'text', required: true },
    { name: 'description', type: 'textarea' },
    {
      name: 'assignedTo',
      type: 'relationship',
      relationTo: slug('users'),
      required: true,
      filterOptions: legalUserFilterOptions,
    },
    {
      name: 'assignedBy',
      type: 'relationship',
      relationTo: slug('users'),
      filterOptions: legalUserFilterOptions,
    },
    { name: 'dueDate', type: 'date', required: true },
    {
      name: 'priority',
      type: 'select',
      options: ['low', 'medium', 'high', 'urgent'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'medium',
    },
    {
      name: 'status',
      type: 'select',
      options: ['todo', 'in_progress', 'review', 'done'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'todo',
    },
    branchField,
  ],
}
