import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

import { CACHE_TAGS, cacheQuery } from '@/platform/cache'

import type { PublicCatalogProductDTO } from './types'

export type PublicCatalogQuery = {
  tenantID: string
  limit: number
  categoryID?: string
  onlyFeatured?: boolean
}

const findPublicProducts = cacheQuery(
  { key: 'bridge:public-catalog-products', tags: [CACHE_TAGS.products] },
  async ({ tenantID, limit, categoryID, onlyFeatured }: PublicCatalogQuery) => {
    const payload = await getPayload({ config })
    const result = await payload.find({
      collection: 'products',
      where: {
        tenant: { equals: tenantID },
        showOnWebsite: { equals: true },
        ...(onlyFeatured ? { isFeatured: { equals: true } } : {}),
        ...(categoryID ? { category: { equals: categoryID } } : {}),
      } as never,
      limit,
      depth: 0,
      overrideAccess: true,
      sort: '-updatedAt',
    })

    return result.docs.map<PublicCatalogProductDTO>((doc) => ({
      id: String(doc.id),
      name: String(doc.name || ''),
      price: typeof doc.price === 'number' ? doc.price : null,
      discountPrice: typeof doc.discountPrice === 'number' ? doc.discountPrice : null,
      stockStatus: typeof doc.stockStatus === 'string' ? doc.stockStatus : 'in-stock',
      whatsappNumber: typeof doc.whatsappNumber === 'string' ? doc.whatsappNumber : null,
      images: doc.images,
    }))
  },
)

/** Satu-satunya jalan bagi Web Builder untuk membaca katalog publik. */
export async function getPublicCatalogProducts(
  query: PublicCatalogQuery,
): Promise<PublicCatalogProductDTO[]> {
  if (!query.tenantID) return []
  try {
    return await findPublicProducts(query)
  } catch {
    return []
  }
}
