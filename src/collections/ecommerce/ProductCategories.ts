import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'
import { emitServiceEvent } from '@/platform/events'

export const ProductCategories: CollectionConfig = {
  slug: 'product-categories',
  labels: {
    singular: 'Kategori Produk',
    plural: 'Kategori Produk',
  },
  admin: {
    group: adminGroupLabel('ecommerce'),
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
        await emitServiceEvent('ecommerce.category.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // Abaikan: pembatalan masih ditangani oleh peristiwa layanan.
        }
      },
    ],
    afterDelete: [
      async () => {
        await emitServiceEvent('ecommerce.category.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // Abaikan: pembatalan masih ditangani oleh peristiwa layanan.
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
