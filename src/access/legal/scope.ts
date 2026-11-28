import type { PayloadRequest } from 'payload'

import { resolveServiceRequestScope, terapkanBatasLayanan } from '../serviceScope'

/**
 * Nama lama dipertahankan agar modul Legal tidak perlu tahu bahwa batas
 * ruang kerja/cabang sekarang menjadi helper bersama ketiga layanan.
 */
export type LegalRequestScope = {
  ditolak: boolean
  tenantID: string | null
  branchID: string | null
  branchIDs: string[] | null
}

export async function resolveLegalRequestScope(
  req: PayloadRequest,
): Promise<LegalRequestScope> {
  const batas = await resolveServiceRequestScope(req, 'legal-cases')
  return {
    ditolak: batas.ditolak,
    tenantID: batas.tenantID,
    branchID: batas.branchID,
    branchIDs: batas.branchIDs,
  }
}

export function terapkanBatasLegal(args: {
  req: PayloadRequest
  accessKey?: string
  accessResult: unknown
  data?: Record<string, unknown>
}): Promise<unknown> {
  return terapkanBatasLayanan({ ...args, module: 'legal-cases' })
}
