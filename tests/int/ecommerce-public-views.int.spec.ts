import { describe, expect, it } from 'vitest'

import {
  stockStatusLabel,
  toProductCardVM,
  whatsappHref,
} from '@/lib/ecommerce/publicViews'
import type { PublicCatalogProductDTO } from '@/platform/bridges'

const product: PublicCatalogProductDTO = {
  id: 'p1',
  slug: 'kopi-susu',
  name: 'Kopi Susu',
  description: 'Minuman kopi dengan susu.',
  categoryID: 'c1',
  categoryName: 'Minuman',
  price: 20000,
  discountPrice: 18000,
  stockStatus: 'in-stock',
  whatsappNumber: '+62 812-3456-7890',
  images: [{ url: '/media/kopi.jpg', alt: 'Kopi Susu' }],
  variants: [{ name: 'Ukuran', value: '250ml', priceDelta: 5000 }],
}

describe('adapter proyeksi publik E-Commerce', () => {
  it('mengubah DTO menjadi view model publik tanpa data Payload mentah', () => {
    const card = toProductCardVM(product, 'id')

    expect(card).toMatchObject({
      id: 'p1',
      title: 'Kopi Susu',
      href: '/ecommerce?product=kopi-susu',
      image: '/media/kopi.jpg',
      status: 'Tersedia',
      statusTone: 'success',
      meta: ['Minuman'],
    })
    expect(card.priceLabel).toContain('18.000')
    expect(card.originalPriceLabel).toContain('20.000')
    expect(card.details).toHaveLength(1)
    expect(card.details?.[0]).toContain('Ukuran: 250ml')
    expect(card.details?.[0]).toContain('5.000')
    expect(card.actionLabelKey).toBe('ecommerce.catalog.whatsappButton')
    expect(card).not.toHaveProperty('tenant')
    expect(card).not.toHaveProperty('showOnWebsite')
  })

  it('menerjemahkan status sesuai locale', () => {
    expect(stockStatusLabel('pre-order', 'id')).toBe('Pemesanan awal')
    expect(stockStatusLabel('out-of-stock', 'en')).toBe('Out of Stock')
  })

  it('membuat tautan WhatsApp dari nomor dan pesan lokal', () => {
    const href = whatsappHref(product.whatsappNumber, product.name, 'en')
    expect(href).toBeTruthy()

    const url = new URL(href as string)
    expect(url.pathname).toBe('/6281234567890')
    expect(url.searchParams.get('text')).toBe('Hello, I am interested in: Kopi Susu')
  })
})
