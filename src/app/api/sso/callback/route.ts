// src/app/api/sso/callback/route.ts
import { randomBytes } from 'node:crypto'
import { getPayload } from 'payload'
import config from '@payload-config'
import { NextResponse } from 'next/server'

import {
  ADMIN_GATE_COOKIE,
  ADMIN_GATE_VALUE,
  getLoginDestination,
  LOGIN_GATE_COOKIE,
  LOGIN_GATE_MAX_AGE,
  LOGIN_GATE_VALUE,
} from '@/lib/authFlow'
import {
  createSSOSessionTicket,
  readSSOStartState,
} from '@/lib/ssoTicket'
import { syncMembershipsToUser } from '@/lib/platform/membershipMirror'
import { evaluateSSOAdoption, getOIDCClientID } from '@/lib/ssoConfig'
import {
  findPlatformTenantByHost,
  resolveTenantByHost,
} from '@/lib/webbuilder/resolveTenantByHost'
import { getServerURL } from '@/lib/webbuilder/urls'

export const dynamic = 'force-dynamic'

function getIssuer(): string {
  const uri = (process.env.OIDC_URI || '').trim()
  return uri.replace(/\/+$/, '')
}

function errorRedirect(code: string, returnOrigin?: string): NextResponse {
  const origin = returnOrigin || getServerURL()
  const response = NextResponse.redirect(new URL(`/login?error=${code}`, origin))
  response.cookies.delete('sso_state')
  response.cookies.delete('sso_verifier')
  response.cookies.delete('sso_redirect')
  return response
}

