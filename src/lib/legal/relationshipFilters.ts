import {
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  getRequestBranchID,
  getRequestEffectiveTenantID,
  getServiceAccessibleBranchIDs,
  hasRequestServiceRole,
  isSuperAdmin,
} from '@/access/legal/roles'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'
import type { PayloadRequest, Where } from 'payload'

type FilterArgs = { req: PayloadRequest }

const NO_MATCH: Where = { id: { in: [] } } as Where

function isControlPlane(user: unknown): boolean {
  return isSuperAdmin(user) && impersonationAllowsControlPlane(user)
}

/**
 * Batasi pilihan relasi berdasarkan ruang kerja aktif dan batas cabang.
 * `null` dari helper grant berarti seluruh ruang kerja; array kosong berarti tidak ada
 * cabang yang boleh diakses.
 */
function branchScope(
  req: PayloadRequest,
  tenantID: string,
  fieldPath: string,
): { clause?: Where; denied?: boolean } {
  if (isControlPlane(req.user)) return {}

  const accessible = getServiceAccessibleBranchIDs(req, 'legal-cases', tenantID)
  const requested = getRequestBranchID(req)

  if (requested) {
    if (accessible && !accessible.includes(requested)) return { denied: true }
    return { clause: { [fieldPath]: { equals: requested } } as Where }
  }

  if (accessible) {
    if (accessible.length === 0) return { denied: true }
    return { clause: { [fieldPath]: { in: accessible } } as Where }
  }

  return {}
}

/**
 * Penyaring umum untuk relasi dokumen hukum: ruang kerja aktif dan batas
 * cabang grant. Dipakai untuk perkara, kontak, dokumen, dan faktur.
 */
export async function legalScopedFilterOptions({ req }: FilterArgs): Promise<Where> {
  if (!req.user) return NO_MATCH

  const tenantID = await getRequestEffectiveTenantID(req)
  if (!tenantID) return NO_MATCH

  const clauses: Where[] = [{ tenant: { equals: tenantID } } as Where]
  const branch = branchScope(req, tenantID, 'branch')
  if (branch.denied) return NO_MATCH
  if (branch.clause) clauses.push(branch.clause)

  return { and: clauses }
}

/** Perkara yang bisa dipilih untuk transaksi retainer. */
export const legalMatterFilterOptions = legalScopedFilterOptions

/** Kontak yang bertanda klien dan masih berada dalam batas aktif. */
export async function legalClientFilterOptions(args: FilterArgs): Promise<Where> {
  return { and: [await legalScopedFilterOptions(args), { category: { equals: 'client' } }] }
}

/** Pengguna yang boleh dicatat sebagai pelaku aktivitas. */
export async function legalActivityUserFilterOptions({ req }: FilterArgs): Promise<Where> {
  if (!req.user) return NO_MATCH

  const self: Where = { id: { equals: String(req.user.id) } } as Where
  const tenantID = await getRequestEffectiveTenantID(req)
  if (!tenantID) return self

  const broad =
    isControlPlane(req.user) ||
    hasRequestServiceRole(
      req,
      'legal-cases',
      ...LEGAL_LEADERSHIP_ROLES,
      ...LEGAL_SENIOR_ROLES,
      ...LEGAL_FINANCE_ROLES,
    )
  if (!broad) return self

  const clauses: Where[] = [{ 'tenants.tenant': { equals: tenantID } } as Where]
  const branch = branchScope(req, tenantID, 'tenants.branch')
  if (branch.denied) return self
  if (branch.clause) clauses.push(branch.clause)

  return { and: clauses }
}

/** Nama umum untuk penyaring pengguna pada semua relasi penugasan hukum. */
export const legalUserFilterOptions = legalActivityUserFilterOptions
