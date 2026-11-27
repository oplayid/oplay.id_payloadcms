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
 * Batasi pilihan relationship berdasarkan tenant aktif dan batas cabang.
 * `null` dari helper grant berarti tenant-wide; array kosong berarti tidak ada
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

/** Matter yang bisa dipilih untuk transaksi retainer. */
export async function legalMatterFilterOptions({ req }: FilterArgs): Promise<Where> {
  if (!req.user) return NO_MATCH

  const tenantID = await getRequestEffectiveTenantID(req)
  if (!tenantID) return NO_MATCH

  const clauses: Where[] = [{ tenant: { equals: tenantID } } as Where]
  const branch = branchScope(req, tenantID, 'branch')
  if (branch.denied) return NO_MATCH
  if (branch.clause) clauses.push(branch.clause)

  return { and: clauses }
}

/** User yang boleh dicatat sebagai pelaku activity. */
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
