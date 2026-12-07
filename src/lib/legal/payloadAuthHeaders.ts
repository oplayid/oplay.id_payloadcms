/**
 * Payload hanya memasukkan `serverURL` ke allowlist CSRF-nya, sehingga cookie
 * `payload-token` dibuang saat request membawa `Origin` dari custom domain atau
 * subdomain tenant (mis. server action = POST). Helper ini menyiapkan header
 * untuk `payload.auth()` agar token yang sama dikirim juga sebagai
 * `Authorization: Bearer`, yang tidak melewati cek Origin/CSRF.
 *
 * Token tetap dibaca dari cookie httpOnly di server dan tidak pernah dikirim ke
 * browser. Modul ini murni agar mudah diuji tanpa Next.js request context.
 */

export const PAYLOAD_TOKEN_COOKIE = 'payload-token'

export function buildPayloadAuthHeaders(
  incoming: Headers,
  token?: string | null,
): Headers {
  const requestHeaders = new Headers(incoming)
  const authorization = requestHeaders.get('authorization')

  if (authorization?.trim() || !token) return requestHeaders

  requestHeaders.set('authorization', `Bearer ${token}`)
  return requestHeaders
}
