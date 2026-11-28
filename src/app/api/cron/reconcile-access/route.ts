import config from '@payload-config'
import { getPayload } from 'payload'

import { translate } from '@/i18n/messages'

/**
 * GET /api/cron/reconcile-access
 *
 * Men-antrekan job pembangun ulang `users.tenants[]` dari keanggotaan dan
 * pemberian layanan yang kanonik. Tidak menulis mirror langsung dari route.
 */
export async function GET(request: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET
  const authorization = request.headers.get('authorization') ?? ''

  if (!cronSecret || authorization !== `Bearer ${cronSecret}`) {
    return Response.json({ error: translate('id', 'errors.unauthorized') }, { status: 401 })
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
      msg: translate('id', 'errors.reconcileJobFailed'),
      err: error instanceof Error ? error.message : String(error),
    })
    return Response.json({ error: translate('id', 'errors.reconcileJobFailed') }, { status: 500 })
  }
}
