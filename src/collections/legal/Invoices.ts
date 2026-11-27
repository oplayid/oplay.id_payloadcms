import {
  calculateInvoiceTotals,
  generateInvoiceNumber,
  syncBillingStatus,
} from '@/hooks/legal/invoiceHooks'
import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  canRequestAccessService,
  getClientProfileId,
  hasRequestServiceRole,
  isClient,
  isRequestFinance,
  isRequestManagingPartner,
  isRequestSenior,
} from '@/access/legal/roles'
import { branchField } from '@/collections/shared/branchField'
import type { CollectionConfig, CollectionSlug, PayloadRequest, Where } from 'payload'

const slug = (value: string): CollectionSlug => value as CollectionSlug

type RolePredicate = (input: any) => unknown

/**
 * Role helpers in this codebase may be authored either as `(user) => boolean`
 * or as Payload `Access`-style `({ req }) => boolean`. Accept both shapes.
 */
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

const canSeeAll = (req: PayloadRequest): boolean =>
  isFinanceRole(req) || isPartner(req) || isSeniorRole(req)

/** Seniors may touch only draft / sent invoices, including partial updates. */
const canSeniorUpdate = async (req: PayloadRequest, id: unknown, data: unknown): Promise<boolean> => {
  if (!isSeniorRole(req)) {
    return false
  }
  const requestedStatus = (data as { status?: unknown } | undefined)?.status
  if (typeof requestedStatus === 'string') {
    return requestedStatus === 'draft' || requestedStatus === 'sent'
  }
  if (typeof id !== 'string' && typeof id !== 'number') {
    return false
  }
  try {
    const current = await req.payload.findByID({
      collection: slug('invoices'),
      id,
      depth: 0,
      req,
      overrideAccess: false,
    })
    const status = (current as { status?: unknown } | null)?.status
    return status === 'draft' || status === 'sent'
  } catch {
    return false
  }
}

export const Invoices: CollectionConfig = {
  slug: 'invoices',
  versions: true,
  admin: {
    useAsTitle: 'invoiceNumber',
    defaultColumns: ['invoiceNumber', 'client', 'matter', 'status', 'totalAmount', 'balanceDue'],
  },
  indexes: [{ fields: ['client', 'status'] }, { fields: ['matter', 'issueDate'] }],
  hooks: {
    beforeChange: [generateInvoiceNumber, calculateInvoiceTotals],
    afterChange: [syncBillingStatus],
  },
  access: {
    admin: ({ req }) => isInternalRole(req),
    create: ({ req }) => isFinanceRole(req) || isPartner(req),
    read: ({ req }) => {
      if (!req.user) {
        return false
      }
      if (canSeeAll(req)) {
        return true
      }
      const profileId = isClientRole(req) ? clientProfileId(req) : null
      const nonDraft: Where = { status: { not_equals: 'draft' } }
      if (profileId) {
        const ownClient: Where = { client: { equals: profileId } }
        return { and: [nonDraft, ownClient] }
      }
      if (isInternalRole(req)) {
        return nonDraft
      }
      return false
    },
    update: async ({ req, id, data }) => {
      if (isFinanceRole(req) || isPartner(req)) {
        return true
      }
      return canSeniorUpdate(req, id, data)
    },
    delete: ({ req }) => isPartner(req),
  },
  fields: [
    {
      name: 'invoiceNumber',
      type: 'text',
      unique: true,
      admin: { readOnly: true },
      index: true,
    },
    {
      name: 'client',
      type: 'relationship',
      relationTo: slug('contacts'),
      required: true,
    },
    {
      name: 'matter',
      type: 'relationship',
      relationTo: slug('matters'),
      required: true,
    },
    {
      name: 'billedActivities',
      type: 'relationship',
      relationTo: slug('activities'),
      hasMany: true,
      filterOptions: {
        approvalStatus: { equals: 'approved' },
        billingStatus: { equals: 'unbilled' },
      },
    },
    {
      name: 'billedExpenses',
      type: 'relationship',
      relationTo: slug('expenses'),
      hasMany: true,
      filterOptions: {
        approvalStatus: { equals: 'approved' },
        billingStatus: { equals: 'unbilled' },
      },
    },
    { name: 'manualAmount', type: 'number', defaultValue: 0 },
    { name: 'retainerApplied', type: 'number', defaultValue: 0 },
    { name: 'issueDate', type: 'date', required: true },
    { name: 'dueDate', type: 'date', required: true },
    { name: 'subtotal', type: 'number', admin: { readOnly: true } },
    { name: 'taxPercentage', type: 'number', defaultValue: 11 },
    { name: 'taxAmount', type: 'number', admin: { readOnly: true } },
    { name: 'totalAmount', type: 'number', admin: { readOnly: true } },
    { name: 'balanceDue', type: 'number', admin: { readOnly: true } },
    {
      name: 'amountPaid',
      type: 'number',
      defaultValue: 0,
      admin: { description: 'Payments received to date; drives balanceDue.' },
    },
    {
      name: 'status',
      type: 'select',
      options: ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'],
      defaultValue: 'draft',
      index: true,
    },
    branchField,
  ],
}
