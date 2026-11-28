import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { bootstrapFirstSuperadmin } from '@/lib/platform/bootstrapSuperadmin'

const TENANT = { id: 'tenant-1' } as never

type Call = {
  method: string
  collection?: string
  data?: Record<string, unknown>
}

type FakeUser = { id: string; email: string; role?: string }

function emailFromWhere(where: unknown): string | null {
  const clauses =
    where && typeof where === 'object' && Array.isArray((where as { and?: unknown }).and)
      ? ((where as { and: unknown[] }).and)
      : [where]

  for (const clause of clauses) {
    const email = (clause as { email?: { equals?: unknown } })?.email?.equals
    if (typeof email === 'string') return email
  }
  return null
}

function makePayload(options: {
  completedAt?: string | null
  users?: FakeUser[]
  membership?: { id: string }
}) {
  const calls: Call[] = []
  const users = [...(options.users ?? [])]
  let marker: Record<string, unknown> = {
    completedAt: options.completedAt ?? null,
    superadminEmail: null,
    method: null,
  }

  const payload = {
    findGlobal: async () => ({ ...marker }),
    updateGlobal: async ({ data }: { data: Record<string, unknown> }) => {
      marker = { ...marker, ...data }
      calls.push({ method: 'updateGlobal', data })
      return marker
    },
    find: async ({ collection, where }: { collection: string; where?: unknown }) => {
      calls.push({ method: 'find', collection })
      if (collection === 'tenant-memberships') {
        return { docs: options.membership ? [options.membership] : [] }
      }
      if (collection === 'service-grants') return { docs: [] }

      const email = emailFromWhere(where)
      return { docs: email ? users.filter((user) => user.email === email) : users }
    },
    create: async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
      calls.push({ method: 'create', collection, data })
      const created = { id: `user-${users.length + 1}`, ...data } as FakeUser
      users.push(created)
      return created
    },
    update: async ({
      collection,
      id,
      data,
    }: {
      collection: string
      id: string | number
      data: Record<string, unknown>
    }) => {
      calls.push({ method: 'update', collection, data })
      const current = users.find((user) => String(user.id) === String(id))
      if (current) Object.assign(current, data)
      return current
    },
    db: {
      updateOne: async ({ collection, data }: { collection: string; data: Record<string, unknown> }) => {
        calls.push({ method: 'db.updateOne', collection, data })
      },
    },
  }

  return { payload: payload as never, calls, marker: () => marker, users }
}

const envKeys = [
  'BOOTSTRAP_SUPERADMIN_EMAIL',
  'BOOTSTRAP_SUPERADMIN_PASSWORD',
  'BOOTSTRAP_SUPERADMIN_DISABLED',
  'OIDC_CLIENT_ID',
] as const

const savedEnv: Record<string, string | undefined> = {}

beforeEach(() => {
  for (const key of envKeys) {
    savedEnv[key] = process.env[key]
    delete process.env[key]
  }
  vi.spyOn(console, 'info').mockImplementation(() => undefined)
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
})

afterEach(() => {
  for (const key of envKeys) {
    if (savedEnv[key] === undefined) delete process.env[key]
    else process.env[key] = savedEnv[key]
  }
  vi.restoreAllMocks()
})

describe('bootstrap superadmin sekali pakai', () => {
  it('tidak melakukan apa pun tanpa env email', async () => {
    const { payload, calls } = makePayload({})

    await bootstrapFirstSuperadmin(payload, TENANT)

    expect(calls).toEqual([])
  })

  it('tidak mengulang bootstrap bila penanda sudah ada', async () => {
    process.env.BOOTSTRAP_SUPERADMIN_EMAIL = 'admin@example.com'
    const { payload, calls } = makePayload({ completedAt: '2026-11-28T00:00:00.000Z' })

    await bootstrapFirstSuperadmin(payload, TENANT)

    expect(calls).toEqual([])
  })

  it('mempromosikan user yang sudah ada pada email bootstrap', async () => {
    process.env.BOOTSTRAP_SUPERADMIN_EMAIL = 'admin@example.com'
    const { payload, calls } = makePayload({
      users: [{ id: 'u1', email: 'admin@example.com', role: 'member' }],
    })

    await bootstrapFirstSuperadmin(payload, TENANT)

    expect(calls).toContainEqual({
      method: 'update',
      collection: 'users',
      data: { role: 'superadmin' },
    })
    expect(calls).toContainEqual({
      method: 'updateGlobal',
      data: expect.objectContaining({
        superadminEmail: 'admin@example.com',
        method: 'promoted',
      }) as unknown as Record<string, unknown>,
    })
    expect(calls.some((call) => call.method === 'create' && call.collection === 'users')).toBe(false)
  })

  it('membuat superadmin dan owner tenant dari database kosong', async () => {
    process.env.BOOTSTRAP_SUPERADMIN_EMAIL = 'admin@example.com'
    const { payload, calls } = makePayload({ users: [] })

    await bootstrapFirstSuperadmin(payload, TENANT)

    expect(calls).toContainEqual({
      method: 'create',
      collection: 'users',
      data: expect.objectContaining({
        email: 'admin@example.com',
        role: 'superadmin',
      }) as unknown as Record<string, unknown>,
    })
    expect(calls.some((call) => call.collection === 'tenant-memberships')).toBe(true)
    expect(calls.some((call) => call.method === 'db.updateOne' && call.collection === 'users')).toBe(
      true,
    )
    expect(calls).toContainEqual({
      method: 'updateGlobal',
      data: expect.objectContaining({ method: 'created' }) as unknown as Record<string, unknown>,
    })
  })

  it('tidak membuat akun baru bila sudah ada user dengan email lain', async () => {
    process.env.BOOTSTRAP_SUPERADMIN_EMAIL = 'admin@example.com'
    const { payload, calls } = makePayload({
      users: [{ id: 'u2', email: 'other@example.com', role: 'member' }],
    })

    await bootstrapFirstSuperadmin(payload, TENANT)

    expect(calls.some((call) => call.method === 'create')).toBe(false)
    expect(calls.some((call) => call.method === 'updateGlobal')).toBe(false)
  })
})
