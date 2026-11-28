import { describe, expect, it } from 'vitest'

import { messages, translate } from '@/i18n/messages'
import { enMessages } from '@/i18n/messages/en'
import { idMessages } from '@/i18n/messages/id'
import { statusLabel } from '@/lib/legal/formatters'

function leafPaths(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object') return [prefix]
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    leafPaths(child, prefix ? `${prefix}.${key}` : key),
  )
}

describe('katalog pesan aplikasi', () => {
  it('memiliki kunci yang identik di id dan en', () => {
    expect(leafPaths(enMessages).sort()).toEqual(leafPaths(idMessages).sort())
    expect(Object.keys(messages).sort()).toEqual(['en', 'id'])
  })

  it('memakai id sebagai fallback untuk locale yang tidak dikenal', () => {
    expect(translate(undefined, 'webbuilder.branch.title')).toBe('Jaringan Cabang')
    expect(translate('en', 'webbuilder.branch.title')).toBe('Branch Network')
  })

  it('mengisi variabel dalam template pesan', () => {
    expect(translate('id', 'ecommerce.catalog.whatsappMessage', { name: 'Buku' })).toBe(
      'Halo, saya tertarik dengan produk: Buku',
    )
  })

  it('mengembalikan label status sesuai locale', () => {
    expect(statusLabel('paid')).toBe('Lunas')
    expect(statusLabel('paid', 'en')).toBe('Paid')
  })
})
