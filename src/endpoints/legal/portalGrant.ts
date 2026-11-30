import type { Endpoint, PayloadRequest } from 'payload'

import { translate } from '@/i18n/messages'
import { PortalGrantError, exchangePortalToken, issueLegalPortalGrant, portalSessionCookie, revokePortalGrant } from '@/lib/legal/portalGrants'
import { getRequestOrigin } from '@/lib/ssoTicket'
import { clientIPFromHeaders, consumeRateLimit } from '@/lib/webbuilder/rateLimit'

function errorResponse(error: unknown, locale?: string): Response {
  if (error instanceof PortalGrantError) {
    return Response.json({ error: error.message }, { status: error.status })
  }

  return Response.json({ error: translate(locale, 'errors.portalGrantGeneric') }, { status: 500 })
}

async function readJSON(req: PayloadRequest): Promise<Record<string, unknown>> {
  try {
    const body = (await req.json?.()) as Record<string, unknown> | undefined
    return body && typeof body === 'object' ? body : {}
  } catch {
    return {}
  }
}

function idFrom(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/**
 * Endpoint ditempelkan pada koleksi `legal-portal-grants` dan memakai konteks
 * Payload yang sama dengan REST/GraphQL. Tidak ada dokumen `users` yang dibuat.
 */
export const portalGrantEndpoints: Endpoint[] = [
  {
    path: '/issue',
    method: 'post',
    handler: async (req) => {
      if (!req.user) {
        return Response.json(
          { error: translate(req.locale, 'errors.loginRequired') },
          { status: 401 },
        )
      }

      const body = await readJSON(req)
      try {
        const result = await issueLegalPortalGrant({
          payload: req.payload,
          req,
          actor: req.user,
          matterID: idFrom(body.matterID ?? body.matter),
        })
        return Response.json({ ok: true, grantID: result.grantID, email: result.email })
      } catch (error) {
        return errorResponse(error, req.locale)
      }
    },
  },
  {
    path: '/revoke',
    method: 'post',
    handler: async (req) => {
      if (!req.user) {
        return Response.json(
          { error: translate(req.locale, 'errors.loginRequired') },
          { status: 401 },
        )
      }

      const body = await readJSON(req)
      try {
        await revokePortalGrant({
          payload: req.payload,
          grantID: idFrom(body.grantID),
          req,
          actor: req.user,
        })
        return Response.json({ ok: true })
      } catch (error) {
        return errorResponse(error, req.locale)
      }
    },
  },
  {
    path: '/exchange',
    method: 'get',
    handler: async (req) => {
      const headers = req.headers as Headers
      const ip = clientIPFromHeaders(headers)
      if (!consumeRateLimit(`legal-portal-exchange:${ip}`, 20, 10 * 60 * 1000)) {
        return Response.json(
          { error: translate(req.locale, 'errors.rateLimited') },
          { status: 429 },
        )
      }

      const token = new URL(req.url ?? '').searchParams.get('token') ?? ''
      try {
        const result = await exchangePortalToken({
          payload: req.payload,
          token,
          host: headers.get?.('host') ?? null,
          req,
        })
        const origin = getRequestOrigin(headers.get?.('host') ?? null).origin
        const redirect = new URL(`/portal/matters/${result.matterID}`, origin)

        return new Response(null, {
          status: 303,
          headers: {
            Location: redirect.toString(),
            'Set-Cookie': portalSessionCookie(result.session, headers.get?.('host') ?? null),
            'Cache-Control': 'no-store',
          },
        })
      } catch (error) {
        return errorResponse(error, req.locale)
      }
    },
  },
]
