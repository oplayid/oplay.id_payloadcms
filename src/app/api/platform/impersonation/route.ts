import { randomUUID } from 'node:crypto'
import { getPayload, type PayloadRequest } from 'payload'
import config from '@payload-config'
import { NextRequest, NextResponse } from 'next/server'

import { isSuperAdmin } from '@/access'
import { getSessionUser } from '@/lib/legal/auth'
import { clientIPFromHeaders } from '@/lib/webbuilder/rateLimit'
import {
  IMPERSONATION_COOKIE,
  IMPERSONATION_HEADER,
  impersonationAllowsControlPlane,
} from '@/lib/platform/impersonationTokens'
import { relationID } from '@/lib/platform/ids'

export const dynamic = 'force-dynamic'

const MAX_LIFETIME_MS = 24 * 60 * 60 * 1000

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status })
}

function readToken(request: NextRequest): string | null {
  const header = request.headers.get(IMPERSONATION_HEADER)
  if (header) return header
  return request.cookies.get(IMPERSONATION_COOKIE)?.value ?? null
}

function sessionView(doc: Record<string, unknown>) {
  return {
    id: doc.id,
    tenant: relationID(doc.tenant),
    status: doc.status,
    scopes: doc.scopes,
    expiresAt: doc.expiresAt,
    reason: doc.reason,
  }
}

async function requireSuperadmin() {
  const user = await getSessionUser()
  if (!user || !isSuperAdmin(user)) return null
  return user
}

/**
 * Local API menerima request asli agar audit memakai IP/user-agent
 * browser, bukan nilai null dari request sintetis.
 */
function payloadRequest(
  payload: Awaited<ReturnType<typeof getPayload>>,
  request: NextRequest,
  user: unknown,
): PayloadRequest {
  return {
    payload,
    user,
    headers: request.headers,
    context: {},
  } as unknown as PayloadRequest
}

export async function GET(request: NextRequest) {
  const user = await requireSuperadmin()
  if (!user) return error('Akses hanya untuk superadmin.', 403)

  const token = readToken(request)
  if (!token) return NextResponse.json({ session: null })

  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'impersonation-sessions' as never,
    where: {
      and: [
        { token: { equals: token } },
        { actor: { equals: String(user.id) } },
        { status: { equals: 'active' } },
        { expiresAt: { greater_than: new Date().toISOString() } },
      ],
    } as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req: payloadRequest(payload, request, user),
  })
  const doc = result.docs[0] as Record<string, unknown> | undefined
  if (!doc) return NextResponse.json({ session: null })

  return NextResponse.json({ session: sessionView(doc) })
}

export async function POST(request: NextRequest) {
  const user = await requireSuperadmin()
  if (!user) return error('Akses hanya untuk superadmin.', 403)
  if (!impersonationAllowsControlPlane(user)) {
    return error('Sesi impersonasi terbatas tidak dapat membuat sesi baru.', 403)
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return error('Body JSON tidak valid.', 400)
  }

  const tenant = relationID(body.tenant)
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (!tenant) return error('Tenant tujuan wajib dipilih.', 400)
  if (!reason) return error('Alasan impersonasi wajib diisi.', 400)

  const lifetime = typeof body.lifetimeMinutes === 'number' ? body.lifetimeMinutes : 30
  if (!Number.isFinite(lifetime) || lifetime <= 0 || lifetime * 60 * 1000 > MAX_LIFETIME_MS) {
    return error('Durasi impersonasi maksimal 24 jam.', 400)
  }

  const rawScopes = Array.isArray(body.scopes) ? body.scopes : ['platform']
  const allowedScopes = ['platform', 'web-builder', 'legal-cases', 'ecommerce-catalog']
  const scopes = rawScopes.filter(
    (scope): scope is string => typeof scope === 'string' && allowedScopes.includes(scope),
  )

  try {
    const payload = await getPayload({ config })
    const localReq = payloadRequest(payload, request, user)
    const token = randomUUID()
    await payload.findByID({
      collection: 'tenants' as never,
      id: tenant,
      depth: 0,
      overrideAccess: true,
      req: localReq,
    })

    const doc = (await payload.create({
      collection: 'impersonation-sessions' as never,
      data: {
        actor: String(user.id),
        tenant,
        token,
        reason,
        scopes: scopes.length > 0 ? scopes : ['platform'],
        status: 'active',
        expiresAt: new Date(Date.now() + lifetime * 60 * 1000).toISOString(),
        ip: clientIPFromHeaders(request.headers),
        userAgent: request.headers.get('user-agent') ?? null,
      } as never,
      overrideAccess: true,
      user: user as never,
      req: localReq,
    })) as unknown as Record<string, unknown>

    // Token hanya dikirim lewat cookie httpOnly; jangan mengembalikannya di
    // body karena JavaScript dashboard tidak memerlukannya.
    const response = NextResponse.json({ session: sessionView(doc) })
    const cookieOptions = {
      sameSite: 'lax' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: Math.floor(lifetime * 60),
    }
    response.cookies.set(IMPERSONATION_COOKIE, token, {
      ...cookieOptions,
      httpOnly: true,
    })
    // Helper RBAC lama membaca tenant aktif dari cookie plugin; ikut ditulis
    // agar sesi impersonasi langsung terasa di dashboard dan REST.
    response.cookies.set('payload-tenant', tenant, cookieOptions)
    return response
  } catch (createError) {
    return error(
      createError instanceof Error ? createError.message : 'Gagal memulai impersonasi.',
      400,
    )
  }
}

export async function DELETE(request: NextRequest) {
  const user = await requireSuperadmin()
  if (!user) return error('Akses hanya untuk superadmin.', 403)

  const token = readToken(request)
  if (!token) return NextResponse.json({ revoked: false })

  try {
    const payload = await getPayload({ config })
    const localReq = payloadRequest(payload, request, user)
    const result = await payload.find({
      collection: 'impersonation-sessions' as never,
      where: {
        and: [
          { token: { equals: token } },
          { actor: { equals: String(user.id) } },
          { status: { equals: 'active' } },
        ],
      } as never,
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req: localReq,
    })
    const doc = result.docs[0] as Record<string, unknown> | undefined
    if (!doc) {
      const response = NextResponse.json({ revoked: false })
      response.cookies.delete(IMPERSONATION_COOKIE)
      response.cookies.delete('payload-tenant')
      return response
    }

    await payload.update({
      collection: 'impersonation-sessions' as never,
      id: String(doc.id),
      data: {
        status: 'revoked',
        revokedAt: new Date().toISOString(),
        revokedBy: String(user.id),
      } as never,
      overrideAccess: true,
      user: user as never,
      req: localReq,
    })

    const response = NextResponse.json({ revoked: true })
    response.cookies.delete(IMPERSONATION_COOKIE)
    response.cookies.delete('payload-tenant')
    return response
  } catch (revokeError) {
    return error(
      revokeError instanceof Error ? revokeError.message : 'Gagal mencabut impersonasi.',
      400,
    )
  }
}
