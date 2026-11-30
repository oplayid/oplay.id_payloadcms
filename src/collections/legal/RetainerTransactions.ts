import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  getClientProfileId,
  hasRequestServiceRole,
  isClient,
  isRequestFinance,
  isRequestManagingPartner,
  isRequestSenior,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPenghapusanLegal, catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import { clientPortalRelatedWhere } from '@/lib/legal/portalAccessTokens'
import { updateRetainerBalance, updateRetainerBalanceAfterDelete } from '@/hooks/legal/updateRetainerBalance'
import {
  legalClientFilterOptions,
  legalMatterFilterOptions,
  legalScopedFilterOptions,
} from '@/lib/legal/relationshipFilters'
import type { CollectionConfig, CollectionSlug, PayloadRequest } from 'payload'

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

const clientProfileId = (req: PayloadRequest): string | null => {
  if (!req.user) {
    return null
  }
  const fromHelper = (getClientProfileId as RolePredicate)(req.user)
  if (typeof fromHelper === 'string') {
    return fromHelper
  }
  const profile = (req.user as { clientProfile?: unknown }).clientProfile
  if (typeof profile === 'string') {
    return profile
  }
  if (profile && typeof profile === 'object' && 'id' in profile) {
    return String((profile as { id?: unknown }).id)
  }
  return null
}

const financeOrPartner = (req: PayloadRequest): boolean => isFinanceRole(req) || isPartner(req)

export const RetainerTransactions: CollectionConfig = {
  slug: 'retainer-transactions',
  admin: {
    useAsTitle: 'notes',
    defaultColumns: ['transactionType', 'matter', 'client', 'amount', 'transactionDate'],
  },
  indexes: [
    { fields: ['matter', 'transactionDate'] },
    { fields: ['client', 'transactionType'] },
  ],
  hooks: {
    afterChange: [updateRetainerBalance, catatPerubahanLegal('legal.retainer.changed')],
    afterDelete: [updateRetainerBalanceAfterDelete, catatPenghapusanLegal('legal.retainer.changed')],
  },
  access: {
    admin: ({ req }) => Boolean(req.user) && !isClientRole(req),
    create: ({ req }) => financeOrPartner(req),
    read: ({ req }) => {
      if (!req.user) {
        return false
      }
      if (financeOrPartner(req) || isSeniorRole(req)) {
        return true
      }
      const profileId = isClientRole(req) ? clientProfileId(req) : null
      if (profileId) {
        return clientPortalRelatedWhere(req.user, { client: { equals: profileId } })
      }
      return false
    },
    update: ({ req }) => financeOrPartner(req),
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
    {
      name: 'client',
      type: 'relationship',
      relationTo: slug('contacts'),
      required: true,
      filterOptions: legalClientFilterOptions,
    },
    {
      name: 'transactionType',
      type: 'select',
      options: ['deposit', 'deduction', 'refund'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'deposit',
      required: true,
    },
    { name: 'amount', type: 'number', required: true, min: 0 },
    { name: 'transactionDate', type: 'date', required: true },
    {
      name: 'referenceInvoice',
      type: 'relationship',
      relationTo: slug('invoices'),
      filterOptions: legalScopedFilterOptions,
    },
    {
      name: 'paymentMethod',
      type: 'select',
      options: ['bank_transfer', 'virtual_account', 'cash', 'invoice_offset'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
    },
    { name: 'notes', type: 'textarea' },
    branchField,
  ],
}
