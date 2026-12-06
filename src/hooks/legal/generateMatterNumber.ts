import type { CollectionBeforeChangeHook } from 'payload'
import { zonedYear } from '@/lib/datetime'
import { withSequenceLock } from './numberSequence'

const PREFIXES: Record<string, string> = {
  litigation: 'LIT',
  non_litigation: 'CORP',
  pro_bono: 'PB',
}

/** Payload 3.x mengembalikan `{ totalDocs }`; angka mentah tetap ditoleransi. */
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

  // Nomor hanya boleh ditentukan oleh import terpercaya. Nilai dari klien
  // dibuang agar tidak ada nomor yang dibakar atau sengaja dibenturkan.
  if (!req.context?.trustedImport && data?.matterNumber) {
    delete data.matterNumber
  }
  if (data?.matterNumber) return data

  const prefix = PREFIXES[String(data?.matterType ?? '')] ?? 'CORP'
  const year = zonedYear(new Date())

  data.matterNumber = await withSequenceLock(`matter:${prefix}:${year}`, async () => {
    const result = await req.payload.count({
      collection: 'matters',
      where: { matterNumber: { like: `${prefix}/${year}/%` } },
      // Hitung seluruh dokumen, bukan hanya yang terlihat oleh actor terbatas.
      overrideAccess: true,
      req, // Mempertahankan konteks pengguna, bahasa, dan transaksi aktif.
    })

    const sequence = getTotal(result) + 1
    return `${prefix}/${year}/${String(sequence).padStart(3, '0')}`
  })

  return data
}
