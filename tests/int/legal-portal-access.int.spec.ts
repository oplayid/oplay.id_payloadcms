import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/webbuilder/site', () => ({
  getTenantPrimaryHost: () => null,
}))

vi.mock('@/lib/webbuilder/resolveTenantByHost', () => ({
  resolveTenantByHost: async () => ({
    match: 'root-platform',
    tenant: { id: 'tenant-1' },
    host: 'localhost',
  }),
}))

vi.mock('@/lib/platform/tenantEmail', () => ({
  resolveTenantEmailIdentity: async () => null,
  getTenantEmailIdentity: () => null,
}))

import {
  exchangePortalToken,
  issueLegalPortalGrant,
  resolvePortalSessionUser,
  revokePortalGrant,
  revokePortalGrantsForMatter,
} from '@/lib/legal/portalGrants'
import {
  createPortalSession,
  hashPortalToken,
  PORTAL_GRANT_KEY,
  portalGrantScope,
} from '@/lib/legal/portalAccessTokens'

type Doc = Record<string, any>

function relationID(value: unknown): string {
  if (value && typeof value === 'object') return String((value as Doc).id)
  return String(value)
}

function matches(doc: Doc, where: Doc | undefined): boolean {
  if (!where) return true
  if (Array.isArray(where.and)) return where.and.every((clause: Doc) => matches(doc, clause))

  return Object.entries(where).every(([key, condition]) => {
    const rule = (condition ?? {}) as Doc
    const actual = doc[key]
    if ('equals' in rule) return relationID(actual) === relationID(rule.equals)
    if ('not_equals' in rule) return relationID(actual) !== relationID(rule.not_equals)
    if ('exists' in rule) return rule.exists === true ? actual != null : actual == null
    return true
  })
}

function makePayload() {
  const matters = new Map<string, Doc>([
    [
      'matter-1',
      {
        id: 'matter-1',
        tenant: 'tenant-1',
        client: 'contact-1',
        title: 'Perkara Uji Portal',
        status: 'open',
      },
    ],
  ])
  const contacts = new Map<string, Doc>([
    [
      'contact-1',
      {
        id: 'contact-1',
        tenant: 'tenant-1',
        fullName: 'Klien Uji',
        email: 'klien@example.com',
      },
    ],
  ])
  const tenants = new Map<string, Doc>([['tenant-1', { id: 'tenant-1', slug: 'uji' }]])
  const grants = new Map<string, Doc>()
  const emails: Doc[] = []
  const creates: string[] = []
  const updates: Doc[] = []
  let sequence = 0

  const payload = {
    findByID: async ({ collection, id }: { collection: string; id: string }) => {
      const store =
        collection === 'matters'
          ? matters
          : collection === 'contacts'
            ? contacts
            : collection === 'tenants'
              ? tenants
              : collection === 'legal-portal-grants'
                ? grants
                : new Map<string, Doc>()
      return store.get(String(id)) ?? null
    },
    find: async ({ collection, where }: { collection: string; where?: Doc }) => {
      const store = collection === 'legal-portal-grants' ? grants : new Map<string, Doc>()
      return { docs: [...store.values()].filter((doc) => matches(doc, where)) }
    },
    create: async ({ collection, data }: { collection: string; data: Doc }) => {
      creates.push(collection)
      const id = `${collection}-${++sequence}`
      const doc = { id, ...data }
      if (collection === 'legal-portal-grants') grants.set(id, doc)
      return doc
    },
    update: async ({
      collection,
      id,
      data,
      overrideAccess,
    }: {
      collection: string
      id: string
      data: Doc
      overrideAccess?: boolean
    }) => {
      updates.push({ collection, id, data })
      const store = collection === 'legal-portal-grants' ? grants : new Map<string, Doc>()
      const current = store.get(String(id))
      if (!current) return null
      // Meniru access control field Payload: field internal tidak ikut tertulis
      // bila pemanggil tidak memakai overrideAccess.
      const internalFields = [
        'expiresAt',
        'tokenHash',
        'tokenUsedAt',
        'revokedAt',
        'issuedBy',
        'lastUsedAt',
      ]
      const effectiveData =
        collection === 'legal-portal-grants' && overrideAccess !== true
          ? Object.fromEntries(Object.entries(data).filter(([key]) => !internalFields.includes(key)))
          : data
      const next = { ...current, ...effectiveData }
      store.set(String(id), next)
      return next
    },
    db: {
      updateOne: async ({ collection, where, data }: { collection: string; where?: Doc; data: Doc }) => {
        if (collection !== 'legal-portal-grants') return null
        const current = [...grants.values()].find((doc) => matches(doc, where))
        if (!current) return null
        const next = { ...current, ...data }
        grants.set(String(current.id), next)
        updates.push({ collection, id: current.id, data })
        return next
      },
    },
    sendEmail: async (message: Doc) => {
      emails.push(message)
    },
  }

  return { payload: payload as never, grants, matters, emails, creates, updates }
}

const actor = {
  id: 'user-1',
  email: 'staf@example.com',
  role: 'member',
  tenants: [
    {
      tenant: 'tenant-1',
      tenantRole: 'owner',
      legalServiceRole: 'managing_partner',
      legalServiceScope: 'tenant',
    },
  ],
}

