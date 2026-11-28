import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

import { CACHE_TAGS, cacheQuery } from '@/platform/cache'

import type { PublicBranchDTO } from './types'

export type PublicBranchQuery = {
  tenantID: string
  limit: number
}

const findPublicBranches = cacheQuery(
  { key: 'bridge:public-branches', tags: [CACHE_TAGS.branches] },
  async ({ tenantID, limit }: PublicBranchQuery) => {
    const payload = await getPayload({ config })
    const result = await payload.find({
      collection: 'branches',
      where: { tenant: { equals: tenantID }, showOnWebsite: { equals: true } },
      limit,
      depth: 0,
      overrideAccess: true,
      sort: '-isMainBranch,name',
    })

    return result.docs.map<PublicBranchDTO>((doc) => ({
      name: String(doc.name || ''),
      city: (doc.city as string | null | undefined) ?? null,
      address: (doc.address as string | null | undefined) ?? null,
      phone: (doc.phone as string | null | undefined) ?? null,
      isMainBranch: Boolean(doc.isMainBranch),
    }))
  },
)

/** Hanya cabang yang ditandai `showOnWebsite` yang tampil di website publik. */
export async function getPublicBranches(query: PublicBranchQuery): Promise<PublicBranchDTO[]> {
  if (!query.tenantID) return []
  try {
    return await findPublicBranches(query)
  } catch {
    return []
  }
}
