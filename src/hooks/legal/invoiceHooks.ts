import type { CollectionAfterChangeHook, CollectionBeforeChangeHook, CollectionSlug } from 'payload'

import { zonedYear } from '@/lib/datetime'
import { relationID } from '@/lib/platform/ids'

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

/** Menerima baik ID relasi maupun dokumen yang sudah di-populate. */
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

/** INV/TAHUN/NNNN, bernomor per tahun. */
export const generateInvoiceNumber: CollectionBeforeChangeHook = async ({ data, operation, req }) => {
  if (operation === 'create' && !req.context?.trustedImport && data?.invoiceNumber) {
    delete data.invoiceNumber
  }
  if (operation === 'create' && !data?.invoiceNumber) {
    const year = zonedYear(new Date())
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
 * Menghitung subtotal, pajak, total, dan saldo dari aktivitas serta pengeluaran
 * yang disetujui pada perkara yang sama. Seluruh nilai dibulatkan dua desimal
 * dan penerapan retainer tidak boleh membuat subtotal negatif.
 */
export const calculateInvoiceTotals: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  const activityIds = toIds(data?.billedActivities)
  const expenseIds = toIds(data?.billedExpenses)

  let matterID = relationID(data?.matter ?? (originalDoc as { matter?: unknown } | undefined)?.matter)
  if (!matterID && originalDoc?.id) {
    try {
      const saatIni = await req.payload.findByID({
        collection: INVOICES_SLUG,
        id: originalDoc.id,
        depth: 0,
        overrideAccess: true,
        req,
      })
      matterID = relationID((saatIni as { matter?: unknown } | null)?.matter)
    } catch {
      matterID = null
    }
  }

  // Rincian faktur hanya dihitung bila berasal dari perkara yang sama.
  let activitiesAmount = 0
  if (activityIds.length > 0 && matterID) {
    const { docs } = await req.payload.find({
      collection: ACTIVITIES_SLUG,
      where: { and: [{ id: { in: activityIds } }, { matter: { equals: matterID } }] } as never,
      limit: 1000,
      depth: 0,
      overrideAccess: true,
      req,
    })

    for (const doc of docs) {
      const activity = doc as BilledRecord
      // Hanya aktivitas berstatus Disetujui yang ditagihkan. Status penagihan
      // sengaja tidak dipakai di sini karena setelah faktur dikirim hook akan
      // menandainya sebagai `invoiced`; menyimpan ulang faktur tidak boleh
      // menghilangkan nilai yang sudah tercatat.
      if (activity.approvalStatus === 'approved') {
        activitiesAmount += toNumber(activity.durationHours) * toNumber(activity.appliedRate)
      }
    }
  }

  let expensesAmount = 0
  if (expenseIds.length > 0 && matterID) {
    const { docs } = await req.payload.find({
      collection: EXPENSES_SLUG,
      where: { and: [{ id: { in: expenseIds } }, { matter: { equals: matterID } }] } as never,
      limit: 1000,
      depth: 0,
      overrideAccess: true,
      req,
    })

    for (const doc of docs) {
      const expense = doc as BilledRecord
      // Alasan sama seperti aktivitas: keanggotaan faktur ditentukan relasi.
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

/** Menandai catatan sumber sebagai ditagihkan atau lunas/dibayar ulang. */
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
  const matterID = relationID((doc as { matter?: unknown } | null)?.matter)
  const isPaid = status === 'paid'
  const activityStatus: BillingStatus = isPaid ? 'paid' : 'invoiced'
  const expenseStatus: BillingStatus = isPaid ? 'reimbursed' : 'invoiced'

  if (activityIds.length > 0 && matterID) {
    await req.payload.update({
      collection: ACTIVITIES_SLUG,
      where: { and: [{ id: { in: activityIds } }, { matter: { equals: matterID } }] } as never,
      data: { billingStatus: activityStatus } as never,
      overrideAccess: true,
      req,
      context: { skipBillingSync: true, skipLegalBranchCheck: true },
    })
  }

  if (expenseIds.length > 0 && matterID) {
    await req.payload.update({
      collection: EXPENSES_SLUG,
      where: { and: [{ id: { in: expenseIds } }, { matter: { equals: matterID } }] } as never,
      data: { billingStatus: expenseStatus } as never,
      overrideAccess: true,
      req,
      context: { skipBillingSync: true, skipLegalBranchCheck: true },
    })
  }

  return doc
}
