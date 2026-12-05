import { describe, expect, it } from 'vitest'

import { Events } from '@/collections/webBuilder/Events'
import { Pages } from '@/collections/webBuilder/Pages'
import { COLLECTION_META } from '@/lib/dashboard/web-collection-meta'

type FieldLike = {
  name?: string
  type?: string
  fields?: FieldLike[]
}

/** Field bawaan Payload yang tidak dideklarasikan di `fields` koleksi. */
const SYSTEM_FIELDS = new Set([
  'id',
  'createdAt',
  'updatedAt',
  '_status',
  'filename',
  'mimeType',
  'filesize',
  'url',
  'width',
  'height',
  'sizes',
])

/** Nama field tingkat atas; `row`/`collapsible` hanya tata letak. */
function topLevelFieldNames(collection: { fields?: FieldLike[] }): Set<string> {
  const names = new Set(SYSTEM_FIELDS)

  const visit = (fields: FieldLike[] | undefined) => {
    for (const field of fields ?? []) {
      if (field.name) names.add(field.name)
      if ((field.type === 'row' || field.type === 'collapsible') && field.fields) {
        visit(field.fields)
      }
    }
  }

  visit(collection.fields)
  return names
}

/**
 * Metadata dashboard harus menunjuk field yang benar-benar ada. Nama field
 * yang salah membuat kolom kosong, filter selalu nol hasil, dan sorting
 * diabaikan — tanpa error yang terlihat.
 */
describe('metadata dashboard cocok dengan field koleksi', () => {
  const collections = {
    pages: Pages,
    events: Events,
  } as const

  for (const [slug, collection] of Object.entries(collections)) {
    describe(slug, () => {
      const meta = COLLECTION_META[slug as keyof typeof collections]
      const names = topLevelFieldNames(collection)

      it('default sort menunjuk field yang ada', () => {
        expect(names.has(meta.defaultSort.replace(/^-/, ''))).toBe(true)
      })

      it('semua kolom menunjuk field yang ada', () => {
        const missing = meta.columns.map((column) => column.name).filter((name) => !names.has(name))
        expect(missing).toEqual([])
      })

      it('semua field pencarian ada', () => {
        const missing = meta.searchFields.filter((name) => !names.has(name))
        expect(missing).toEqual([])
      })

      it('filter menunjuk field yang ada', () => {
        if (!meta.filter) return
        expect(names.has(meta.filter.name)).toBe(true)
      })
    })
  }
})