export async function GET(req: Request) {
  const url = new URL(req.url)
  const code = url.searchParams.get('code')
  const rawState = url.searchParams.get('state')

  if (!code || !rawState) return errorRedirect('NoCode')

  const state = readSSOStartState(rawState)
  if (!state) return errorRedirect('InvalidState')
  if (!state.codeVerifier) return errorRedirect('MissingVerifier')

  const issuer = getIssuer()
  const baseUrl = getServerURL()
  const clientId = getOIDCClientID()
  const clientSecret = process.env.OIDC_CLIENT_SECRET || ''

  try {
    // 1. Tukar authorization code memakai PKCE verifier dari state terenkripsi.
    const tokenRes = await fetch(`${issuer}/api/oidc/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${baseUrl}/api/sso/callback`,
        code,
        code_verifier: state.codeVerifier,
      }),
    })

    if (!tokenRes.ok) return errorRedirect('TokenExchangeFailed', state.returnOrigin)
    const tokens = await tokenRes.json()
    if (!tokens.access_token) return errorRedirect('TokenExchangeFailed', state.returnOrigin)

    // 2. Ambil identitas dari UserInfo.
    const userInfoRes = await fetch(`${issuer}/api/oidc/userinfo`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    if (!userInfoRes.ok) return errorRedirect('UserInfoFailed', state.returnOrigin)

    const userInfo = await userInfoRes.json()
    const email =
      typeof userInfo.email === 'string' ? userInfo.email.trim().toLowerCase() : ''
    if (!email || !email.includes('@')) return errorRedirect('NoEmail', state.returnOrigin)

    // 3. Cari / buat user. Kunci SSO adalah `ssoManaged`.
    const payload = await getPayload({ config })
    const found = await payload.find({
      collection: 'users',
      where: { email: { equals: email } },
      limit: 1,
      overrideAccess: true,
    })

    const existing = found.docs[0] as
      | { id: string; role?: string; ssoManaged?: boolean | null }
      | undefined

    // Akun dengan password lokal TIDAK boleh diadopsi diam-diam. Adopsi
    // eksplisit juga butuh email terverifikasi dari IdP, dan akun pengelola
    // platform butuh opt-in terpisah.
    const adoption = evaluateSSOAdoption({
      ssoManaged: existing?.ssoManaged,
      role: existing?.role,
      emailVerified: userInfo.email_verified === true,
      adoptExisting: process.env.SSO_ADOPT_EXISTING === 'true',
      adoptPrivileged: process.env.SSO_ADOPT_PRIVILEGED === 'true',
    })
    if (!adoption.allowed) {
      const code =
        adoption.reason === 'privileged'
          ? 'SSOPrivilegedAccount'
          : adoption.reason === 'unverified'
            ? 'EmailNotVerified'
            : 'SSOAccountExists'
      return errorRedirect(code, state.returnOrigin)
    }

    const ssoPassword = `${randomBytes(24).toString('base64url')}Ab1!`
    let createdUserID: string | undefined

    if (!existing) {
      // User SSO baru diberi keanggotaan ke tenant host asal (custom domain /
      // subdomain) lewat sumber kebenaran. Root platform dipakai fallback.
      const returnTenant = await resolveTenantByHost(state.returnHost)
      const rootTenant = await findPlatformTenantByHost()
      const defaultTenantSlug = process.env.PLATFORM_TENANT_SLUG
      let defaultTenantID = returnTenant?.tenant.id || rootTenant?.id

      if (!defaultTenantID && defaultTenantSlug) {
        const tenantResult = await payload.find({
          collection: 'tenants',
          where: { slug: { equals: defaultTenantSlug } },
          limit: 1,
          depth: 0,
          overrideAccess: true,
        })
        defaultTenantID = tenantResult.docs[0]?.id
      }

      const createdUser = await payload.create({
        collection: 'users',
        data: {
          email,
          password: ssoPassword,
          role: 'member',
          ssoManaged: true,
        } as never,
        overrideAccess: true,
      })
      createdUserID = String(createdUser.id)

      if (defaultTenantID) {
        // `users.tenants[]` adalah proyeksi; jangan ditulis langsung. Buat
        // keanggotaan kanonik dulu, lalu biarkan mirror yang menyusunnya.
        const req = {
          payload,
          user: createdUser,
          context: { skipAuditLog: false, skipMirrorSync: true },
          headers: new Headers(),
        } as never
        const membership = await payload.create({
          collection: 'tenant-memberships' as never,
          data: {
            user: createdUserID,
            tenant: defaultTenantID,
            tenantRole: 'member',
            status: 'active',
          } as never,
          depth: 0,
          overrideAccess: true,
          req,
          context: { skipMembershipValidation: true } as never,
        })
        await syncMembershipsToUser({ userID: createdUserID, req })
        void membership
      }
    } else {
      await payload.update({
        collection: 'users',
        id: existing.id,
        data: { password: ssoPassword, ssoManaged: true },
        overrideAccess: true,
      })
    }

    // 4. Login untuk mendapatkan token sesi Payload.
    const loginResult = await payload.login({
      collection: 'users',
      data: { email, password: ssoPassword },
    })

    if (!loginResult.token) return errorRedirect('SSOFailed', state.returnOrigin)

    const role = (loginResult.user as { role?: string } | undefined)?.role
    const destination = getLoginDestination(role, state.redirect)
    const ticket = createSSOSessionTicket({
      token: loginResult.token,
      email,
      role,
      destination,
      returnOrigin: state.returnOrigin,
      returnHost: state.returnHost,
      nonce: state.nonce,
    })

    const exchangeURL = new URL('/api/auth/exchange', state.returnOrigin)
    exchangeURL.searchParams.set('ticket', ticket)
    exchangeURL.searchParams.set('state', state.nonce)
    const response = NextResponse.redirect(exchangeURL)

    // Origin pusat juga mendapat sesi bila admin/add-on dipakai di sana.
    response.cookies.set({
      name: 'payload-token',
      value: loginResult.token,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      sameSite: 'lax',
    })
    response.cookies.set({
      name: LOGIN_GATE_COOKIE,
      value: LOGIN_GATE_VALUE,
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      sameSite: 'lax',
      maxAge: LOGIN_GATE_MAX_AGE,
    })
    if (role === 'superadmin') {
      response.cookies.set({
        name: ADMIN_GATE_COOKIE,
        value: ADMIN_GATE_VALUE,
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        sameSite: 'lax',
        maxAge: LOGIN_GATE_MAX_AGE,
      })
    } else {
      response.cookies.delete(ADMIN_GATE_COOKIE)
    }
    response.cookies.delete('sso_state')
    response.cookies.delete('sso_verifier')
    response.cookies.delete('sso_redirect')
    return response
  } catch (err) {
    console.error('SSO callback gagal:', err instanceof Error ? err.message : err)
    return errorRedirect('SSOFailed', state.returnOrigin)
  }
}
