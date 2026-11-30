import { timingSafeEqual } from 'node:crypto'

import { superAdminOnly } from '@/access'

type JobRequest = {
  headers?: { get?: (name: string) => string | null } | null
  user?: unknown
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

/** Cron memakai bearer secret; perbandingan harus tahan timing attack. */
export function hasCronBearer(req: JobRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? ''
  if (!secret) return false

  const authorization = req.headers?.get?.('authorization') ?? ''
  return safeEqual(authorization, `Bearer ${secret}`)
}

/**
 * Antarmuka jobs (/api/payload-jobs/*) bukan untuk user login biasa. Hanya
 * superadmin penuh atau cron dengan secret yang boleh menjalankan, mengantrekan,
 * dan membatalkan job.
 */
export function jobControlAccess({ req }: { req: JobRequest }): boolean {
  if (superAdminOnly({ req } as never)) return true
  return hasCronBearer(req)
}
