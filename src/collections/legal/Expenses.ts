import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  canRequestAccessService,
  hasRequestServiceRole,
  isClient,
  isRequestFinance,
  isRequestManagingPartner,
  isRequestSenior,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import {
  legalMatterFilterOptions,
  legalScopedFilterOptions,
  legalUserFilterOptions,
} from '@/lib/legal/relationshipFilters'
import type {
  Access,
  CollectionConfig,
  CollectionSlug,
  FieldAccess,
  PayloadRequest,
  Where,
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

const isPartner = (req: PayloadRequest): boolean =>
  isRequestManagingPartner(req) || hasRoleName(req, ...LEGAL_LEADERSHIP_ROLES)

const isSeniorRole = (req: PayloadRequest): boolean =>
  isRequestSenior(req) || hasRoleName(req, ...LEGAL_SENIOR_ROLES)

const isFinanceRole = (req: PayloadRequest): boolean =>
  isRequestFinance(req) || hasRoleName(req, ...LEGAL_FINANCE_ROLES)

const isClientRole = (req: PayloadRequest): boolean =>
  roleAllows(isClient, req) || hasRoleName(req, 'client')

const isInternalRole = (req: PayloadRequest): boolean =>
  canRequestAccessService(req, 'legal-cases')

const readExpenses: Access = ({ req }) => {
  if (!req.user || isClientRole(req) || !isInternalRole(req)) {
    return false
  }
  if (isPartner(req) || isSeniorRole(req) || isFinanceRole(req)) {
    return true
  }
  const ownExpenses: Where = { incurredBy: { equals: req.user.id } }
  const leadMatter: Where = { 'matter.leadLawyer': { equals: req.user.id } }
  const teamMatter: Where = { 'matter.assignedTeam': { equals: req.user.id } }
  return { or: [ownExpenses, leadMatter, teamMatter] }
}

/** Keuangan dapat menyetujui, tetapi tidak menulis ulang isi pengeluaran. */
const editableByNonFinance: FieldAccess = ({ req }) =>
  isPartner(req) || isSeniorRole(req) || !isFinanceRole(req)

/** Pengesahan hanya untuk keuangan dan pimpinan. */
const statusPersetujuanAccess: FieldAccess = ({ req, siblingData }) => {
  if (!req.user) return false
  const nilai = siblingData?.approvalStatus
  if (nilai === 'approved' || nilai === 'rejected') {
    return isPartner(req) || isFinanceRole(req)
  }
  return isPartner(req) || isSeniorRole(req) || !isFinanceRole(req)
}

/** Status tagihan hanya ditulis oleh pemicu sistem. */
const onlySystem: FieldAccess = () => false

export const Expenses: CollectionConfig = {
  slug: 'expenses',
  admin: {
    useAsTitle: 'description',
    defaultColumns: ['description', 'matter', 'amount', 'approvalStatus', 'billingStatus'],
  },
  indexes: [
    { fields: ['matter', 'approvalStatus', 'billingStatus'] },
    { fields: ['incurredBy', 'date'] },
  ],
  hooks: {
    afterChange: [catatPerubahanLegal('legal.expense.changed')],
    afterDelete: [catatPenghapusanLegal('legal.expense.changed')],
  },
  access: {
    admin: ({ req }) => isInternalRole(req) && !isClientRole(req),
    create: ({ req }) => isInternalRole(req) && !isClientRole(req) && !isFinanceRole(req),
    read: readExpenses,
    update: ({ req }) => isPartner(req) || isSeniorRole(req) || isFinanceRole(req),
    delete: ({ req }) => isPartner(req),
  },
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: slug('matters'),
      required: true,
      filterOptions: legalMatterFilterOptions,
      access: { update: editableByNonFinance },
    },
    {
      name: 'incurredBy',
      type: 'relationship',
      relationTo: slug('users'),
      required: true,
      filterOptions: legalUserFilterOptions,
      access: { update: editableByNonFinance },
    },
    {
      name: 'date',
      type: 'date',
      required: true,
      access: { update: editableByNonFinance },
    },
    {
      name: 'category',
      type: 'select',
      options: [
        'court_fee',
        'stamp_duty',
        'travel_accommodation',
        'courier_notary',
        'expert_witness',
        'other',
      ].map((value) => ({ value, label: localizedFieldLabel(value) })),
      access: { update: editableByNonFinance },
    },
    {
      name: 'description',
      type: 'text',
      required: true,
      access: { update: editableByNonFinance },
    },
    {
      name: 'amount',
      type: 'number',
      required: true,
      min: 0,
      access: { update: editableByNonFinance },
    },
    {
      name: 'receipt',
      type: 'relationship',
      relationTo: slug('legal-documents'),
      filterOptions: legalScopedFilterOptions,
      access: { update: editableByNonFinance },
    },
    {
      name: 'isReimbursable',
      type: 'checkbox',
      defaultValue: true,
      access: { update: editableByNonFinance },
    },
    {
      name: 'approvalStatus',
      type: 'select',
      options: ['submitted', 'approved', 'rejected'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'submitted',
      access: { create: statusPersetujuanAccess, update: statusPersetujuanAccess },
    },
    {
      name: 'billingStatus',
      type: 'select',
      options: ['unbilled', 'invoiced', 'reimbursed'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'unbilled',
      admin: { readOnly: true },
      access: { create: () => false, update: onlySystem },
    },
    branchField,
  ],
}
