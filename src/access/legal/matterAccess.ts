import type { Access, FieldAccess, Where } from 'payload'

import { CLIENT_ACTIVE_MATTER_STATUS, portalGrantScope } from '@/lib/legal/portalAccessTokens'

import {
  LEGAL_ADMIN_ROLES,
  LEGAL_ASSOCIATE_ROLES,
  LEGAL_FINANCE_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  LEGAL_VIEWER_ROLES,
  canRequestAccessService,
  canRequestManageMatters,
  getClientProfileId,
  hasRequestServiceRole,
  isClient,
  isRequestLegalAssignment,
} from './roles'

export type LegalFieldAccessRules = {
  read: FieldAccess
  create: FieldAccess
  update: FieldAccess
}

/**
 * Associates and paralegals are confined to matters they lead or are staffed
 * on. `contains` is the Payload operator for a hasMany relationship.
 */
function teamMatterQuery(user: any): Where | null {
  if (user?.id === undefined || user?.id === null || user?.id === '') return null

  return {
    or: [
      { leadLawyer: { equals: user.id } },
      { assignedTeam: { contains: user.id } },
    ],
  }
}

/** Restricts clients to the single contact linked to their user profile. */
export function clientMatterQuery(user: any): Where | null {
  if (!isClient(user)) return null

  const clientProfileId = getClientProfileId(user)
  if (!clientProfileId) return null

  const clauses: Where[] = [
    { client: { equals: clientProfileId } },
    CLIENT_ACTIVE_MATTER_STATUS,
  ]

  // Klien dengan magic link hanya boleh membuka satu perkara yang tertera
  // pada grant. Akun klien biasa tidak membawa field ini.
  const grant = portalGrantScope(user)
  if (grant) clauses.push({ id: { equals: grant.matterID } } as Where)

  return { and: clauses }
}

export const matterReadAccess: Access = ({ req }) => {
  const user = req.user

  // Pimpinan, pengacara senior, keuangan, viewer, dan administrasi LBH/OBH
  // melihat seluruh perkara. Superadmin juga lolos lewat helper.
  if (
    hasRequestServiceRole(
      req,
      'legal-cases',
      ...LEGAL_LEADERSHIP_ROLES,
      ...LEGAL_SENIOR_ROLES,
      ...LEGAL_FINANCE_ROLES,
      ...LEGAL_VIEWER_ROLES,
      ...LEGAL_ADMIN_ROLES,
    )
  ) {
    return true
  }

  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_ASSOCIATE_ROLES, 'paralegal')) {
    return teamMatterQuery(user) ?? false
  }

  return clientMatterQuery(user) ?? false
}

export const matterCreateAccess: Access = ({ req }) => canRequestManageMatters(req)

export const matterUpdateAccess: Access = ({ req }) => {
  const user = req.user

  if (
    hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES, ...LEGAL_SENIOR_ROLES)
  ) {
    return true
  }
  // Administrasi LBH/OBH hanya mengubah penugasan klien/tim (dibatasi lagi
  // oleh hook pada koleksi Matters).
  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_ADMIN_ROLES)) return true
  if (hasRequestServiceRole(req, 'legal-cases', ...LEGAL_ASSOCIATE_ROLES, 'paralegal')) {
    return teamMatterQuery(user) ?? false
  }

  return false
}

export const matterDeleteAccess: Access = ({ req }) =>
  hasRequestServiceRole(req, 'legal-cases', ...LEGAL_LEADERSHIP_ROLES)

/** Visibilitas panel admin/navigasi: hanya pengguna dengan akses penuh Legal Management. */
export const matterAdminAccess: Access = ({ req }) => {
  if (canRequestAccessService(req, 'legal-cases')) return true
  return isRequestLegalAssignment(req)
}

/**
 * Administrasi tetap boleh membaca seluruh detail perkara. Pembatasan hanya
 * berlaku saat menulis: klien/penanggung jawab/tim boleh diubah, field lain
 * tidak. Dipisah per operasi karena field access Payload tidak menerima
 * `operation`, dan aturan baca tidak boleh menyembunyikan data dari
 * administrasi.
 */
const allow: FieldAccess = () => true
const denyAdministrativeWrite: FieldAccess = ({ req }) => !isRequestLegalAssignment(req)

const assignmentRules: LegalFieldAccessRules = {
  read: allow,
  create: allow,
  update: allow,
}

const restrictedRules: LegalFieldAccessRules = {
  read: allow,
  create: denyAdministrativeWrite,
  update: denyAdministrativeWrite,
}

export const matterClientFieldAccess = assignmentRules
export const matterLeadLawyerFieldAccess = assignmentRules
export const matterAssignedTeamFieldAccess = assignmentRules
export const matterRestrictedFieldAccess = restrictedRules
