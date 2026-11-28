'use client'

import { useEffect, useMemo, useState } from 'react'
import { translate } from '@/i18n/messages'
import { mediaUrl } from '@/lib/webbuilder/mediaUrl'

export type CatalogProduct = {
  id: string
  name: string
  price?: number | null
  discountPrice?: number | null
  stockStatus?: string
  whatsappNumber?: string | null
  images?: unknown
}

type CategoryRef = string | { id?: string | number } | null

type Props = {
  data?: {
    title?: string
    subtitle?: string
    limit?: number
    category?: CategoryRef
    onlyFeatured?: boolean
  }
  siteContext?: { tenantID?: string; locale?: string }
  /** Data dari pengambilan peladen (SSR). Saat kosong, tampilan mengambil via REST untuk pratinjau langsung. */
  products?: CatalogProduct[]
}

type ProductDoc = {
  id?: unknown
  name?: unknown
  price?: unknown
  discountPrice?: unknown
  stockStatus?: unknown
  whatsappNumber?: unknown
  images?: unknown
}

function categoryID(value: CategoryRef | undefined): string {
  if (!value) return ''
  if (typeof value === 'object') return value.id === undefined ? '' : String(value.id)
  return String(value)
}

function waLink(
  numberRaw: string | null | undefined,
  productName: string,
  locale?: string,
): string {
  const digits = (numberRaw || '').replace(/\D/g, '')
  if (!digits) return '#'
  const text = encodeURIComponent(
    translate(locale, 'ecommerce.catalog.whatsappMessage', { name: productName }),
  )
  return `https://wa.me/${digits}?text=${text}`
}

const formatIDR = (n: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(n)

/**
 * Versi klien dari CatalogGridBlock — tanpa getPayload/@payload-config.
 * Dipakai oleh registry Live Preview agar paket Payload tidak masuk client bundle.
 */
export default function CatalogGridBlockView({ data, siteContext, products: serverProducts }: Props) {
  const locale = siteContext?.locale
  const title = data?.title || translate(locale, 'ecommerce.catalog.title')
  const subtitle = data?.subtitle || translate(locale, 'ecommerce.catalog.subtitle')
  const limit = typeof data?.limit === 'number' && data.limit > 0 ? Math.min(data.limit, 48) : 12
  const selectedCategory = categoryID(data?.category)

  const [fetchedProducts, setFetchedProducts] = useState<CatalogProduct[]>([])
  const products = serverProducts ?? fetchedProducts
  const key = useMemo(
    () =>
      JSON.stringify({
        tenant: siteContext?.tenantID,
        limit,
        category: selectedCategory || null,
        onlyFeatured: Boolean(data?.onlyFeatured),
      }),
    [selectedCategory, data?.onlyFeatured, limit, siteContext?.tenantID],
  )

  useEffect(() => {
    if (Array.isArray(serverProducts)) return
    if (!siteContext?.tenantID || typeof window === 'undefined') return

    const params = new URLSearchParams({
      depth: '1',
      limit: String(limit),
      sort: '-updatedAt',
      'where[tenant][equals]': siteContext.tenantID,
      'where[showOnWebsite][equals]': 'true',
    })
    if (data?.onlyFeatured) params.set('where[isFeatured][equals]', 'true')
    if (selectedCategory) params.set('where[category][equals]', selectedCategory)

    let active = true
    const controller = new AbortController()

    fetch(`/api/products?${params.toString()}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json || !Array.isArray(json.docs)) return
        setFetchedProducts(
          (json.docs as ProductDoc[]).map((d) => ({
            id: String(d.id || ''),
            name: String(d.name || ''),
            price: typeof d.price === 'number' ? d.price : null,
            discountPrice: typeof d.discountPrice === 'number' ? d.discountPrice : null,
            stockStatus: typeof d.stockStatus === 'string' ? d.stockStatus : 'in-stock',
            whatsappNumber: typeof d.whatsappNumber === 'string' ? d.whatsappNumber : null,
            images: d.images,
          })),
        )
      })
      .catch(() => {
        // Biarkan katalog kosong bila pengambilan gagal.
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [
    key,
    limit,
    selectedCategory,
    serverProducts,
    siteContext?.tenantID,
    data?.onlyFeatured,
  ])

  return (
    <section className="py-12 px-4 max-w-6xl mx-auto">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-2">{subtitle}</p>
      </div>
      {products.length === 0 ? (
        <p className="text-center text-muted-foreground">
          {translate(locale, 'ecommerce.catalog.empty')}
        </p>
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => {
            const imgArr = Array.isArray(p.images) ? p.images : []
            const firstImg = imgArr[0] as unknown
            const imgUrl =
              typeof firstImg === 'string'
                ? firstImg
                : firstImg && typeof firstImg === 'object'
                  ? mediaUrl(firstImg as never)
                  : ''
            const price = p.price ?? 0
            const hasDiscount =
              typeof p.discountPrice === 'number' && p.discountPrice > 0 && p.discountPrice < price
            const wa = waLink(p.whatsappNumber, p.name, locale)
            return (
              <div key={p.id} className="rounded-lg border overflow-hidden flex flex-col">
                {imgUrl ? (
                  <div className="aspect-[4/3] bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={imgUrl} alt={p.name} className="w-full h-full object-cover" />
                  </div>
                ) : null}
                <div className="p-4 flex-1 flex flex-col gap-2">
                  <h3 className="font-medium text-lg">{p.name}</h3>
                  <div className="text-sm">
                    {hasDiscount ? (
                      <>
                        <span className="line-through text-muted-foreground mr-2">
                          {formatIDR(price)}
                        </span>
                        <span className="font-semibold text-primary">
                          {formatIDR(p.discountPrice as number)}
                        </span>
                      </>
                    ) : price > 0 ? (
                      <span className="font-semibold">{formatIDR(price)}</span>
                    ) : (
                      <span className="text-muted-foreground">
                        {translate(locale, 'ecommerce.catalog.priceOnRequest')}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {translate(locale, 'ecommerce.catalog.statusLabel')}:{' '}
                    {p.stockStatus === 'out-of-stock'
                      ? translate(locale, 'ecommerce.catalog.status.outOfStock')
                      : p.stockStatus === 'pre-order'
                        ? translate(locale, 'ecommerce.catalog.status.preOrder')
                        : translate(locale, 'ecommerce.catalog.status.inStock')}
                  </div>
                  <a
                    href={wa}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-auto inline-flex justify-center rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
                  >
                    {translate(locale, 'ecommerce.catalog.whatsappButton')}
                  </a>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
