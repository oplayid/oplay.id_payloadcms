import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

import { CACHE_TAGS, cacheQuery } from '@/platform/cache'

import type { PublicLegalImpactDTO } from './types'

const countPublicImpact = cacheQuery(
  {
    key: 'bridge:public-legal-impact',
    tags: [CACHE_TAGS.pages, CACHE_TAGS.branches, CACHE_TAGS.legal],
  },
  async (tenantID: string): Promise<PublicLegalImpactDTO> => {
    const payload = await getPayload({ config })
    const [matters, dockets, branches] = await Promise.all([
      payload.count({
        collection: 'matters',
        where: { tenant: { equals: tenantID } } as never,
        overrideAccess: true,
      }),
      payload.count({
        collection: 'dockets',
        where: { tenant: { equals: tenantID } } as never,
        overrideAccess: true,
      }),
      payload.count({
        collection: 'branches',
        where: { tenant: { equals: tenantID } } as never,
        overrideAccess: true,
      }),
    ])

    return {
      matters: matters.totalDocs,
      dockets: dockets.totalDocs,
      branches: branches.totalDocs,
    }
  },
)

/** Agregat statistik hukum; tidak mengekspos dokumen perkara apa pun. */
export async function getPublicLegalImpact(
  tenantID: string,
): Promise<PublicLegalImpactDTO> {
  if (!tenantID) return { matters: 0, dockets: 0, branches: 0 }
  try {
    return await countPublicImpact(tenantID)
  } catch {
    return { matters: 0, dockets: 0, branches: 0 }
  }
}
