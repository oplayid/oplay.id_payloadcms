import { beforeEach, describe, expect, it, vi } from 'vitest'

import { assignTenantOwner } from '@/lib/platform/assignOwner'

type Doc = Record<string, any>

function relationID(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const record = value as { id?: unknown }
    return record.id === null || record.id === undefined ? null : String(record.id)
  }
  return String(value)
}

function matches(doc: Doc, where: Doc | undefined): boolean {
  if (!where) return true
  if (Array.isArray(where.and)) return where.and.every((clause: Doc) => matches(doc, clause))
  if (Array.isArray(where.or)) return where.or.some((clause: Doc) => matches(doc, clause))

  return Object.entries(where).every(([key, condition]) => {
    const rule = (condition ?? {}) as Doc
    const actual = doc[key]
    if ('equals' in rule) return relationID(actual) === relationID(rule.equals)
    if ('not_equals' in rule) return relationID(actual) !== relationID(rule.not_equals)
    return true
  })
}

function makePayload() {
  const users = new Map<string, Doc>([
    ['user-1', { id: 'user-1', email: 'admin@example.com', role: 'superadmin' }],
    ['user-2', { id: 'user-2', email: 'owner@klien.example', role: 'member' }],
    ['user-3', { id: 'user-3', email: 'klien@example.com', role: 'client' }],
  ])
  const tenants = new Map<string, Doc>([
    ['tenant-a', { id: 'tenant-a', slug: 'klien-a', parent: 'root' }],
  ])
  const memberships = new Map<string, Doc>()
  const created: Doc[] = []
  const updated: Doc[] = []

  const payload = {
    find: async ({ collection, where }: { collection: string; where?: Doc }) => {
      const store =
        collection === 'users'
          ? users
          : collection === 'tenants'
            ? tenants
            : collection === 'tenant-memberships'
              ? memberships
              : new Map<string, Doc>()
      return { docs: [...store.values()].filter((doc) => matches(doc, where)) }
    },
    create: async ({ collection, data }: { collection: string; data: Doc }) => {
      const doc = { id: `${collection}-${created.length + 1}`, ...data }
      created.push({ collection, data })
      if (collection === 'tenant-memberships') memberships.set(String(doc.id), doc)
      return doc
    },
    update: async ({ collection, id, data }: { collection: string; id: string; data: Doc }) => {
      updated.push({ collection, id, data })
      const store = collection === 'tenant-memberships' ? memberships : new Map<string, Doc>()
      const current = store.get(String(id))
      if (!current) return null
      const next = { ...current, ...data }
      store.set(String(id), next)
      return next
    },
  }

  return { payload: payload as never, users, tenants, memberships, created, updated }
}

describe('penetapan owner tenant', () => {
  beforeEach(() => {
    delete process.env.BOOTSTRAP_SUPERADMIN_EMAIL
  })

  it('menerima owner ber-role member dengan actor superadmin', async () => {
    const { payload, created } = makePayload()
    const sync = vi.fn()

    const result = await assignTenantOwner({
      payload,
      email: 'owner@klien.example',
      tenantRef: 'klien-a',
      actorEmail: 'admin@example.com',
      sync,
    })

    expect(result).toMatchObject({
      userID: 'user-2',
      tenantID: 'tenant-a',
      actorID: 'user-1',
      role: 'member',
      created: true,
    })
    expect(created[0]).toMatchObject({
      collection: 'tenant-memberships',
      data: {
        user: 'user-2',
        tenant: 'tenant-a',
        tenantRole: 'owner',
        status: 'active',
        assignedBy: 'user-1',
      },
    })
    expect(sync).toHaveBeenCalledWith(expect.objectContaining({ userID: 'user-2' }))
  })

  it('menolak akun client portal menjadi owner', async () => {
    const { payload, created } = makePayload()

    await expect(
      assignTenantOwner({
        payload,
        email: 'klien@example.com',
        tenantRef: 'klien-a',
        actorEmail: 'admin@example.com',
        sync: vi.fn(),
      }),
    ).rejects.toThrow(/client portal tidak boleh menjadi owner/)

    expect(created).toHaveLength(0)
  })

  it('mengaktifkan kembali keanggotaan owner yang sudah ada', async () => {
    const { payload, memberships, created, updated } = makePayload()
    memberships.set('membership-1', {
      id: 'membership-1',
      user: 'user-2',
      tenant: 'tenant-a',
      tenantRole: 'owner',
      status: 'suspended',
    })

    const result = await assignTenantOwner({
      payload,
      email: 'owner@klien.example',
      tenantRef: 'tenant-a',
      actorEmail: 'admin@example.com',
      sync: vi.fn(),
    })

    expect(result.created).toBe(false)
    expect(result.membershipID).toBe('membership-1')
    expect(created).toHaveLength(0)
    expect(updated[0]).toMatchObject({
      collection: 'tenant-memberships',
      id: 'membership-1',
      data: { status: 'active' },
    })
  })

  it('memakai bootstrap superadmin sebagai actor bukan target', async () => {
    const { payload, created } = makePayload()
    process.env.BOOTSTRAP_SUPERADMIN_EMAIL = 'admin@example.com'

    const result = await assignTenantOwner({
      payload,
      email: 'owner@klien.example',
      tenantRef: 'klien-a',
      sync: vi.fn(),
    })

    expect(result.actorID).toBe('user-1')
    expect(created[0]?.data.assignedBy).toBe('user-1')
  })
})
