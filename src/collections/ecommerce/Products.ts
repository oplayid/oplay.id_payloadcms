import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'
import { emitServiceEvent } from '@/platform/events'

export const Products: CollectionConfig = {
  slug: 'products',
  labels: {
    singular: 'Produk',
    plural: 'Produk',
  },
  admin: {
    group: adminGroupLabel('ecommerce'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'category', 'price', 'stockStatus', 'isFeatured', 'tenant'],
    description: 'Katalog produk UMKM (harga, varian, stok, tautan WhatsApp).',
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
          throw new APIError('Nama produk wajib diisi.', 400)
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
          throw new APIError('Tenant wajib dipilih untuk produk.', 400)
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
      label: 'Nama Produk',
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      index: true,
      label: 'Slug',
    },
    {
      name: 'sku',
      type: 'text',
      label: 'SKU',
    },
    {
      name: 'category',
      type: 'relationship',
      relationTo: 'product-categories',
      label: 'Kategori',
    },
    {
      name: 'price',
      type: 'number',
      label: 'Harga',
      min: 0,
    },
    {
      name: 'discountPrice',
      type: 'number',
      label: 'Harga Diskon',
      min: 0,
    },
    {
      name: 'images',
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      label: 'Gambar',
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Deskripsi',
    },
    {
      name: 'variants',
      type: 'array',
      label: 'Varian',
      fields: [
        {
          name: 'name',
          type: 'text',
          required: true,
          label: 'Nama Varian',
        },
        {
          name: 'value',
          type: 'text',
          label: 'Nilai (opsional)',
        },
        {
          name: 'priceDelta',
          type: 'number',
          label: 'Selisih Harga',
          defaultValue: 0,
        },
      ],
    },
    {
      name: 'stockStatus',
      type: 'select',
      defaultValue: 'in-stock',
      required: true,
      label: 'Status Stok',
      options: [
        { label: 'Tersedia', value: 'in-stock' },
        { label: 'Pre-order', value: 'pre-order' },
        { label: 'Habis', value: 'out-of-stock' },
      ],
    },
    {
      name: 'whatsappNumber',
      type: 'text',
      label: 'Nomor WhatsApp (pesan)',
      admin: {
        description: 'Contoh: 62812xxxxxxx (tanpa +). Dipakai tombol pesan di website.',
      },
    },
    {
      name: 'isFeatured',
      type: 'checkbox',
      defaultValue: false,
      label: 'Tampilkan sebagai unggulan',
    },
    {
      name: 'showOnWebsite',
      type: 'checkbox',
      defaultValue: false,
      label: 'Tampilkan di website publik',
      admin: {
        description: 'Blok katalog publik hanya menampilkan produk yang ditandai ini.',
      },
    },
    branchField,
  ],
}
