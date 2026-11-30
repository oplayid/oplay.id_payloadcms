import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { effectiveRoleLabel } from '@/lib/platform/effectiveRole'

type Row = Record<string, unknown>

function fakePayload({
  tenant = { isRootPlatform: false, workspaceCategory: 'company-profile' },
  memberships = [] as Row[],
  grants = [] as Row[],
} = {}) {
  return {
    findByID: vi.fn(async () => tenant),
    find: vi.fn(async ({ collection }: { collection: string }) => ({
      docs: collection === 'tenant-memberships' ? memberships : grants,
    })),
  } as unknown as Payload
}

function baseArgs(payload: Payload, user: Row, overrides: Partial<Parameters<typeof effectiveRoleLabel>[0]> = {}) {
  return {
    payload,
    user,
    tenantID: 'tenant-a',
    branchID: null,
    enabledModules: ['web-builder', 'legal-cases', 'ecommerce-catalog'],
    ...overrides,
  }
}

describe('label peran final dashboard', () => {
  it('pemilik proyek di root menjadi Pemilik platform', async () => {
    const payload = fakePayload({
      tenant: { isRootPlatform: true, workspaceCategory: 'platform' },
      memberships: [
        { user: 'u1', tenant: 'tenant-a', tenantRole: 'owner', status: 'active' },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u1', role: 'superadmin' })),
    ).resolves.toBe('Pemilik platform')
  })

  it('owner child tetap Pengelola utama', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u2', tenant: 'tenant-a', tenantRole: 'owner', status: 'active' },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u2', role: 'member' })),
    ).resolves.toBe('Pengelola utama')
  })

  it('superadmin tanpa keanggotaan menjadi Pengelola platform', async () => {
    const payload = fakePayload()

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u3', role: 'superadmin' })),
    ).resolves.toBe('Pengelola platform')
  })

  it('branch manager mengikuti cabang aktif', async () => {
    const payload = fakePayload({
      memberships: [
        {
          user: 'u4',
          tenant: 'tenant-a',
          tenantRole: 'branch_manager',
          branch: 'branch-sby',
          status: 'active',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(
        baseArgs(payload, { id: 'u4', role: 'member' }, { branchID: 'branch-sby' }),
      ),
    ).resolves.toBe('Pengelola cabang')

    await expect(
      effectiveRoleLabel(
        baseArgs(payload, { id: 'u4', role: 'member' }, { branchID: 'branch-jkt' }),
      ),
    ).resolves.toBe('Anggota')
  })

  it('grant Web usang tidak mengubah label anggota', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u5', tenant: 'tenant-a', tenantRole: 'member', status: 'active' },
      ],
      grants: [
        {
          user: 'u5',
          tenant: 'tenant-a',
          module: 'web-builder',
          role: 'editor',
          scope: 'tenant',
          status: 'active',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u5', role: 'member' })),
    ).resolves.toBe('Anggota')
  })

  it('grant Katalog usang tidak mengubah label anggota', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u6', tenant: 'tenant-a', tenantRole: 'member', status: 'active' },
      ],
      grants: [
        {
          user: 'u6',
          tenant: 'tenant-a',
          module: 'ecommerce-catalog',
          role: 'marketing',
          scope: 'tenant',
          status: 'active',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u6', role: 'member' })),
    ).resolves.toBe('Anggota')
  })

  it('multi-grant memakai peran level tertinggi', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u7', tenant: 'tenant-a', tenantRole: 'member', status: 'active' },
      ],
      grants: [
        {
          user: 'u7',
          tenant: 'tenant-a',
          module: 'legal-cases',
          role: 'senior_associate',
          scope: 'tenant',
          status: 'active',
        },
        {
          user: 'u7',
          tenant: 'tenant-a',
          module: 'web-builder',
          role: 'editor',
          scope: 'tenant',
          status: 'active',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u7', role: 'member' })),
    ).resolves.toBe('Pengacara senior')
  })

  it('urutan modul aktif tidak mengangkat grant Web/Katalog usang', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u8', tenant: 'tenant-a', tenantRole: 'member', status: 'active' },
      ],
      grants: [
        {
          user: 'u8',
          tenant: 'tenant-a',
          module: 'ecommerce-catalog',
          role: 'marketing',
          scope: 'tenant',
          status: 'active',
        },
        {
          user: 'u8',
          tenant: 'tenant-a',
          module: 'legal-cases',
          role: 'paralegal',
          scope: 'tenant',
          status: 'active',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(
        baseArgs(payload, { id: 'u8', role: 'member' }, {
          enabledModules: ['ecommerce-catalog', 'legal-cases'],
        }),
      ),
    ).resolves.toBe('Asisten hukum')
  })

  it('grant Legal cabang tidak dipakai tanpa cabang aktif', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u9', tenant: 'tenant-a', tenantRole: 'member', status: 'active' },
      ],
      grants: [
        {
          user: 'u9',
          tenant: 'tenant-a',
          module: 'legal-cases',
          role: 'paralegal',
          scope: 'branch',
          branch: 'branch-sby',
          status: 'active',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u9', role: 'member' })),
    ).resolves.toBe('Anggota')
    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u9', role: 'member' }, { branchID: 'branch-sby' })),
    ).resolves.toBe('Asisten hukum')
  })

  it('data non-aktif diabaikan', async () => {
    const payload = fakePayload({
      memberships: [
        { user: 'u10', tenant: 'tenant-a', tenantRole: 'owner', status: 'inactive' },
      ],
      grants: [
        {
          user: 'u10',
          tenant: 'tenant-a',
          module: 'legal-cases',
          role: 'associate',
          scope: 'tenant',
          status: 'inactive',
        },
      ],
    })

    await expect(
      effectiveRoleLabel(baseArgs(payload, { id: 'u10', role: 'member' })),
    ).resolves.toBe('Anggota')
  })
})
