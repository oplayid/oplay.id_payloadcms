import { createHash, randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'

import { safeRedirectPath } from '@/lib/authFlow'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'
import { getServerURL } from '@/lib/webbuilder/urls'
import {
  createSSOStartState,
  getRequestOrigin,
} from '@/lib/ssoTicket'

/**
 * Memulai alur SSO (OIDC).
 *
 * redirect_uri selalu memakai origin pusat (`SERVER_URL`) agar Pocket ID hanya
 * perlu mendaftarkan satu callback. Host asal pengguna disimpan di `state`
 * terenkripsi, lalu callback membuat tiket sekali pakai yang ditukar di
 * `/api/auth/exchange` pada host asal tersebut.
 *
 * PKCE S256 tetap dipakai; verifier ikut dienkripsi di `state` supaya tidak
 * bergantung pada cookie lintas domain.
 */
export const dynamic = 'force-dynamic'

const SSO_COOKIE_MAX_AGE = 10 * 60

function getIssuer(): string {
  const uri = (process.env.OIDC_URI || '').trim()
  return uri.replace(/\/+$/, '')
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const redirectTo = safeRedirectPath(url.searchParams.get('redirect'))
  const clientId = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID || process.env.OIDC_CLIENT_ID || ''
  const clientSecret = process.env.OIDC_CLIENT_SECRET || ''
  const baseUrl = getServerURL()
  const { origin: requestOrigin, host: requestHost } = getRequestOrigin(req.headers.get('host'))
  const tenant = await resolveTenantByHost(req.headers.get('host'))

  // Host asal yang dikenal mendapat halaman login dengan branding tenant
  // sendiri. Host yang tidak dikenal tetap dikembalikan ke origin platform.
  const failureOrigin = tenant ? requestOrigin : baseUrl

  if (!tenant) {
    return NextResponse.redirect(new URL('/login?error=InvalidReturnHost', failureOrigin))
  }
  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL('/login?error=SSONotConfigured', failureOrigin))
  }

  const codeVerifier = randomBytes(32).toString('base64url')
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url')
  const { state, nonce } = createSSOStartState({
    returnOrigin: requestOrigin,
    returnHost: requestHost,
    codeVerifier,
    redirect: redirectTo,
  })

  const authorizeURL = new URL('/authorize', getIssuer())
  authorizeURL.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: `${baseUrl}/api/sso/callback`,
    scope: 'openid profile email',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  }).toString()

  const response = NextResponse.redirect(authorizeURL)
  response.cookies.set({
    name: 'sso_return_nonce',
    value: nonce,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SSO_COOKIE_MAX_AGE,
  })
  return response
}
