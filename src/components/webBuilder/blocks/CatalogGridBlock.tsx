import 'server-only'

import { getPayload } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'
import CatalogGridBlockView, { type CatalogProduct } from './CatalogGridBlockView'

type Props = {
  data?: {
    title?: string
    subtitle?: string
    limit?: number
    category?: string
    onlyFeatured?: boolean
  }
  siteContext?: { tenantID?: string; tenant?: Tenant; locale?: string }
}

export default async function CatalogGridBlock({ data, siteContext }: Props) {
  const tenantID = siteContext?.tenantID
  const limit = typeof data?.limit === 'number' && data.limit > 0 ? Math.min(data.limit, 48) : 12

  let products: CatalogProduct[] = []

  if (tenantID) {
    try {
      const payload = await getPayload({ config })
      const res = await payload.find({
        collection: 'products',
        where: {
          tenant: { equals: tenantID },
          ...(data?.onlyFeatured ? { isFeatured: { equals: true } } : {}),
        } as never,
        limit,
        overrideAccess: true,
        sort: '-updatedAt',
      })
      products = res.docs.map((d) => ({
        id: String(d.id),
        name: String(d.name || ''),
        price: typeof d.price === 'number' ? d.price : null,
        discountPrice: typeof d.discountPrice === 'number' ? d.discountPrice : null,
        stockStatus: typeof d.stockStatus === 'string' ? d.stockStatus : 'in-stock',
        whatsappNumber: typeof d.whatsappNumber === 'string' ? d.whatsappNumber : null,
        images: d.images,
      }))
    } catch {
      products = []
    }
  }

  return <CatalogGridBlockView data={data} siteContext={siteContext} products={products} />
}
