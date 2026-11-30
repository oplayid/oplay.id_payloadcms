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
import { localizedLabel } from '@/i18n/messages'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import { clientPortalRelatedWhere } from '@/lib/legal/portalAccessTokens'
import {
  legalClientFilterOptions,
  legalMatterFilterOptions,
} from '@/lib/legal/relationshipFilters'
import { relationID } from '@/lib/platform/ids'
import type {
  Access,
  CollectionConfig,
  CollectionSlug,
  FieldAccess,
  PayloadRequest,
  Where,
} from 'payload'

const slug = (value: string): CollectionSlug => value as CollectionSlug
const TIDAK_ADA: Where = { id: { in: [] } } as Where

type RolePredicate = (input: any) => unknown

/**
 * Pembantu peran ditulis dalam dua bentuk: `(user) => boolean` atau gaya
 * `Access` Payload `({ req }) => boolean`. Keduanya diterima di sini.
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

const financeAtauPimpinan = (req: PayloadRequest): boolean =>
  isFinanceRole(req) || isPartner(req)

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
  financeAtauPimpinan(req) || isSeniorRole(req)

/** Pengacara senior hanya menyentuh faktur berstatus draf/terkirim. */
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

const canReadInvoices: Access = ({ req }) => {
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
    return clientPortalRelatedWhere(req.user, { and: [nonDraft, ownClient] })
  }
  if (isInternalRole(req)) {
    return nonDraft
  }
  return false
}

/** Kolom ekonomi hanya boleh ditulis keuangan/pimpinan. */
const onlyFinanceOrPartner: FieldAccess = ({ req }) => financeAtauPimpinan(req)

/** Kolom turunan dihitung hook; tidak boleh diisi dari luar. */
const onlySystem: FieldAccess = ({ req }) => Boolean(req.context?.trustedImport)

/** Status dapat diubah senior hanya ke draf/terkirim. */
const statusFieldAccess: FieldAccess = ({ req, siblingData }) => {
  if (financeAtauPimpinan(req)) return true
  if (!isSeniorRole(req)) return false
  const requested = siblingData?.status
  return typeof requested !== 'string' || requested === 'draft' || requested === 'sent'
}

/** Rincian tagihan harus berasal dari perkara yang sama pada faktur. */
const filterLineItem = async ({
  data,
}: {
  data: Record<string, unknown>
}): Promise<Where> => {
  const matterID = relationID(data?.matter)
  if (!matterID) return TIDAK_ADA
  return {
    and: [
      { approvalStatus: { equals: 'approved' } },
      { billingStatus: { equals: 'unbilled' } },
      { matter: { equals: matterID } },
    ],
  } as Where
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
    afterChange: [syncBillingStatus, catatPerubahanLegal('legal.invoice.changed')],
  },
  access: {
    admin: ({ req }) => isInternalRole(req),
    create: ({ req }) => financeAtauPimpinan(req),
    read: canReadInvoices,
    readVersions: canReadInvoices,
    update: async ({ req, id, data }) => {
      if (financeAtauPimpinan(req)) {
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
      access: { create: onlySystem, update: () => false },
    },
    {
      name: 'client',
      type: 'relationship',
      relationTo: slug('contacts'),
      required: true,
      filterOptions: legalClientFilterOptions,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'matter',
      type: 'relationship',
      relationTo: slug('matters'),
      required: true,
      filterOptions: legalMatterFilterOptions,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'billedActivities',
      type: 'relationship',
      relationTo: slug('activities'),
      hasMany: true,
      filterOptions: filterLineItem,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'billedExpenses',
      type: 'relationship',
      relationTo: slug('expenses'),
      hasMany: true,
      filterOptions: filterLineItem,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'manualAmount',
      type: 'number',
      defaultValue: 0,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'retainerApplied',
      type: 'number',
      defaultValue: 0,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    { name: 'issueDate', type: 'date', required: true },
    { name: 'dueDate', type: 'date', required: true },
    {
      name: 'subtotal',
      type: 'number',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'taxPercentage',
      type: 'number',
      defaultValue: 11,
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'taxAmount',
      type: 'number',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'totalAmount',
      type: 'number',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'balanceDue',
      type: 'number',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'amountPaid',
      type: 'number',
      defaultValue: 0,
      admin: { description: localizedLabel('admin.fields.amountPaid.description') },
      access: { create: onlyFinanceOrPartner, update: onlyFinanceOrPartner },
    },
    {
      name: 'status',
      type: 'select',
      options: ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
      defaultValue: 'draft',
      index: true,
      access: { create: statusFieldAccess, update: statusFieldAccess },
    },
    branchField,
  ],
}
