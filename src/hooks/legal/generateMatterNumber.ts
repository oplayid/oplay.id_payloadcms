import type { CollectionBeforeChangeHook } from 'payload'
import { withSequenceLock } from './numberSequence'

const PREFIXES: Record<string, string> = {
  litigation: 'LIT',
  non_litigation: 'CORP',
  pro_bono: 'PB',
}

/** Payload 3.x resolves `count()` to `{ totalDocs }`; tolerate raw numbers too. */
function getTotal(result: unknown): number {
  if (typeof result === 'number') return result
  if (result && typeof result === 'object' && 'totalDocs' in result) {
    const total = (result as { totalDocs?: unknown }).totalDocs
    return typeof total === 'number' ? total : 0
  }
  return 0
}

export const generateMatterNumber: CollectionBeforeChangeHook = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data
  // Never overwrite a number supplied by a trusted import/manual override.
  if (data?.matterNumber) return data

  const prefix = PREFIXES[String(data?.matterType ?? '')] ?? 'CORP'
  const year = new Date().getFullYear()

  data.matterNumber = await withSequenceLock(`matter:${prefix}:${year}`, async () => {
    const result = await req.payload.count({
      collection: 'matters',
      where: { matterNumber: { like: `${prefix}/${year}/%` } },
      // Hitung seluruh dokumen, bukan hanya yang terlihat oleh actor scoped.
      overrideAccess: true,
      req, // Keep user/locale context and any active transaction.
    })

    const sequence = getTotal(result) + 1
    return `${prefix}/${year}/${String(sequence).padStart(3, '0')}`
  })

  return data
}
