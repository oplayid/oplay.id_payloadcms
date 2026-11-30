import { userHasTenantAccess } from '@/access'
import { getUserServiceGrants, isManagerServiceGrant } from '@/access/legal/roles'
import { relationID } from '@/lib/platform/ids'
import type { User } from '@/payload-types'

/**
 * Live Preview Web Builder bukan sekadar keanggotaan tenant. Draft halaman,
 * undangan disabled, dan acara unpublished hanya boleh dibuka oleh pengelola
 * tenant/cabang yang bersangkutan.
 *
 * Wewenang bercakupan cabang harus membawa `branchID` yang cocok; tanpa konteks
 * cabang, akses ditolak, bukan jatuh ke "ada akses di tenant mana pun".
 * Sesi impersonasi scoped tetap memenuhi syarat bila wewenang Web Builder
 * disuntikkan untuk tenant sesi; scope layanan lain tidak memberi izin ini.
 */
export function canPreviewWebBuilder(
  user: User | null | undefined,
  tenantID: string | null | undefined,
  branchID?: string | null,
): boolean {
  if (!user || !tenantID) return false
  if (!userHasTenantAccess(user, tenantID)) return false

  const normalizedBranchID = relationID(branchID)
  return getUserServiceGrants(user, 'web-builder', tenantID).some((grant) => {
    if (!isManagerServiceGrant(grant)) return false
    if (grant.scope === 'tenant') return true
    return Boolean(normalizedBranchID && grant.branchID === normalizedBranchID)
  })
}