const requestHeaders = new Headers({ 'payload-tenant': 'tenant-1' })
const request = { user: actor, headers: requestHeaders } as never

describe('akses portal klien tanpa akun platform', () => {
  beforeAll(() => {
    process.env.PAYLOAD_SECRET = 'portal-test-secret'
  })

  beforeEach(() => {
    process.env.PAYLOAD_SECRET = 'portal-test-secret'
  })

  it('menerbitkan grant sekali pakai tanpa membuat dokumen users', async () => {
    const { payload, grants, emails, creates } = makePayload()

    const result = await issueLegalPortalGrant({
      payload,
      req: request,
      actor,
      matterID: 'matter-1',
    })

    const grant = [...grants.values()][0]!
    expect(result.email).toBe('klien@example.com')
    expect(grant.tokenHash).toHaveLength(64)
    expect(grant.revokedAt).toBeFalsy()
    expect(creates).not.toContain('users')
    expect(emails).toHaveLength(1)
    expect(String(emails[0]!.text)).toContain('/api/legal-portal-grants/exchange?token=')
    expect(String(emails[0]!.text)).not.toContain(String(grant.tokenHash))
  })

  it('cookie sesi hanya bisa ditukar sekali dan menghasilkan user sintetis', async () => {
    const { payload, grants, emails } = makePayload()
    await issueLegalPortalGrant({ payload, req: request, actor, matterID: 'matter-1' })

    const link = String(emails[0]!.text).match(/token=([^\s]+)/)?.[1]
    expect(link).toBeTruthy()

    const first = await exchangePortalToken({ payload, token: link!, host: 'localhost:3000' })
    expect(first.matterID).toBe('matter-1')
    expect([...grants.values()][0]!.tokenUsedAt).toBeTruthy()

    await expect(
      exchangePortalToken({ payload, token: link!, host: 'localhost:3000' }),
    ).rejects.toThrow(/sudah dipakai/)

    const synthetic = await resolvePortalSessionUser(payload, first.session)
    expect(synthetic).not.toBeNull()
    expect(synthetic!.role).toBe('client')
    expect(synthetic!.clientProfile).toBe('contact-1')
    expect(synthetic!.id).not.toMatch(/^user-/)
    expect(portalGrantScope(synthetic)).toEqual(
      expect.objectContaining({
        matterID: 'matter-1',
        tenantID: 'tenant-1',
        contactID: 'contact-1',
      }),
    )
    expect(synthetic![PORTAL_GRANT_KEY]).toBeTruthy()
    expect(hashPortalToken(link!)).toBe([...grants.values()][0]!.tokenHash)
  })

  it('hanya satu penukaran paralel yang berhasil memakai token', async () => {
    const { payload, emails } = makePayload()
    await issueLegalPortalGrant({ payload, req: request, actor, matterID: 'matter-1' })
    const token = String(emails[0]!.text).match(/token=([^\s]+)/)?.[1]
    expect(token).toBeTruthy()

    const results = await Promise.allSettled([
      exchangePortalToken({ payload, token: token!, host: 'localhost:3000' }),
      exchangePortalToken({ payload, token: token!, host: 'localhost:3000' }),
    ])

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1)
  })

  it('mencabut grant saat perkara diarsipkan dan memutus sesi lama', async () => {
    const { payload, grants, matters, updates } = makePayload()
    await issueLegalPortalGrant({ payload, req: request, actor, matterID: 'matter-1' })

    const grant = [...grants.values()][0]!
    const session = createPortalSession({
      grantID: grant.id,
      matterID: 'matter-1',
      tenantID: 'tenant-1',
    })

    matters.set('matter-1', { ...matters.get('matter-1')!, status: 'archived' })
    const revoked = await revokePortalGrantsForMatter(payload, 'matter-1')
    expect(revoked).toBe(1)
    expect([...grants.values()][0]!.revokedAt).toBeTruthy()
    expect(updates.some((update) => Boolean(update.data.revokedAt))).toBe(true)
    expect(await resolvePortalSessionUser(payload, session)).toBeNull()
  })

  it('pencabutan manual tetap menulis revokedAt meski field ditutup dari REST', async () => {
    const { payload, grants } = makePayload()
    await issueLegalPortalGrant({ payload, req: request, actor, matterID: 'matter-1' })

    const grant = [...grants.values()][0]!
    const session = createPortalSession({
      grantID: grant.id,
      matterID: 'matter-1',
      tenantID: 'tenant-1',
    })

    await revokePortalGrant({ payload, grantID: grant.id, req: request, actor })

    expect([...grants.values()][0]!.revokedAt).toBeTruthy()
    expect(await resolvePortalSessionUser(payload, session)).toBeNull()
  })

  it('menolak perkara yang sudah diarsipkan saat menerbitkan grant', async () => {
    const { payload, matters } = makePayload()
    matters.set('matter-1', { ...matters.get('matter-1')!, status: 'archived' })

    await expect(
      issueLegalPortalGrant({ payload, req: request, actor, matterID: 'matter-1' }),
    ).rejects.toThrow(/diarsipkan/)
  })
})
