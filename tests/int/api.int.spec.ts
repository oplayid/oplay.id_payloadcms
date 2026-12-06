import { Users } from '@/collections/shared/Users'
import { getLoginDestination, safeRedirectPath } from '@/lib/authFlow'
import {
  coerceFieldValue,
  findDashboardDocumentByID,
  scopeWhere,
  type DashboardFieldView,
  type DashboardTenantContext,
} from '@/lib/dashboardCrud'

import { describe, it, expect } from 'vitest'

describe('API', () => {
  // Test integrasi database dijalankan eksplisit supaya suite unit tetap stabil
  // bila MongoDB tidak tersedia (misalnya pada lingkungan tanpa layanan DB).
  it.skipIf(process.env.RUN_DB_TESTS !== 'true')('fetches users', async () => {
    const [{ getPayload }, { default: config }] = await Promise.all([
      import('payload'),
      import('@/payload.config'),
    ])
    const payload = await getPayload({ config })
    const users = await payload.find({ collection: 'users' })
    expect(users).toBeDefined()
  })
})

describe('admin access hardening', () => {
  type RoleField = {
    name: 'role'
    access?: {
      update?: (args: unknown) => boolean | Promise<boolean>
    }
  }

  const roleField = Users.fields.find(
    (field) => (field as { name?: string }).name === 'role',
  ) as RoleField | undefined

  it('exposes a role field with write access', () => {
    expect(roleField).toBeDefined()
    expect(typeof roleField?.access?.update).toBe('function')
  })

  it('keeps platform role assignment superadmin-only', async () => {
    const writeRole = roleField?.access?.update
    if (!writeRole) throw new Error('Role field access is missing')

    const managerReq = {
      user: {
        id: '1',
        role: 'member',
        tenants: [{ tenant: 'tenant-a', tenantRole: 'manager' }],
      },
    } as never
    const superadminReq = { user: { id: '2', role: 'superadmin' } } as never

    await expect(
      Promise.resolve(writeRole({ req: managerReq, data: { role: 'superadmin' } } as never)),
    ).resolves.toBe(false)
    await expect(
      Promise.resolve(writeRole({ req: managerReq, data: { role: 'member' } } as never)),
    ).resolves.toBe(false)
    await expect(
      Promise.resolve(writeRole({ req: superadminReq, data: { role: 'superadmin' } } as never)),
    ).resolves.toBe(true)
  })

  it('sanitizes admin redirects for non-superadmins', () => {
    expect(safeRedirectPath('//evil.example')).toBeNull()
    expect(getLoginDestination('member', '/admin/collections/users')).toBe('/dashboard')
    expect(getLoginDestination('member')).toBe('/dashboard')
    expect(getLoginDestination('superadmin', '/admin/collections/users')).toBe(
      '/admin/collections/users',
    )
  })
})

describe('dashboard CRUD hardening', () => {
  const context = (overrides: Partial<DashboardTenantContext> = {}): DashboardTenantContext => ({
    blocked: false,
    branchID: null,
    locale: 'id',
    req: {},
    tenantID: 'tenant-a',
    timeZone: 'Asia/Jakarta',
    ...overrides,
  })

  it('blocks every query when the host tenant is not available to the user', () => {
    const blocked = context({ blocked: true, tenantID: null })
    expect(scopeWhere('pages', { title: { equals: 'x' } }, blocked, null)).toEqual({
      id: { equals: '__oplay_dashboard_blocked__' },
    })
  })

  it('scopes tenant collections to the active tenant', () => {
    expect(
      scopeWhere('pages', { title: { equals: 'x' } }, context(), {
        role: 'member',
        tenants: [
          {
            tenant: 'tenant-a',
            tenantRole: 'owner',
          },
        ],
      }),
    ).toEqual({
      and: [
        { title: { equals: 'x' } },
        { tenant: { equals: 'tenant-a' } },
      ],
    })
  })

  it('blocks legacy member without an explicit membership', () => {
    expect(scopeWhere('pages', { title: { equals: 'x' } }, context(), { role: 'member' })).toEqual({
      id: { equals: '__oplay_dashboard_blocked__' },
    })
  })

  it('does not read a document while the workspace is blocked', async () => {
    await expect(
      findDashboardDocumentByID({
        context: context({ blocked: true, tenantID: null }),
        id: 'anything',
        payload: {},
        slug: 'pages',
        user: null,
      }),
    ).resolves.toBeNull()
  })

  it('treats blank complex values as no-change and rejects invalid numbers', () => {
    const base = { label: 'Field', name: 'field', required: false, readOnly: false, system: false }
    const jsonField = { ...base, type: 'json' } as DashboardFieldView
    const numberField = { ...base, type: 'number' } as DashboardFieldView

    expect(coerceFieldValue(jsonField, '')).toBeUndefined()
    expect(() => coerceFieldValue(numberField, 'abc')).toThrow(/harus berupa angka/)
  })
})
