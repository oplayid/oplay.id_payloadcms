import config from '@payload-config'
import { getPayload } from 'payload'

import { normalizeAppLocale } from '@/i18n/locales'
import { translate } from '@/i18n/messages'
import { hasCronBearer } from '@/lib/platform/jobAccess'

/**
 * GET /api/cron/reconcile-access
 *
 * Men-antrekan job pembangun ulang `users.tenants[]` dari keanggotaan dan
 * pemberian layanan yang kanonik. Tidak menulis mirror langsung dari route.
 */
export async function GET(request: Request): Promise<Response> {
  const locale = normalizeAppLocale(request.headers.get('x-locale'))
  if (!hasCronBearer(request)) {
    return Response.json({ error: translate(locale, 'errors.unauthorized') }, { status: 401 })
  }

  const payload = await getPayload({ config })

  try {
    const job = await payload.jobs.queue({
      task: 'rebuildAccessProjection',
      input: {},
      overrideAccess: true,
    })

    return Response.json({ queued: true, jobID: job?.id ?? null })
  } catch (error) {
    payload.logger.error({
      msg: translate(locale, 'errors.reconcileJobFailed'),
      err: error instanceof Error ? error.message : String(error),
    })
    return Response.json({ error: translate(locale, 'errors.reconcileJobFailed') }, { status: 500 })
  }
}
