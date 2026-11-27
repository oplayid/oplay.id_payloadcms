import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'
import { CACHE_TAGS, invalidateContent } from '@/lib/webbuilder/contentCache'

export const ProductCategories: CollectionConfig = {
  slug: 'product-categories',
  labels: {
    singular: 'Kategori Produk',
    plural: 'Kategori Produk',
  },
  admin: {
    group: 'E-Commerce Catalog',
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'tenant'],
    description: 'Kategori untuk katalog produk UMKM.',
  },
  access: {
    read: () => true,
    create: catalogEditorAccess,
    update: catalogEditorAccess,
    delete: catalogEditorAccess,
  },
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, req }) => {
        if (!data) return data
        const next = { ...(data as Record<string, unknown>) }
        const original = (originalDoc || {}) as Record<string, unknown>
        const name =
          typeof next.name === 'string' ? next.name.trim() : typeof original.name === 'string' ? original.name : ''
        if (!name) {
          throw new APIError('Nama kategori wajib diisi.', 400)
        }
        next.name = name
        if (typeof next.slug !== 'string' || !next.slug.trim()) {
          next.slug =
            name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 80) || 'kategori'
        } else {
          next.slug = String(next.slug)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '')
        }
        return next
      },
    ],
    afterChange: [
      async () => {
        await invalidateContent([CACHE_TAGS['product-categories']])
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
    afterDelete: [
      async () => {
        await invalidateContent([CACHE_TAGS['product-categories']])
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      label: 'Nama Kategori',
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      index: true,
      label: 'Slug',
    },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'media',
      label: 'Gambar',
    },
    branchField,
  ],
}
