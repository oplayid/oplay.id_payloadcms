import { timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

import {
  ADMIN_GATE_COOKIE,
  ADMIN_GATE_VALUE,
  authCookieOptions,
  LOGIN_GATE_COOKIE,
  LOGIN_GATE_VALUE,
  safeRedirectPath,
} from '@/lib/authFlow'
import { readSSOSessionTicket, getRequestOrigin } from '@/lib/ssoTicket'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'

export const dynamic = 'force-dynamic'

function statesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  if (left.length !== right.length) return false
  return timingSafeEqual(left, right)
}

/**
 * Menukar tiket SSO menjadi cookie sesi pada origin klien.
 *
 * Tiket dienkripsi, berumur pendek, dan terikat pada nonce httpOnly yang dibuat
 * oleh `/api/sso/start` di host yang sama. Nonce dihapus setelah penukaran,
 * sehingga tiket tidak bisa dipakai ulang.
 */
export async function GET(req: Request) {
  const url = new URL(req.url)
  const rawTicket = url.searchParams.get('ticket')
  const state = url.searchParams.get('state')
  const { origin, host } = getRequestOrigin(req.headers.get('host'))

  const failure = () =>
    NextResponse.redirect(new URL('/login?error=InvalidExchange', origin))

  if (!rawTicket || !state) return failure()

  const cookieStore = await cookies()
  const savedNonce = cookieStore.get('sso_return_nonce')?.value
  if (!savedNonce || !statesMatch(state, savedNonce)) return failure()

  const ticket = readSSOSessionTicket(rawTicket)
  if (!ticket) return failure()
  if (!statesMatch(ticket.nonce, savedNonce)) return failure()
  if (ticket.returnHost !== host) return failure()

  const tenant = await resolveTenantByHost(host)
  if (!tenant) return failure()

  const destination = safeRedirectPath(ticket.destination) || '/dashboard'
  const response = NextResponse.redirect(new URL(destination, origin))
  const options = authCookieOptions()

  response.cookies.set('payload-token', ticket.token, options)
  response.cookies.set(LOGIN_GATE_COOKIE, LOGIN_GATE_VALUE, options)
  if (ticket.role === 'superadmin') {
    response.cookies.set(ADMIN_GATE_COOKIE, ADMIN_GATE_VALUE, options)
  } else {
    response.cookies.delete(ADMIN_GATE_COOKIE)
  }
  response.cookies.delete('sso_return_nonce')
  return response
}
