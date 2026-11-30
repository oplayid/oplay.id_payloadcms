import { adminGroupLabel } from '@/i18n/adminGroups'
import { localizedLabel, translate } from '@/i18n/messages'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'
import { emitServiceEvent } from '@/platform/events'

export const Products: CollectionConfig = {
  slug: 'products',
  labels: {
    singular: localizedLabel('ecommerce.dashboard.collections.products.singular'),
    plural: localizedLabel('ecommerce.dashboard.collections.products.label'),
  },
  admin: {
    group: adminGroupLabel('ecommerce'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'category', 'price', 'stockStatus', 'isFeatured', 'tenant'],
    description: localizedLabel('admin.collections.products.description'),
  },
  access: {
    // Publik hanya boleh melihat produk yang sengaja ditandai; blok katalog
    // server-side memakai filter yang sama, REST publik tidak boleh mengabaikan.
    read: ({ req }) => (req.user ? true : { showOnWebsite: { equals: true } }),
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
          throw new APIError(translate(req?.locale, 'errors.productNameRequired'), 400)
        }
        next.name = name
        if (typeof next.slug !== 'string' || !next.slug.trim()) {
          next.slug =
            name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
              .slice(0, 80) || 'produk'
        } else {
          next.slug = String(next.slug)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9-]/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '')
        }
        const tenantRef = next.tenant ?? original.tenant
        const tenantID =
          tenantRef && typeof tenantRef === 'object'
            ? (tenantRef as { id?: string }).id
            : (tenantRef as string | undefined)
        if (!tenantID) {
          throw new APIError(translate(req?.locale, 'errors.productTenantRequired'), 400)
        }
        return next
      },
    ],
    afterChange: [
      async () => {
        await emitServiceEvent('ecommerce.product.changed')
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
        await emitServiceEvent('ecommerce.product.changed')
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
      name: 'sku',
      type: 'text',
      label: localizedFieldLabel('sku'),
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'product-categories',
      label: localizedFieldLabel('category'),
    },
    {
      name: 'price',
      type: 'number',
      label: localizedFieldLabel('price'),
      min: 0,
    },
    {
      name: 'discountPrice',
      type: 'number',
      label: localizedFieldLabel('salePrice'),
      min: 0,
    },
    {
      name: 'images',
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      label: localizedFieldLabel('image'),
    },
    {
      name: 'description',
      type: 'textarea',
      label: localizedFieldLabel('description'),
    },
    {
      name: 'variants',
      type: 'array',
      label: localizedFieldLabel('variants'),
      fields: [
        {
          name: 'name',
          type: 'text',
          required: true,
          label: localizedFieldLabel('variantName'),
        },
        {
          name: 'value',
          type: 'text',
          label: localizedFieldLabel('variantValue'),
        },
        {
          name: 'priceDelta',
          type: 'number',
          label: localizedFieldLabel('priceDelta'),
          defaultValue: 0,
        },
      ],
    },
    {
      name: 'stockStatus',
      type: 'select',
      defaultValue: 'in-stock',
      required: true,
      label: localizedLabel('ecommerce.dashboard.filters.stockStatus'),
      options: ['in-stock', 'pre-order', 'out-of-stock'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
    },
    {
      name: 'whatsappNumber',
      type: 'text',
      label: localizedFieldLabel('whatsappNumber'),
      admin: {
        description: localizedLabel('admin.fields.whatsappNumber.description'),
      },
    },
    {
      name: 'isFeatured',
      type: 'checkbox',
      defaultValue: false,
      label: localizedFieldLabel('isFeatured'),
    },
    {
      name: 'showOnWebsite',
      type: 'checkbox',
      defaultValue: false,
      label: localizedFieldLabel('showOnWebsite'),
      admin: {
        description: localizedLabel('admin.fields.showOnWebsite.description'),
      },
    },
    branchField,
  ],
}
