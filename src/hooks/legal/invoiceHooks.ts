import type { CollectionAfterChangeHook, CollectionBeforeChangeHook, CollectionSlug } from 'payload'
import { withSequenceLock } from './numberSequence'

const ACTIVITIES_SLUG = 'activities' as CollectionSlug
const EXPENSES_SLUG = 'expenses' as CollectionSlug
const INVOICES_SLUG = 'invoices' as CollectionSlug

type BillingStatus = 'unbilled' | 'invoiced' | 'paid' | 'reimbursed'

type BilledRecord = {
  approvalStatus?: unknown
  billingStatus?: unknown
  durationHours?: unknown
  appliedRate?: unknown
  amount?: unknown
}

/** Accepts both unpopulated relationship IDs and already-populated documents. */
const toIds = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .map((entry) => {
      if (entry === null || entry === undefined) {
        return null
      }
      if (typeof entry === 'object' && 'id' in entry) {
        const id = (entry as { id?: unknown }).id
        return id === null || id === undefined ? null : String(id)
      }
      if (typeof entry === 'string' || typeof entry === 'number') {
        return String(entry)
      }
      return null
    })
    .filter((id): id is string => id !== null)
}

const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100

const toNumber = (value: unknown): number => {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

/** INV/YEAR/NNNN, numbered per year. */
export const generateInvoiceNumber: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation === 'create' && !data?.invoiceNumber) {
    const year = new Date().getFullYear()
    data.invoiceNumber = await withSequenceLock(`invoice:${year}`, async () => {
      const { totalDocs } = await req.payload.count({
        collection: INVOICES_SLUG,
        where: { invoiceNumber: { like: `INV/${year}/%` } },
        // Nomor harus unik secara global, terlepas dari scope pembuatnya.
        overrideAccess: true,
        req,
      })

      return `INV/${year}/${String(totalDocs + 1).padStart(4, '0')}`
    })
  }

  return data
}

/**
 * Pulls approved + still-unbilled activities and expenses into the invoice and
 * derives subtotal / tax / total / balance. All monetary values are rounded to
 * two decimals; applying a retainer can never make a subtotal negative.
 */
export const calculateInvoiceTotals: CollectionBeforeChangeHook = async ({ data, req }) => {
  const activityIds = toIds(data?.billedActivities)
  const expenseIds = toIds(data?.billedExpenses)

  let activitiesAmount = 0
  if (activityIds.length > 0) {
    const { docs } = await req.payload.find({
      collection: ACTIVITIES_SLUG,
      where: { id: { in: activityIds } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
      req,
    })

    for (const doc of docs) {
      const activity = doc as BilledRecord
      // Only approved activities are billable. Billing status is intentionally
      // ignored here: after an invoice is sent, syncBillingStatus marks these
      // same records as `invoiced`; re-saving the invoice must not zero it out.
      if (activity.approvalStatus === 'approved') {
        activitiesAmount += toNumber(activity.durationHours) * toNumber(activity.appliedRate)
      }
    }
  }

  let expensesAmount = 0
  if (expenseIds.length > 0) {
    const { docs } = await req.payload.find({
      collection: EXPENSES_SLUG,
      where: { id: { in: expenseIds } },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
      req,
    })

    for (const doc of docs) {
      const expense = doc as BilledRecord
      // Same rationale as activities: relationship IDs define invoice membership.
      if (expense.approvalStatus === 'approved') {
        expensesAmount += toNumber(expense.amount)
      }
    }
  }

  const rawSubtotal =
    activitiesAmount +
    expensesAmount +
    toNumber(data?.manualAmount) -
    toNumber(data?.retainerApplied)
  const subtotal = roundMoney(Math.max(0, rawSubtotal))
  const taxAmount = roundMoney((subtotal * toNumber(data?.taxPercentage)) / 100)
  const totalAmount = roundMoney(subtotal + taxAmount)
  const balanceDue = roundMoney(Math.max(0, totalAmount - toNumber(data?.amountPaid)))

  data.subtotal = subtotal
  data.taxAmount = taxAmount
  data.totalAmount = totalAmount
  data.balanceDue = balanceDue

  return data
}

const BILLABLE_INVOICE_STATUSES = new Set(['sent', 'partially_paid', 'paid'])

/** Marks the source records as invoiced (or paid/reimbursed once settled). */
export const syncBillingStatus: CollectionAfterChangeHook = async ({ doc, req, context }) => {
  if (context?.skipBillingSync === true) {
    return doc
  }

  const status = typeof doc?.status === 'string' ? doc.status : ''
  if (!BILLABLE_INVOICE_STATUSES.has(status)) {
    return doc
  }

  const activityIds = toIds(doc?.billedActivities)
  const expenseIds = toIds(doc?.billedExpenses)
  const isPaid = status === 'paid'
  const activityStatus: BillingStatus = isPaid ? 'paid' : 'invoiced'
  const expenseStatus: BillingStatus = isPaid ? 'reimbursed' : 'invoiced'

  if (activityIds.length > 0) {
    await req.payload.update({
      collection: ACTIVITIES_SLUG,
      where: { id: { in: activityIds } },
      data: { billingStatus: activityStatus } as never,
      overrideAccess: true,
      req,
      context: { skipBillingSync: true },
    })
  }

  if (expenseIds.length > 0) {
    await req.payload.update({
      collection: EXPENSES_SLUG,
      where: { id: { in: expenseIds } },
      data: { billingStatus: expenseStatus } as never,
      overrideAccess: true,
      req,
      context: { skipBillingSync: true },
    })
  }

  return doc
}
