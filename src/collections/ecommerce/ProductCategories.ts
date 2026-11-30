import { adminGroupLabel } from '@/i18n/adminGroups'
import { localizedLabel, translate } from '@/i18n/messages'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'
import { emitServiceEvent } from '@/platform/events'

export const ProductCategories: CollectionConfig = {
  slug: 'product-categories',
  labels: {
    singular: localizedLabel('ecommerce.dashboard.collections.productCategories.singular'),
    plural: localizedLabel('ecommerce.dashboard.collections.productCategories.label'),
  },
  admin: {
    group: adminGroupLabel('ecommerce'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'tenant'],
    description: localizedLabel('admin.collections.productCategories.description'),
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
          throw new APIError(translate(req?.locale, 'errors.categoryNameRequired'), 400)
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
      label: localizedFieldLabel('name'),
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      index: true,
      label: localizedFieldLabel('slug'),
    },
    {
      name: 'image',
      type: 'upload',
      relationTo: 'media',
      label: localizedFieldLabel('image'),
    },
    branchField,
  ],
}
