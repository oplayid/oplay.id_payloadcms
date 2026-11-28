import type { PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import { terapkanBatasLegal } from '@/access/legal/scope'
import { terapkanBatasLayanan } from '@/access/serviceScope'

function requestWith(user: unknown, tenant = 'tenant-1', branch: string | null = null): PayloadRequest {
  return {
    user,
    headers: {
      get: (key: string) => {
        if (key === 'payload-tenant') return tenant
        if (key === 'payload-branch') return branch
        return null
      },
    },
    context: {},
  } as unknown as PayloadRequest
}

const memberWithoutGrant = {
  id: 'user-1',
  role: 'member',
  tenants: [{ tenant: 'tenant-1', tenantRole: 'member', webServiceRole: 'none' }],
}

const webEditor = {
  id: 'user-2',
  role: 'member',
  tenants: [{ tenant: 'tenant-1', tenantRole: 'member', webServiceRole: 'editor' }],
}

const client = {
  id: 'user-3',
  role: 'client',
  tenants: [{ tenant: 'tenant-1', tenantRole: 'member' }],
}

describe('batas akses layanan bersama', () => {
  it('editor Web Builder tetap melihat draft dalam tenant aktif', async () => {
    const hasil = await terapkanBatasLayanan({
      req: requestWith(webEditor),
      module: 'web-builder',
      accessKey: 'read',
      accessResult: true,
      collectionSlug: 'pages',
      allowTenantMemberWithoutGrant: true,
    })

    expect(hasil).not.toBe(false)
    expect(JSON.stringify(hasil)).toContain('tenant-1')
    expect(JSON.stringify(hasil)).not.toContain('_status')
  })

  it('anggota tanpa grant hanya melihat konten Web Builder publish', async () => {
    const hasil = await terapkanBatasLayanan({
      req: requestWith(memberWithoutGrant),
      module: 'web-builder',
      accessKey: 'read',
      accessResult: true,
      collectionSlug: 'pages',
      allowTenantMemberWithoutGrant: true,
    })

    expect(JSON.stringify(hasil)).toContain('_status')
    expect(JSON.stringify(hasil)).toContain('published')
  })

  it('anggota tanpa grant hanya melihat profil anggota yang ditampilkan di website', async () => {
    const hasil = await terapkanBatasLayanan({
      req: requestWith(memberWithoutGrant),
      module: 'web-builder',
      accessKey: 'read',
      accessResult: true,
      collectionSlug: 'members',
      allowTenantMemberWithoutGrant: true,
    })

    expect(JSON.stringify(hasil)).toContain('showOnWebsite')
  })

  it('anggota tanpa grant tidak melihat koleksi Web Builder non-publik', async () => {
    const hasil = await terapkanBatasLayanan({
      req: requestWith(memberWithoutGrant),
      module: 'web-builder',
      accessKey: 'read',
      accessResult: true,
      collectionSlug: 'themes',
      allowTenantMemberWithoutGrant: true,
    })

    expect(hasil).toBe(false)
  })

  it('klien portal melihat produk yang ditandai publik saja', async () => {
    const hasil = await terapkanBatasLayanan({
      req: requestWith(client),
      module: 'ecommerce-catalog',
      accessKey: 'read',
      accessResult: true,
      collectionSlug: 'products',
      allowTenantMemberWithoutGrant: true,
    })

    expect(JSON.stringify(hasil)).toContain('showOnWebsite')
  })

  it('grant bercabang menolak cabang aktif di luar wewenang', async () => {
    const branchScoped = {
      id: 'user-4',
      role: 'member',
      tenants: [
        {
          tenant: 'tenant-1',
          tenantRole: 'member',
          webServiceRole: 'editor',
          webServiceScope: 'branch',
          webServiceBranch: 'branch-a',
          branch: 'branch-a',
        },
      ],
    }

    const hasil = await terapkanBatasLayanan({
      req: requestWith(branchScoped, 'tenant-1', 'branch-b'),
      module: 'web-builder',
      accessKey: 'read',
      accessResult: true,
      collectionSlug: 'pages',
      allowTenantMemberWithoutGrant: true,
    })

    expect(hasil).toBe(false)
  })

  it('penulisan tidak boleh memindahkan dokumen ke tenant lain', async () => {
    const hasil = await terapkanBatasLayanan({
      req: requestWith(webEditor),
      module: 'web-builder',
      accessKey: 'update',
      accessResult: true,
      data: { tenant: 'tenant-2' },
    })

    expect(hasil).toBe(false)
  })

  it('pembatas Legal lama tetap memberi klien batas tenant', async () => {
    const hasil = await terapkanBatasLegal({
      req: requestWith(client),
      accessKey: 'read',
      accessResult: true,
    })

    expect(hasil).not.toBe(false)
    expect(JSON.stringify(hasil)).toContain('tenant-1')
  })
})
