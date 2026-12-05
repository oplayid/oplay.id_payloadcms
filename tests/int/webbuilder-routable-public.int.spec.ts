import { describe, expect, it, vi } from 'vitest'

vi.mock('@payload-config', () => ({ default: {} }))

import { Media } from '@/collections/shared/Media'
import { SERVICE_EVENT_TAGS } from '@/platform/events'
import {
  ROUTABLE_COLLECTIONS,
  getRoutableConfig,
} from '@/lib/webbuilder/routableCollections'

describe('visibilitas publik konten routable', () => {
  it('menyembunyikan anggota dengan showOnWebsite false dari routing/listing/sitemap', () => {
    expect(getRoutableConfig('members')?.publicWhere).toEqual({
      showOnWebsite: { equals: true },
    })
  })

  it('tidak menambahkan filter publik pada koleksi yang tidak membutuhkannya', () => {
    expect(getRoutableConfig('posts')?.publicWhere).toBeUndefined()
  })

  it('semua koleksi routable tetap terdaftar unik', () => {
    const slugs = ROUTABLE_COLLECTIONS.map((config) => config.collection)
    expect(new Set(slugs).size).toBe(slugs.length)
  })
})

describe('invalidasi cache media', () => {
  it('membuang cache tenant dan konten publik saat media berubah', () => {
    const tags = SERVICE_EVENT_TAGS['shared.media.changed']
    expect(tags).toContain('tenants')
    expect(tags).toContain('pages')
    expect(tags).toContain('posts')
    expect(tags).toContain('members')
    expect(tags).toContain('events')
  })

  it('mendaftarkan hook afterChange dan afterDelete pada koleksi Media', () => {
    expect(Media.hooks?.afterChange?.length).toBeGreaterThan(0)
    expect(Media.hooks?.afterDelete?.length).toBeGreaterThan(0)
  })
})
