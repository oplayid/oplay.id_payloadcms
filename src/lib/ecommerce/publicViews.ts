import { normalizeAppLocale } from '@/i18n/locales'
import { translate, type MessageKey } from '@/i18n/messages'
import type { PublicCardVM } from '@/lib/public/types'
import type { PublicCatalogProductDTO } from '@/platform/bridges'
import { mediaUrl, type MediaLike } from '@/lib/webbuilder/mediaUrl'

type LocaleLike = string | null | undefined

const STOCK_KEYS: Record<string, MessageKey> = {
  'in-stock': 'ecommerce.catalog.status.inStock',
  'pre-order': 'ecommerce.catalog.status.preOrder',
  'out-of-stock': 'ecommerce.catalog.status.outOfStock',
}

function intlLocale(locale?: LocaleLike): string {
  return normalizeAppLocale(locale) === 'en' ? 'en-US' : 'id-ID'
}

function formatPrice(value: number, locale?: LocaleLike): string {
  return new Intl.NumberFormat(intlLocale(locale), {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value)
}

export function stockStatusLabel(status: string, locale?: LocaleLike): string {
  const key = STOCK_KEYS[status]
  return key ? translate(locale, key) : status
}

export function whatsappHref(
  number: string | null | undefined,
  productName: string,
  locale?: LocaleLike,
): string | undefined {
  const digits = (number || '').replace(/\D/g, '')
  if (!digits) return undefined
  const text = encodeURIComponent(
    translate(locale, 'ecommerce.catalog.whatsappMessage', { name: productName }),
  )
  return `https://wa.me/${digits}?text=${text}`
}

function priceLabels(product: PublicCatalogProductDTO, locale?: LocaleLike) {
  const price = product.price
  const discount = product.discountPrice
  const hasDiscount =
    typeof discount === 'number' &&
    discount > 0 &&
    typeof price === 'number' &&
    discount < price

  if (hasDiscount) {
    return {
      priceLabel: formatPrice(discount as number, locale),
      originalPriceLabel: formatPrice(price as number, locale),
    }
  }
  if (typeof price === 'number' && price > 0) {
    return { priceLabel: formatPrice(price, locale), originalPriceLabel: undefined }
  }
  return { priceLabel: translate(locale, 'ecommerce.catalog.priceOnRequest'), originalPriceLabel: undefined }
}

function variantDetails(product: PublicCatalogProductDTO, locale?: LocaleLike): string[] {
  return product.variants.map((variant) => {
    const suffix = variant.priceDelta
      ? ` (+${formatPrice(Math.abs(variant.priceDelta), locale)})`
      : ''
    return `${variant.name}${variant.value ? `: ${variant.value}` : ''}${suffix}`
  })
}

/** Adapter E-Commerce → view model publik. Tidak mengimpor core lain. */
export function toProductCardVM(
  product: PublicCatalogProductDTO,
  locale?: LocaleLike,
): PublicCardVM {
  const firstImage = Array.isArray(product.images) ? product.images[0] : product.images
  const prices = priceLabels(product, locale)
  const actionHref = whatsappHref(product.whatsappNumber, product.name, locale)

  return {
    id: product.id,
    title: product.name,
    description: product.description,
    href: product.slug ? `/ecommerce?product=${encodeURIComponent(product.slug)}` : undefined,
    image: mediaUrl(firstImage as MediaLike, 'card'),
    imageAlt: product.name,
    status: stockStatusLabel(product.stockStatus, locale),
    statusTone:
      product.stockStatus === 'in-stock'
        ? 'success'
        : product.stockStatus === 'pre-order'
          ? 'warning'
          : 'danger',
    meta: product.categoryName ? [product.categoryName] : [],
    priceLabel: prices.priceLabel,
    originalPriceLabel: prices.originalPriceLabel,
    details: variantDetails(product, locale),
    ...(actionHref
      ? { actionHref, actionLabelKey: 'ecommerce.catalog.whatsappButton' as MessageKey }
      : {}),
  }
}
