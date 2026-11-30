import type { Access, FieldAccess } from 'payload'
import type { User } from '@/payload-types'

import {
  getUserTenantIDs as getTenantIDsFromRoles,
  hasRequestManagerServiceRole,
  isRequestTenantOwner,
} from '@/access/legal/roles'
import { impersonationAllowsControlPlane } from '@/lib/platform/impersonationTokens'

/**
 * Superadmin ditentukan HANYA oleh field `role` (tersimpan di JWT).
 *
 * Dulu ada fallback berdasarkan `SUPERADMIN_EMAILS`. Itu dihapus karena user
 * biasa diizinkan mengubah email sendiri — sehingga email dapat dipakai untuk
 * eskalasi privilege. Untuk memulihkan akses, gunakan script
 * `pnpm promote:superadmin --email=<email>` (butuh akses DB/CLI).
 */
export function isSuperAdmin(user: unknown): boolean {
  if (!user) return false

  const typed = user as Partial<User>
  return typed.role === 'superadmin'
}

export function getUserTenantIDs(user: User | null | undefined): string[] {
  return getTenantIDsFromRoles(user)
}

export function userHasTenantAccess(
  user: User | null | undefined,
  tenantID: string | undefined | null,
): boolean {
  if (!user) return false
  if (!tenantID) return false
  // Superadmin perlu keanggotaan eksplisit (atau impersonasi yang sudah
  // disuntikkan afterRead) untuk bertindak di dalam tenant.
  return getUserTenantIDs(user).includes(tenantID)
}

export const superAdminOnly: Access = ({ req }) =>
  isSuperAdmin(req.user as User | null) && impersonationAllowsControlPlane(req.user)

/**
 * Query pembatas dokumen tenant: superadmin melihat semua, user biasa hanya
 * tenant tempat ia terdaftar sebagai anggota.
 */
export function tenantScopeForUser(
  user: User | null | undefined,
): true | false | { id: { in: string[] } } {
  if (!user) return false
  if (isSuperAdmin(user)) return true

  const ids = getUserTenantIDs(user)
  if (ids.length === 0) return false

  return { id: { in: ids } }
}

export const tenantScope: Access = ({ req }) =>
  tenantScopeForUser(req.user as User | null)

/**
 * Query pembatas dokumen yang punya field relasi `tenant` (events, guests, ...).
 * Berbeda dengan `tenantScopeForUser` yang membatasi dokumen koleksi `tenants`.
 */
export function tenantContentScopeForUser(
  user: User | null | undefined,
): true | false | { tenant: { in: string[] } } {
  if (!user) return false

  const ids = getUserTenantIDs(user)
  if (ids.length === 0) return false

  // Termasuk superadmin: wewenang tenant tidak diwariskan dari role platform.
  return { tenant: { in: ids } }
}

export const tenantContentScope: Access = ({ req }) =>
  tenantContentScopeForUser(req.user as User | null)

export const authenticated: Access = ({ req }) => Boolean(req.user)

/**
 * Web Builder tidak punya peran staf. Wewenangnya melekat pada `owner` dan
 * `branch_manager` sesuai cakupannya, bukan pada grant tersimpan.
 */
export const webEditorAccess: Access = ({ req }) =>
  hasRequestManagerServiceRole(req, 'web-builder')

/**
 * Aset shared dipakai lintas core. Sesi impersonasi dengan scope layanan boleh
 * membacanya, tetapi tidak boleh mengubahnya lewat REST/admin/dashboard.
 */
export const sharedAssetEditorAccess: Access = ({ req }) =>
  impersonationAllowsControlPlane(req.user) &&
  hasRequestManagerServiceRole(req, 'web-builder')

/** Konfigurasi tenant (identitas/redirect) hanya untuk superadmin/owner tenant. */
export const webOwnerAccess: Access = ({ req }) =>
  impersonationAllowsControlPlane(req.user) && isRequestTenantOwner(req)

/** E-Commerce mengikuti peran pengelola tenant yang sama, termasuk inquiry. */
export const catalogEditorAccess: Access = ({ req }) =>
  hasRequestManagerServiceRole(req, 'ecommerce-catalog')

/** Alias kompatibilitas; inquiries kini memakai role marketing yang sama. */
export const catalogOwnerAccess: Access = catalogEditorAccess

export const superAdminFieldOnly: FieldAccess = ({ req }) =>
  isSuperAdmin(req.user as User | null) && impersonationAllowsControlPlane(req.user)

export const authenticatedFieldOnly: FieldAccess = ({ req }) => Boolean(req.user)
