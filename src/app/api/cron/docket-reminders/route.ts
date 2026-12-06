import config from '@payload-config'
import { getPayload } from 'payload'
import type { CollectionSlug } from 'payload'

import { normalizeAppLocale } from '@/i18n/locales'
import { translate } from '@/i18n/messages'
import { resolveTenantTimezone } from '@/lib/datetime'
import { isSmtpEmailConfigured } from '@/lib/email'
import { formatDateTimeID } from '@/lib/legal/formatters'
import { hasCronBearer } from '@/lib/platform/jobAccess'
import { resolveTenantEmailIdentity } from '@/lib/platform/tenantEmail'

const SEVENTY_TWO_HOURS = 72 * 60 * 60 * 1000

type PersonDoc = {
  id?: string | number
  email?: unknown
}

type MatterDoc = {
  id?: string | number
  title?: unknown
}

type DocketDoc = {
  id: string | number
  title?: unknown
  startDateTime?: unknown
  matter?: unknown
  pic?: unknown
  tenant?: unknown
}

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const asId = (value: unknown): string | null => {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined ? null : String(id)
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

const asDate = (value: unknown): Date | null => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }
  return null
}

/** Singkatan zona (WIB/WITA/WIT) untuk melengkapi jam di email. */
const timezoneLabel = (date: Date, timeZone: string, locale: string): string => {
  try {
    const parts = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'id-ID', {
      timeZone,
      timeZoneName: 'short',
    }).formatToParts(date)
    return parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
  } catch {
    return ''
  }
}

/**
 * GET /api/cron/docket-reminders
 * Dilindungi `CRON_SECRET`; mencari agenda dalam 72 jam ke depan yang belum
 * diingatkan, mengirim surat elektronik dengan usaha terbaik, lalu menandai
 * masing-masing sebagai sudah diingatkan.
 */
export async function GET(request: Request): Promise<Response> {
  const locale = normalizeAppLocale(request.headers.get('x-locale'))
  if (!hasCronBearer(request)) {
    return Response.json({ error: translate(locale, 'errors.unauthorized') }, { status: 401 })
  }

  const payload = await getPayload({ config })
  const emailConfigured = isSmtpEmailConfigured()
  const now = new Date()
  const horizon = new Date(now.getTime() + SEVENTY_TWO_HOURS)

  try {
    const { docs } = await payload.find({
      collection: 'dockets' as CollectionSlug,
      where: {
        and: [
          { startDateTime: { greater_than_equal: now.toISOString() } },
          { startDateTime: { less_than_equal: horizon.toISOString() } },
          { reminderSent: { equals: false } },
        ],
      },
      limit: 1000,
      depth: 1,
    })

    const reminders: Array<{
      docketId: string
      matterId: string | null
      matterTitle: string
      title: string
      startDateTime: string
      hoursUntil: number
      recipients: string[]
      emailSent: boolean
      emailError: string | null
    }> = []

    for (const doc of docs) {
      const docket = doc as DocketDoc
      const startsAt = asDate(docket.startDateTime)
      const matter = docket.matter && typeof docket.matter === 'object' ? (docket.matter as MatterDoc) : null
      const matterId = asId(docket.matter)
      const title = asText(docket.title)
      const matterTitle = asText(matter?.title)
      const hoursUntil = startsAt
        ? Math.round(((startsAt.getTime() - now.getTime()) / 3_600_000) * 10) / 10
        : 0

      // `depth: 1` biasanya mengisi penanggung jawab; terima juga ID mentah.
      const picEntries = Array.isArray(docket.pic) ? docket.pic : []
      const recipients = picEntries
        .map((person) => (person && typeof person === 'object' && 'email' in person ? asText((person as PersonDoc).email) : ''))
        .filter(Boolean)

      const picIds = picEntries
        .filter(
          (person) =>
            !(
              person &&
              typeof person === 'object' &&
              'email' in person &&
              asText((person as PersonDoc).email)
            ),
        )
        .map((person) => asId(person))
        .filter((id): id is string => id !== null)
      if (picIds.length > 0) {
        try {
          const users = await payload.find({
            collection: 'users' as CollectionSlug,
            where: { id: { in: picIds } },
            limit: 1000,
            depth: 0,
          })
          for (const user of users.docs) {
            const email = asText((user as PersonDoc).email)
            if (email && !recipients.includes(email)) {
              recipients.push(email)
            }
          }
        } catch (error) {
          payload.logger.error({
            msg: translate(locale, 'email.docket.unresolvedPicLog'),
            err: error instanceof Error ? error.message : String(error),
          })
        }
      }

      const fallbackEmail = asText(process.env.DOCKET_REMINDER_EMAIL)
      if (fallbackEmail && recipients.length === 0) {
        recipients.push(fallbackEmail)
      }

      let emailSent = false
      let emailError: string | null = null

      if (recipients.length > 0 && startsAt && emailConfigured) {
        const identity = await resolveTenantEmailIdentity(payload, docket.tenant)
        const timeZone = resolveTenantTimezone(docket.tenant)
        const startsAtText = [
          formatDateTimeID(startsAt, locale, timeZone),
          timezoneLabel(startsAt, timeZone, locale),
        ]
          .filter(Boolean)
          .join(' ')
        try {
          await payload.sendEmail({
            ...(identity ? { from: identity.from, replyTo: identity.replyTo } : {}),
            to: recipients.join(', '),
            subject: translate(locale, 'email.docket.subject', {
              title: title || translate(locale, 'email.docket.fallbackTitle'),
            }),
            text: [
              `${translate(locale, 'email.docket.matterLabel')}: ${matterTitle || matterId || '-'}`,
              `${translate(locale, 'email.docket.eventLabel')}: ${title || '-'}`,
              `${translate(locale, 'email.docket.startsAtLabel')}: ${startsAtText}`,
              `${translate(locale, 'email.docket.timeRemainingLabel')}: ${hoursUntil} ${translate(locale, 'email.docket.hoursUnit')}`,
            ].join('\n'),
          })
          emailSent = true
        } catch (error) {
          emailError = error instanceof Error ? error.message : String(error)
          payload.logger.error({
            msg: translate(locale, 'email.docket.emailFailedLog'),
            docketId: docket.id,
            err: emailError,
          })
        }
      } else if (recipients.length > 0 && startsAt) {
        payload.logger.warn({
          msg: translate(locale, 'email.docket.noSmtpLog'),
          docketId: docket.id,
        })
      }

      // Jangan menandai terkirim saat email gagal, agar cron berikutnya bisa
      // mencoba ulang. Tanpa penerima atau tanpa tanggal, tidak ada yang bisa
      // dikirim sehingga flag ditutup untuk menghindari loop.
      if (!startsAt || recipients.length === 0 || emailSent) {
        await payload.update({
          collection: 'dockets' as CollectionSlug,
          id: docket.id,
          data: { reminderSent: true } as never,
        })
      }

      reminders.push({
        docketId: String(docket.id),
        matterId,
        matterTitle,
        title,
        startDateTime: startsAt ? startsAt.toISOString() : asText(docket.startDateTime),
        hoursUntil,
        recipients,
        emailSent,
        emailError,
      })
    }

    return Response.json({
      reminded: reminders.length,
      emailConfigured,
      reminders,
    })
  } catch (error) {
    payload.logger.error({
      msg: translate(locale, 'errors.docketJobFailed'),
      err: error instanceof Error ? error.message : String(error),
    })
    return Response.json({ error: translate(locale, 'errors.docketJobFailed') }, { status: 500 })
  }
}
