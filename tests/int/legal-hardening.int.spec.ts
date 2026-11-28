import { describe, expect, it } from 'vitest'

import { resolveLegalRequestScope, terapkanBatasLegal } from '@/access/legal/scope'
import { isRequestServiceModuleEnabled } from '@/access/legal/roles'
import { Activities } from '@/collections/legal/Activities'
import { Invoices } from '@/collections/legal/Invoices'
import { LegalDocuments } from '@/collections/legal/LegalDocuments'
import { Matters } from '@/collections/legal/Matters'
import { conflictCheckEndpoint } from '@/endpoints/legal/conflictCheck'
import { generateMatterNumber } from '@/hooks/legal/generateMatterNumber'
import { calculateInvoiceTotals } from '@/hooks/legal/invoiceHooks'
import { CACHE_TAGS } from '@/platform/cache'
import { SERVICE_EVENT_TAGS } from '@/platform/events'

const TENANT_A = 'tenant-a'
const TENANT_B = 'tenant-b'
const BRANCH_A = 'branch-a'
const BRANCH_B = 'branch-b'

type FieldLike = {
  name?: string
  access?: {
    create?: (args: any) => unknown
    update?: (args: any) => unknown
  }
  filterOptions?: (args: any) => Promise<unknown> | unknown
}

const associateDiCabangA = {
  id: 'associate-a',
  role: 'member',
  tenants: [
    {
      tenant: TENANT_A,
      tenantRole: 'member',
      legalServiceRole: 'associate',
      legalServiceScope: 'branch',
      legalServiceBranch: BRANCH_A,
    },
  ],
}

const associateDiDuaTenant = {
  id: 'associate-multi',
  role: 'member',
  tenants: [
    {
      tenant: TENANT_A,
      tenantRole: 'member',
      legalServiceRole: 'associate',
      legalServiceScope: 'branch',
      legalServiceBranch: BRANCH_A,
    },
    {
      tenant: TENANT_B,
      tenantRole: 'member',
      legalServiceRole: 'associate',
      legalServiceScope: 'branch',
      legalServiceBranch: BRANCH_B,
    },
  ],
}

const fakeReq = (user: unknown, tenant: string, branch?: string): any => ({
  user,
  context: {},
  headers: new Headers({
    'payload-tenant': tenant,
    ...(branch ? { 'payload-branch': branch } : {}),
  }),
  payload: {
    collections: {},
    db: { defaultIDType: 'mongodb-objectid' },
  },
})

function field(slug: string, name: string): FieldLike {
  const collection = (slug as never) === ('activities' as never) ? Activities : Invoices
  const found = (collection.fields as FieldLike[]).find((entry) => entry.name === name)
  if (!found) throw new Error(`Kolom ${name} tidak ditemukan pada ${slug}`)
  return found
}

