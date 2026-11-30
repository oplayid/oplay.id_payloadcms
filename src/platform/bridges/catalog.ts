import 'server-only'

import config from '@payload-config'
import { getPayload } from 'payload'

import type { AppLocale } from '@/i18n/locales'
import { CACHE_TAGS, cacheQuery } from '@/platform/cache'

import type {
  PublicCatalogCategoryDTO,
  PublicCatalogPageDTO,
  PublicCatalogProductDTO,
  PublicCatalogVariantDTO,
} from './types'

export type PublicCatalogQuery = {
  tenantID: string
  limit: number
  page?: number
  categoryID?: string
  onlyFeatured?: boolean
  search?: string
  slug?: string
  locale?: AppLocale
}

type LooseProduct = Record<string, unknown> & {
  id?: unknown
  slug?: unknown
  name?: unknown
  description?: unknown
  price?: unknown
  discountPrice?: unknown
  stockStatus?: unknown
  whatsappNumber?: unknown
  images?: unknown
  variants?: unknown
  category?: unknown
}

function stringValue(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value : null
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function categoryInfo(value: unknown): { id: string | null; name: string | null } {
  if (!value) return { id: null, name: null }
  if (typeof value === 'string') return { id: value, name: null }
  if (typeof value !== 'object') return { id: null, name: null }
  const record = value as { id?: unknown; name?: unknown }
  return {
    id: record.id === undefined || record.id === null ? null : String(record.id),
    name: stringValue(record.name),
  }
}

function mapVariants(value: unknown): PublicCatalogVariantDTO[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const record = item as { name?: unknown; value?: unknown; priceDelta?: unknown }
    const name = stringValue(record.name)
    if (!name) return []
    return [
      {
        name,
        value: stringValue(record.value),
        priceDelta: numberValue(record.priceDelta) ?? 0,
      },
    ]
  })
}

function mapProduct(doc: unknown): PublicCatalogProductDTO {
  const record = (doc || {}) as LooseProduct
  const category = categoryInfo(record.category)
  return {
    id: String(record.id || ''),
    slug: stringValue(record.slug) || '',
    name: stringValue(record.name) || '',
    description: stringValue(record.description),
    categoryID: category.id,
    categoryName: category.name,
    price: numberValue(record.price),
    discountPrice: numberValue(record.discountPrice),
    stockStatus: stringValue(record.stockStatus) || 'in-stock',
    whatsappNumber: stringValue(record.whatsappNumber),
    images: record.images ?? null,
    variants: mapVariants(record.variants),
  }
}

const findPublicCatalogPage = cacheQuery(
  { key: 'bridge:public-catalog-page', tags: [CACHE_TAGS.products] },
  async ({
    tenantID,
    limit,
    page,
    categoryID,
    onlyFeatured,
    search,
    slug,
    locale,
  }: PublicCatalogQuery): Promise<PublicCatalogPageDTO> => {
    const payload = await getPayload({ config })
    const keyword = search?.trim()
    const result = await payload.find({
      collection: 'products',
      where: {
        and: [
          { tenant: { equals: tenantID } },
          { showOnWebsite: { equals: true } },
          ...(slug ? [{ slug: { equals: slug } }] : []),
          ...(categoryID ? [{ category: { equals: categoryID } }] : []),
          ...(onlyFeatured ? [{ isFeatured: { equals: true } }] : []),
          ...(keyword
            ? [
                {
                  or: [
                    { name: { contains: keyword } },
                    { description: { contains: keyword } },
                  ],
                },
              ]
            : []),
        ],
      } as never,
      limit,
      depth: 1,
      locale,
      page,
      overrideAccess: true,
      sort: '-updatedAt',
    })

    return {
      docs: result.docs.map(mapProduct),
      totalDocs: result.totalDocs,
    }
  },
)

const findPublicCatalogCategories = cacheQuery(
  { key: 'bridge:public-catalog-categories', tags: [CACHE_TAGS['product-categories']] },
  async ({
    tenantID,
    locale,
  }: {
    tenantID: string
    locale?: AppLocale
  }): Promise<PublicCatalogCategoryDTO[]> => {
    const payload = await getPayload({ config })
    const result = await payload.find({
      collection: 'product-categories',
      where: { tenant: { equals: tenantID } } as never,
      limit: 100,
      depth: 0,
      locale,
      overrideAccess: true,
      sort: 'name',
    })

    return result.docs.flatMap((doc) => {
      const record = (doc || {}) as { id?: unknown; slug?: unknown; name?: unknown }
      const id = record.id === undefined || record.id === null ? null : String(record.id)
      const slug = stringValue(record.slug)
      const name = stringValue(record.name)
      return id && slug && name ? [{ id, slug, name }] : []
    })
  },
)

/** Satu-satunya jalan bagi Web Builder untuk membaca katalog publik. */
export async function getPublicCatalogProducts(
  query: PublicCatalogQuery,
): Promise<PublicCatalogProductDTO[]> {
  if (!query.tenantID) return []
  try {
    const result = await findPublicCatalogPage(query)
    return result.docs
  } catch {
    return []
  }
}

/** Versi halaman untuk permukaan publik `/ecommerce`. */
export async function getPublicCatalogPage(
  query: PublicCatalogQuery,
): Promise<PublicCatalogPageDTO> {
  if (!query.tenantID) return { docs: [], totalDocs: 0 }
  try {
    return await findPublicCatalogPage(query)
  } catch {
    return { docs: [], totalDocs: 0 }
  }
}

export async function getPublicCatalogProductBySlug(
  tenantID: string,
  slug: string,
  locale?: AppLocale,
): Promise<PublicCatalogProductDTO | null> {
  if (!tenantID || !slug) return null
  const result = await getPublicCatalogPage({ locale, tenantID, limit: 1, slug })
  return result.docs[0] || null
}

export async function getPublicCatalogCategories(
  tenantID: string,
  locale?: AppLocale,
): Promise<PublicCatalogCategoryDTO[]> {
  if (!tenantID) return []
  try {
    return await findPublicCatalogCategories({ locale, tenantID })
  } catch {
    return []
  }
}
