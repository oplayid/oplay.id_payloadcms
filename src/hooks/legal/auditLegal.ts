import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

import { getRequestEffectiveTenantID } from '@/access/legal/roles'
import {
  writeAuditLog,
  type AuditAction,
} from '@/lib/platform/audit'
import { relationID } from '@/lib/platform/ids'

/**
 * Ringkasan dokumen yang aman untuk catatan jejak. Bidang sensitif tetap
 * disaring oleh `writeAuditLog`, tetapi membatasi isi lebih awal menjaga jejak
 * tetap ringan dan tidak menyimpan lampiran dokumen.
 */
const ringkas = (dokumen: unknown): Record<string, unknown> | undefined => {
  if (!dokumen || typeof dokumen !== 'object') return undefined
  const asli = dokumen as Record<string, unknown>
  const kunci = [
    'title',
    'status',
    'matter',
    'client',
    'leadLawyer',
    'assignedTeam',
    'assignedTo',
    'approvalStatus',
    'billingStatus',
    'invoiceNumber',
    'documentNumber',
    'isSharedWithClient',
    'amount',
    'totalAmount',
    'amountPaid',
    'balanceDue',
    'transactionType',
    'reminderSent',
  ]
  const hasil: Record<string, unknown> = {}
  for (const nama of kunci) {
    if (asli[nama] !== undefined) hasil[nama] = asli[nama]
  }
  return hasil
}

async function tenantDokumen(dokumen: unknown, req: Parameters<CollectionAfterChangeHook>[0]['req']) {
  const dariDokumen = relationID((dokumen as Record<string, unknown> | null)?.tenant)
  return dariDokumen ?? (await getRequestEffectiveTenantID(req))
}

/** Pemicu pencatatan jejak untuk perubahan dokumen Legal. */
export function catatPerubahanLegal(aksi: AuditAction): CollectionAfterChangeHook {
  return async ({ collection, doc, previousDoc, operation, req }) => {
    if (req.context?.skipAuditLog === true) return

    await writeAuditLog({
      action: aksi,
      tenant: await tenantDokumen(doc, req),
      targetCollection: collection.slug,
      targetID: doc.id,
      before: operation === 'update' ? ringkas(previousDoc) : undefined,
      after: ringkas(doc),
      req,
    })
  }
}

/** Pemicu pencatatan jejak untuk penghapusan dokumen Legal. */
export function catatPenghapusanLegal(aksi: AuditAction): CollectionAfterDeleteHook {
  return async ({ collection, doc, req }) => {
    if (req.context?.skipAuditLog === true) return

    await writeAuditLog({
      action: aksi,
      tenant: await tenantDokumen(doc, req),
      targetCollection: collection.slug,
      targetID: doc.id,
      before: ringkas(doc),
      req,
    })
  }
}