describe('pengerasan akses Legal', () => {
  it('menolak permintaan yang memakai cabang di luar grant', async () => {
    const reqSalah = fakeReq(associateDiCabangA, TENANT_A, BRANCH_B)
    expect(await resolveLegalRequestScope(reqSalah)).toMatchObject({ ditolak: true })
    await expect(
      terapkanBatasLegal({ req: reqSalah, accessKey: 'read', accessResult: true }),
    ).resolves.toBe(false)
    await expect(
      terapkanBatasLegal({
        req: reqSalah,
        accessKey: 'create',
        accessResult: true,
        data: { branch: BRANCH_B },
      }),
    ).resolves.toBe(false)

    const reqBenar = fakeReq(associateDiCabangA, TENANT_A, BRANCH_A)
    await expect(
      terapkanBatasLegal({ req: reqBenar, accessKey: 'read', accessResult: true }),
    ).resolves.toEqual({
      and: [{ tenant: { equals: TENANT_A } }, { branch: { equals: BRANCH_A } }],
    })
  })

  it('mengikat kueri ke tenant aktif, bukan ke semua keanggotaan', async () => {
    const req = fakeReq(associateDiDuaTenant, TENANT_A, BRANCH_A)
    const hasil = await terapkanBatasLegal({ req, accessKey: 'read', accessResult: true })
    const teks = JSON.stringify(hasil)
    expect(teks).toContain(TENANT_A)
    expect(teks).not.toContain(TENANT_B)
  })

  it('menolak modul yang tidak aktif pada tenant pilihan', async () => {
    const req = fakeReq(associateDiDuaTenant, TENANT_B, BRANCH_B)
    req.payload.findByID = async () => ({
      id: TENANT_B,
      status: 'active',
      enabledModules: ['web-builder'],
    })
    expect(await isRequestServiceModuleEnabled(req, 'legal-cases')).toBe(false)
  })

  it('mencerminkan aturan baca ke readVersions pada koleksi ber versi', () => {
    for (const [slug, collection] of [
      ['matters', Matters],
      ['legal-documents', LegalDocuments],
      ['invoices', Invoices],
    ] as const) {
      expect(collection.access?.readVersions, slug).toBe(collection.access?.read)
      expect(typeof collection.access?.readVersions, slug).toBe('function')
    }
  })

  it('mencegah pembuat aktivitas menyetujui pekerjaannya sendiri', async () => {
    const status = field('activities', 'approvalStatus')
    const tulis = status.access?.update
    if (!tulis) throw new Error('Kolom approvalStatus tidak memiliki access.update')

    const associate = fakeReq(associateDiCabangA, TENANT_A, BRANCH_A)
    expect(
      await Promise.resolve(tulis({ req: associate, siblingData: { approvalStatus: 'approved' } })),
    ).toBe(false)

    const direktur = fakeReq(
      {
        id: 'direktur',
        role: 'member',
        tenants: [
          {
            tenant: TENANT_A,
            tenantRole: 'member',
            legalServiceRole: 'direktur',
            legalServiceScope: 'tenant',
          },
        ],
      },
      TENANT_A,
      BRANCH_A,
    )
    expect(
      await Promise.resolve(tulis({ req: direktur, siblingData: { approvalStatus: 'approved' } })),
    ).toBe(true)

    const tagihan = field('activities', 'billingStatus')
    const tulisTagihan = tagihan.access?.update
    if (!tulisTagihan) throw new Error('Kolom billingStatus tidak memiliki access.update')
    expect(
      await Promise.resolve(tulisTagihan({ req: direktur, siblingData: { billingStatus: 'paid' } })),
    ).toBe(false)
  })

  it('membatasi kolom ekonomi faktur untuk keuangan dan pimpinan', async () => {
    const manual = field('invoices', 'manualAmount')
    const tulis = manual.access?.update
    if (!tulis) throw new Error('Kolom manualAmount tidak memiliki access.update')

    expect(await Promise.resolve(tulis({ req: fakeReq(associateDiCabangA, TENANT_A) }))).toBe(false)

    const bendahara = fakeReq(
      {
        id: 'bendahara',
        role: 'member',
        tenants: [
          {
            tenant: TENANT_A,
            tenantRole: 'member',
            legalServiceRole: 'bendahara',
            legalServiceScope: 'tenant',
          },
        ],
      },
      TENANT_A,
    )
    expect(await Promise.resolve(tulis({ req: bendahara }))).toBe(true)
  })

  it('mengikat rincian faktur pada perkara yang sama', async () => {
    const rincian = field('invoices', 'billedActivities')
    if (!rincian.filterOptions) throw new Error('Kolom billedActivities tidak memiliki filterOptions')
    const where = (await rincian.filterOptions({
      req: fakeReq(associateDiCabangA, TENANT_A),
      data: { matter: 'perkara-1' },
    })) as Record<string, unknown>
    const teks = JSON.stringify(where)
    expect(teks).toContain('perkara-1')
    expect(teks).toContain('approved')
    expect(teks).toContain('unbilled')

    const tanpaPerkara = await rincian.filterOptions({
      req: fakeReq(associateDiCabangA, TENANT_A),
      data: {},
    })
    expect(JSON.stringify(tanpaPerkara)).not.toContain('perkara-1')
  })

  it('membuang nomor perkara dan nomor faktur yang dikirim klien', async () => {
    const reqPerkara = fakeReq(associateDiCabangA, TENANT_A)
    reqPerkara.payload.count = async () => ({ totalDocs: 4 })
    const dataPerkara: Record<string, unknown> = {
      matterNumber: 'LIT/2026/001',
      matterType: 'litigation',
    }
    await generateMatterNumber({ data: dataPerkara, operation: 'create', req: reqPerkara } as never)
    expect(dataPerkara.matterNumber).toMatch(/^LIT\/\d{4}\/005$/)

    const reqFaktur = fakeReq(associateDiCabangA, TENANT_A)
    reqFaktur.payload.count = async () => ({ totalDocs: 2 })
    const { generateInvoiceNumber } = await import('@/hooks/legal/invoiceHooks')
    const dataFaktur: Record<string, unknown> = { invoiceNumber: 'INV/2026/999' }
    await generateInvoiceNumber({
      data: dataFaktur,
      operation: 'create',
      req: reqFaktur,
    } as never)
    expect(dataFaktur.invoiceNumber).toMatch(/^INV\/\d{4}\/0003$/)
  })

  it('menghitung rincian faktur hanya untuk perkara faktur', async () => {
    let whereDigunakan: unknown = null
    const req = fakeReq(associateDiCabangA, TENANT_A)
    req.payload.find = async (args: { where?: unknown }) => {
      whereDigunakan = args.where
      return { docs: [] }
    }
    const data: Record<string, unknown> = {
      matter: 'perkara-1',
      billedActivities: ['aktivitas-cabang-lain'],
    }
    await calculateInvoiceTotals({ data, originalDoc: undefined, req } as never)
    expect(JSON.stringify(whereDigunakan)).toContain('perkara-1')
    expect(JSON.stringify(whereDigunakan)).toContain('aktivitas-cabang-lain')
  })

  it('menolak pemeriksaan konflik tanpa akses layanan aktif', async () => {
    const handler = conflictCheckEndpoint.handler as (req: any) => Promise<unknown>
    const klien = fakeReq(
      { id: 'client', role: 'client', clientProfile: 'kontak-klien' },
      TENANT_A,
    )
    await expect(handler(klien)).rejects.toThrow(
      /Klien tidak dapat menjalankan pemeriksaan konflik/,
    )

    const tanpaAkses = fakeReq(
      {
        id: 'tanpa-grant',
        role: 'member',
        tenants: [{ tenant: TENANT_A, tenantRole: 'member' }],
      },
      TENANT_A,
    )
    tanpaAkses.payload.findByID = async () => ({
      id: TENANT_A,
      status: 'active',
      enabledModules: ['legal-cases'],
    })
    await expect(handler(tanpaAkses)).rejects.toThrow(/Akses layanan perkara wajib dimiliki/)
  })

  it('menghubungkan perubahan agenda dan cabang ke cache jembatan publik', () => {
    expect(SERVICE_EVENT_TAGS['legal.docket.changed']).toContain(CACHE_TAGS.legal)
    expect(SERVICE_EVENT_TAGS['legal.docket.changed']).toContain(CACHE_TAGS.pages)
    expect(SERVICE_EVENT_TAGS['shared.branch.changed']).toContain(CACHE_TAGS.branches)
  })
})
