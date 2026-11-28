import type { PayloadRequest, Where } from 'payload'

import { relationID } from '@/lib/platform/ids'

import {
  getEntryTenantID,
  getRequestBranchID,
  getRequestEffectiveTenantID,
  getServiceAccessibleBranchIDs,
  getTenantAccessEntries,
  getUserServiceGrants,
  isClient,
  type ServiceModule,
} from './legal/roles'

/**
 * Batas permintaan yang dipakai bersama oleh ketiga layanan. Legal memakai
 * batas penuh; Web Builder dan E-Commerce memakai batas yang sama, lalu
 * menambahkan filter publik untuk pengguna tanpa grant layanan.
 */
export type ServiceRequestScope = {
  ditolak: boolean
  tenantID: string | null
  branchID: string | null
  branchIDs: string[] | null
  hasServiceGrant: boolean
  isClient: boolean
}

const DITOLAK: ServiceRequestScope = {
  ditolak: true,
  tenantID: null,
  branchID: null,
  branchIDs: null,
  hasServiceGrant: false,
  isClient: false,
}

const WEB_PUBLIC_COLLECTIONS = new Set(['pages', 'posts', 'events', 'members'])
const CATALOG_PUBLIC_COLLECTIONS = new Set(['products'])

export async function resolveServiceRequestScope(
  req: PayloadRequest,
  module: ServiceModule,
  options: { allowTenantMemberWithoutGrant?: boolean } = {},
): Promise<ServiceRequestScope> {
  if (!req?.user) return DITOLAK

  const tenantID = await getRequestEffectiveTenantID(req)
  if (!tenantID) return DITOLAK

  const branchID = getRequestBranchID(req)
  const branchIDs = branchID ? [branchID] : null

  // Klien portal tidak punya grant layanan. Legal sudah membatasi datanya di
  // tingkat koleksi; Web/E-Commerce mendapatkan tampilan publik di bawah.
  if (isClient(req.user)) {
    return {
      ditolak: false,
      tenantID,
      branchID,
      branchIDs,
      hasServiceGrant: module === 'legal-cases',
      isClient: true,
    }
  }

  const grants = getUserServiceGrants(req.user, module, tenantID)
  if (grants.length === 0) {
    if (!options.allowTenantMemberWithoutGrant) return DITOLAK
    const anggota = getTenantAccessEntries(req.user).some(
      (entry) => getEntryTenantID(entry) === tenantID,
    )
    if (!anggota) return DITOLAK
    return {
      ditolak: false,
      tenantID,
      branchID,
      branchIDs,
      hasServiceGrant: false,
      isClient: false,
    }
  }

  const accessible = getServiceAccessibleBranchIDs(req.user, module, tenantID)
  if (accessible === null) {
    return {
      ditolak: false,
      tenantID,
      branchID,
      branchIDs,
      hasServiceGrant: true,
      isClient: false,
    }
  }

  if (accessible.length === 0) return DITOLAK
  if (branchID && !accessible.includes(branchID)) return DITOLAK

  return {
    ditolak: false,
    tenantID,
    branchID,
    branchIDs: branchID ? [branchID] : accessible,
    hasServiceGrant: true,
    isClient: false,
  }
}

function gabungkanWhere(hasil: unknown, tambahan: Where[]): unknown {
  if (hasil === false) return false
  if (tambahan.length === 0) return hasil
  if (hasil === true || hasil === undefined || hasil === null) {
    return tambahan.length === 1 ? tambahan[0] : { and: tambahan }
  }
  return { and: [hasil as Where, ...tambahan] }
}

function filterPublik(
  module: ServiceModule,
  collectionSlug: string | undefined,
  hasServiceGrant: boolean,
): Where[] {
  if (hasServiceGrant || !collectionSlug) return []

  if (module === 'web-builder' && WEB_PUBLIC_COLLECTIONS.has(collectionSlug)) {
    return [
      { _status: { equals: 'published' } } as Where,
      // Sama seperti jalur anonim: profil anggota yang disembunyikan tidak
      // boleh terbaca oleh anggota tenant yang tidak punya grant Web Builder.
      ...(collectionSlug === 'members'
        ? ([{ showOnWebsite: { equals: true } } as Where])
        : []),
    ]
  }
  if (module === 'ecommerce-catalog' && CATALOG_PUBLIC_COLLECTIONS.has(collectionSlug)) {
    return [{ showOnWebsite: { equals: true } } as Where]
  }
  return []
}

/**
 * Menyempitkan hasil aturan asli koleksi dengan ruang kerja aktif dan batas
 * cabang. Untuk penulisan, nilai cabang pada data juga divalidasi agar tidak
 * ada dokumen yang dibuat di luar batas grant.
 */
export async function terapkanBatasLayanan(args: {
  req: PayloadRequest
  module: ServiceModule
  accessKey?: string
  accessResult: unknown
  data?: Record<string, unknown>
  collectionSlug?: string
  allowTenantMemberWithoutGrant?: boolean
}): Promise<unknown> {
  const {
    req,
    module,
    accessKey,
    accessResult,
    data,
    collectionSlug,
    allowTenantMemberWithoutGrant = false,
  } = args

  if (accessResult === false) return false
  if (req?.context?.skipLegalBranchCheck === true || req?.context?.skipServiceBranchCheck === true) {
    return accessResult
  }

  const batas = await resolveServiceRequestScope(req, module, {
    allowTenantMemberWithoutGrant,
  })
  if (batas.ditolak) return false

  const klausa: Where[] = [{ tenant: { equals: batas.tenantID } } as Where]

  if (batas.branchIDs && batas.branchIDs.length > 0) {
    klausa.push(
      (batas.branchIDs.length === 1
        ? { branch: { equals: batas.branchIDs[0] } }
        : { branch: { in: batas.branchIDs } }) as Where,
    )
  }

  if (accessKey === 'read') {
    const publik = filterPublik(module, collectionSlug, batas.hasServiceGrant)
    if (!batas.hasServiceGrant && publik.length === 0) return false
    return gabungkanWhere(accessResult, [...klausa, ...publik])
  }

  if (!batas.hasServiceGrant) return false

  if (accessKey === 'create' || accessKey === 'update') {
    const tenantDiminta = relationID(data?.tenant)
    if (tenantDiminta && tenantDiminta !== batas.tenantID) return false

    if (batas.branchIDs && accessKey === 'create') {
      const cabangDiminta = relationID(data?.branch)
      if (!cabangDiminta || !batas.branchIDs.includes(cabangDiminta)) return false
    }
    // Saat update, cabang boleh tidak dikirim bila tidak diubah. Jika dikirim,
    // nilainya tetap harus berada di dalam batas grant.
    if (batas.branchIDs && accessKey === 'update' && data && 'branch' in data) {
      const cabangDiminta = relationID(data.branch)
      if (!cabangDiminta || !batas.branchIDs.includes(cabangDiminta)) return false
    }
    return accessResult
  }

  return gabungkanWhere(accessResult, klausa)
}
