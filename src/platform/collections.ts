import {
  AuditLogs,
  ImpersonationSessions,
  ServiceGrants,
  TenantMemberships,
} from '@/collections/platform'
import { Branches } from '@/collections/shared/Branches'
import { Media } from '@/collections/shared/Media'
import { Members } from '@/collections/shared/Members'
import { Redirects } from '@/collections/shared/Redirects'
import { Tenants } from '@/collections/shared/Tenants'
import { Users } from '@/collections/shared/Users'

/**
 * Control plane + shared layer. Koleksi ini sengaja tidak digate oleh
 * `enabledModules`: superadmin mengelola identitas, keanggotaan, dan aset
 * bersama, sementara scope tenant tetap diatur oleh plugin/akses.
 */
export const CONTROL_PLANE_COLLECTIONS = [
  Users,
  Media,
  Tenants,
  Redirects,
  Members,
  Branches,
  AuditLogs,
  ImpersonationSessions,
  TenantMemberships,
  ServiceGrants,
] as const
