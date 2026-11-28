import 'server-only'

import type { Tenant } from '@/payload-types'
import { getPublicCatalogProducts } from '@/platform/bridges'
import CatalogGridBlockView from './CatalogGridBlockView'

type CategoryRef = string | { id?: string | number } | null

type Props = {
  data?: {
    title?: string
    subtitle?: string
    limit?: number
    category?: CategoryRef
    onlyFeatured?: boolean
  }
  siteContext?: { tenantID?: string; tenant?: Tenant; locale?: string }
}

function categoryID(value: CategoryRef | undefined): string {
  if (!value) return ''
  if (typeof value === 'object') return value.id === undefined ? '' : String(value.id)
  return String(value)
}

export default async function CatalogGridBlock({ data, siteContext }: Props) {
  const tenantID = siteContext?.tenantID
  const limit = typeof data?.limit === 'number' && data.limit > 0 ? Math.min(data.limit, 48) : 12
  const selectedCategory = categoryID(data?.category)

  const products = tenantID
    ? await getPublicCatalogProducts({
        tenantID,
        limit,
        categoryID: selectedCategory,
        onlyFeatured: data?.onlyFeatured,
      })
    : []

  return <CatalogGridBlockView data={data} siteContext={siteContext} products={products} />
}
