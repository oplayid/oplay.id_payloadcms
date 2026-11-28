import { CatalogInquiries } from '@/collections/ecommerce/CatalogInquiries'
import { ProductCategories } from '@/collections/ecommerce/ProductCategories'
import { Products } from '@/collections/ecommerce/Products'
import { CACHE_TAGS } from '@/lib/webbuilder/cacheTags'

import type { ServiceManifest } from './types'

/** Core 3 — E-Commerce / Product Catalog (tanpa billing atau subscription). */
export const ecommerceService: ServiceManifest = {
  id: 'ecommerce-catalog',
  moduleKey: 'ecommerce-catalog',
  labelKey: 'admin.services.ecommerce',
  collections: [ProductCategories, Products, CatalogInquiries],
  moduleGatedCollectionSlugs: ['product-categories', 'products', 'catalog-inquiries'],
  cacheTags: [CACHE_TAGS.products, CACHE_TAGS['product-categories']],
  emits: ['ecommerce.product.changed', 'ecommerce.category.changed'],
  listens: [],
  publicBridgeIds: ['public-catalog-products'],
}
