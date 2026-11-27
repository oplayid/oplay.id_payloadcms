import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'

import { getProtocolForHost } from './webbuilder/urls'
import { normalizeCustomDomain } from './webbuilder/tenantIdentity'

/**
 * State OAuth dan tiket sesi SSO dienkripsi AES-256-GCM memakai PAYLOAD_SECRET.
 * Token Payload tidak pernah dikirim plaintext lewat URL / cookie host lain.
 */

const STATE_KIND = 'sso-start'
const TICKET_KIND = 'sso-ticket'
const ALGORITHM = 'aes-256-gcm'

export type SSOStartState = {
  kind: typeof STATE_KIND
  nonce: string
  returnOrigin: string
  returnHost: string
  codeVerifier: string
  redirect: string | null
  exp: number
}

export type SSOSessionTicket = {
  kind: typeof TICKET_KIND
  token: string
  email: string
  role?: string | null
  destination: string
  returnOrigin: string
  returnHost: string
  nonce: string
  jti: string
  exp: number
}

function secretKey(): Buffer {
  const secret = (process.env.PAYLOAD_SECRET || '').trim()
  if (!secret) throw new Error('PAYLOAD_SECRET wajib diisi untuk alur SSO multi-domain.')
  return createHash('sha256').update(secret).digest()
}

function encrypt(value: unknown): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGORITHM, secretKey(), iv)
  const payload = Buffer.from(JSON.stringify(value), 'utf8')
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()])
  const tag = cipher.getAuthTag()

  return [iv, tag, encrypted].map((part) => part.toString('base64url')).join('.')
}

function decrypt<T>(raw: string | null | undefined): T | null {
  if (!raw) return null

  const [ivPart, tagPart, dataPart] = raw.split('.')
  if (!ivPart || !tagPart || !dataPart) return null

  try {
    const decipher = createDecipheriv(
      ALGORITHM,
      secretKey(),
      Buffer.from(ivPart, 'base64url'),
    )
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'))
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ])
    const value = JSON.parse(decrypted.toString('utf8')) as T & { exp?: number }
    if (!value.exp || value.exp < Date.now()) return null
    return value
  } catch {
    return null
  }
}

/** Origin asal request login. Port localhost dipertahankan; www tidak dibuang. */
export function getRequestOrigin(hostHeader: string | null | undefined): {
  origin: string
  host: string
} {
  const raw = String(hostHeader || '').split(',')[0].trim()
  const withoutProtocol = raw.replace(/^https?:\/\//, '').split('/')[0]
  const colon = withoutProtocol.lastIndexOf(':')
  const hostPart = colon > -1 ? withoutProtocol.slice(0, colon) : withoutProtocol
  const port = colon > -1 ? withoutProtocol.slice(colon + 1) : ''
  const host = normalizeCustomDomain(hostPart)
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1'
  const protocol = getProtocolForHost(host)

  return {
    origin: `${protocol}://${host}${isLocal && port ? `:${port}` : ''}`,
    host,
  }
}

export function createSSOStartState(input: {
  returnOrigin: string
  returnHost: string
  codeVerifier: string
  redirect: string | null
  ttlSeconds?: number
}): { state: string; nonce: string } {
  const nonce = randomBytes(24).toString('base64url')
  const state = encrypt({
    kind: STATE_KIND,
    nonce,
    returnOrigin: input.returnOrigin,
    returnHost: input.returnHost,
    codeVerifier: input.codeVerifier,
    redirect: input.redirect,
    exp: Date.now() + (input.ttlSeconds ?? 600) * 1000,
  } satisfies SSOStartState)

  return { state, nonce }
}

export function readSSOStartState(raw: string | null | undefined): SSOStartState | null {
  const value = decrypt<SSOStartState>(raw)
  if (!value || value.kind !== STATE_KIND || !value.returnOrigin || !value.codeVerifier) {
    return null
  }
  return value
}

export function createSSOSessionTicket(input: {
  token: string
  email: string
  role?: string | null
  destination: string
  returnOrigin: string
  returnHost: string
  nonce: string
  ttlSeconds?: number
}): string {
  return encrypt({
    kind: TICKET_KIND,
    token: input.token,
    email: input.email,
    role: input.role ?? null,
    destination: input.destination,
    returnOrigin: input.returnOrigin,
    returnHost: input.returnHost,
    nonce: input.nonce,
    jti: randomBytes(16).toString('base64url'),
    exp: Date.now() + (input.ttlSeconds ?? 180) * 1000,
  } satisfies SSOSessionTicket)
}

export function readSSOSessionTicket(raw: string | null | undefined): SSOSessionTicket | null {
  const value = decrypt<SSOSessionTicket>(raw)
  if (!value || value.kind !== TICKET_KIND || !value.token || !value.returnOrigin) return null
  return value
}
