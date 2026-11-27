import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import type { EmailAdapter } from 'payload'

export type EmailDriver = 'console' | 'smtp'

type NodemailerArgs = NonNullable<Parameters<typeof nodemailerAdapter>[0]>
type TransportOptions = NonNullable<NodemailerArgs['transportOptions']>

function trimmed(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Email tidak boleh diam-diam "berhasil" di produksi hanya karena adapter
 * console masih aktif. Operator memilih driver lewat EMAIL_DRIVER; bila tidak
 * diisi, SMTP_HOST yang menentukan.
 */
export function getEmailDriver(): EmailDriver {
  const explicit = trimmed(process.env.EMAIL_DRIVER).toLowerCase()

  if (!explicit) return trimmed(process.env.SMTP_HOST) ? 'smtp' : 'console'
  if (explicit === 'smtp') return 'smtp'
  if (explicit === 'console' || explicit === 'test' || explicit === 'mock') return 'console'

  throw new Error(`EMAIL_DRIVER "${explicit}" tidak dikenal. Gunakan smtp atau console.`)
}

export function isSmtpEmailConfigured(): boolean {
  if (getEmailDriver() !== 'smtp') return false
  return Boolean(trimmed(process.env.SMTP_HOST))
}

export function getDefaultFromAddress(): string {
  const configured = trimmed(process.env.EMAIL_FROM_ADDRESS)
  if (configured) return configured

  const domain = trimmed(process.env.PLATFORM_DOMAIN).replace(/^www\./, '')
  return domain && domain !== 'localhost' ? `no-reply@${domain}` : 'no-reply@oplay.id'
}

export function getDefaultFromName(): string {
  return trimmed(process.env.EMAIL_FROM_NAME) || trimmed(process.env.PLATFORM_NAME) || 'OPLAY.ID'
}

function stringifyRecipient(value: unknown): string {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) return value.map(stringifyRecipient).filter(Boolean).join(', ')
  if (value && typeof value === 'object' && 'address' in value) {
    const address = (value as { address?: unknown }).address
    return typeof address === 'string' ? address : ''
  }
  return ''
}

/**
 * Dipakai buildConfig. Adapter console sengaja tetap tersedia untuk lokal dan
 * CI, tetapi memberi peringatan keras di produksi agar tidak ada email yang
 * hilang tanpa jejak.
 */
export async function createEmailAdapter(): Promise<EmailAdapter> {
  const driver = getEmailDriver()
  const defaultFromAddress = getDefaultFromAddress()
  const defaultFromName = getDefaultFromName()
  const overrideRecipientAddress = trimmed(process.env.EMAIL_OVERRIDE_RECIPIENT) || undefined

  if (driver === 'console') {
    return ({ payload }) => ({
      name: 'console',
      defaultFromAddress,
      defaultFromName,
      sendEmail: async (message) => {
        const to = stringifyRecipient(message.to) || '-'
        payload.logger.warn({
          msg: `Email tidak dikirim (EMAIL_DRIVER=console). To: ${overrideRecipientAddress || to}, Subject: ${message.subject}`,
        })
        return undefined
      },
    })
  }

  const host = trimmed(process.env.SMTP_HOST)
  if (!host) {
    throw new Error('EMAIL_DRIVER=smtp tetapi SMTP_HOST kosong.')
  }

  const secureExplicit = trimmed(process.env.SMTP_SECURE).toLowerCase()
  const port = Number(trimmed(process.env.SMTP_PORT) || (secureExplicit === 'true' ? 465 : 587))
  const secure = secureExplicit === 'true' || (!secureExplicit && port === 465)
  const user = trimmed(process.env.SMTP_USER)
  const pass = trimmed(process.env.SMTP_PASSWORD || process.env.SMTP_PASS)

  const transportOptions: TransportOptions = {
    host,
    port: Number.isFinite(port) && port > 0 ? port : 587,
    secure,
    pool: true,
    ...(user || pass ? { auth: { user, pass } } : {}),
    ...(trimmed(process.env.SMTP_TLS_REJECT_UNAUTHORIZED).toLowerCase() === 'false'
      ? { tls: { rejectUnauthorized: false } }
      : {}),
  }

  const adapter = await nodemailerAdapter({
    defaultFromAddress,
    defaultFromName,
    transportOptions,
    // Verifikasi saat startup bisa menggagalkan build tanpa koneksi SMTP.
    // Pengiriman tetap memakai transport yang sama dan menghasilkan error nyata.
    skipVerify: trimmed(process.env.EMAIL_SKIP_VERIFY).toLowerCase() !== 'false',
    ...(overrideRecipientAddress ? { overrideRecipientAddress } : {}),
  })

  return adapter
}
