import { NextResponse } from 'next/server'

import { getEmailDriver } from '@/lib/email'

/**
 * Liveness probe untuk Docker HEALTHCHECK / Coolify.
 *
 * Sengaja tidak menyentuh database: pemeriksaan DB membuat health check gagal
 * saat MongoDB sedang restart dan menyebabkan container di-restart berulang.
 * Endpoint ini juga dipakai load balancer untuk mengetahui proses Next sudah
 * siap menerima request.
 */
export const dynamic = 'force-dynamic'

export function GET() {
  let emailDriver = 'unknown'
  try {
    emailDriver = getEmailDriver()
  } catch {
    emailDriver = 'invalid'
  }

  const healthy = emailDriver !== 'invalid'

  return NextResponse.json(
    {
      status: healthy ? 'ok' : 'degraded',
      version: process.env.APP_VERSION || '1.0.0',
      emailDriver,
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: { 'Cache-Control': 'no-store' },
    },
  )
}
