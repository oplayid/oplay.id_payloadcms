/**
 * Helper bersama untuk alur login universal.
 *
 * Modul ini sengaja bebas dari import `server-only` / Payload supaya bisa
 * dipakai oleh Server Component, Server Action, Route Handler, dan layout
 * admin Payload tanpa menarik kode server ke bundle lain.
 */

export const LOGIN_GATE_COOKIE = 'oplay-login-passed'
export const LOGIN_GATE_VALUE = '1'
export const LOGIN_GATE_MAX_AGE = 60 * 60 * 24 * 30

/**
 * Penanda terpisah untuk /admin. Hanya dibuat setelah login universal
 * menemukan role `superadmin`, sehingga proxy bisa menolak role lain sebelum
 * permintaan menyentuh Payload. Otoritas akhir tetap `Users.access.admin`.
 */
export const ADMIN_GATE_COOKIE = 'oplay-admin-passed'
export const ADMIN_GATE_VALUE = '1'

type AuthCookieOptions = {
  httpOnly: true
  maxAge: number
  path: '/'
  sameSite: 'lax'
  secure: boolean
}

export function authCookieOptions(maxAge = LOGIN_GATE_MAX_AGE): AuthCookieOptions {
  return {
    httpOnly: true,
    maxAge,
    path: '/',
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  }
}

/** Hanya terima path lokal; tolak URL eksternal dan karakter kontrol. */
export function safeRedirectPath(value: unknown): string | null {
  if (typeof value !== 'string') return null

  const path = value.trim()
  if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return null
  if (/[\r\n]/.test(path)) return null

  return path
}

/**
 * Tujuan setelah login universal. `redirect` (dari gate /admin atau SSO)
 * menang agar alur yang diminta pengguna tetap dipertahankan.
 */
export function getLoginDestination(role?: string | null, redirectTo?: unknown): string {
  const safe = safeRedirectPath(redirectTo)
  // /admin adalah backend superadmin. Jangan izinkan role lain "menyelundup"
  // redirect ke sana lewat query parameter atau gate cookie.
  if (safe && (role === 'superadmin' || !safe.startsWith('/admin'))) return safe

  if (role === 'client') return '/portal'
  // Semua peran internal kini langsung masuk ke dashboard layanan terpadu.
  return '/dashboard'
}
