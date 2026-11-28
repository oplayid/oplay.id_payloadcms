import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'

export const CatalogInquiries: CollectionConfig = {
  slug: 'catalog-inquiries',
  labels: {
    singular: 'Pertanyaan Katalog',
    plural: 'Pertanyaan Katalog',
  },
  admin: {
    group: adminGroupLabel('ecommerce'),
    useAsTitle: 'customerName',
    defaultColumns: ['customerName', 'customerPhone', 'product', 'status', 'tenant'],
    description: 'Lead/pertanyaan dari katalog (opsional, sebelum checkout WhatsApp).',
  },
  access: {
    read: ({ req }) => Boolean(req.user),
    create: () => true,
    update: catalogEditorAccess,
    delete: catalogEditorAccess,
  },
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc }) => {
        if (!data) return data
        const next = { ...(data as Record<string, unknown>) }
        const original = (originalDoc || {}) as Record<string, unknown>
        const name =
          typeof next.customerName === 'string'
            ? next.customerName.trim()
            : typeof original.customerName === 'string'
              ? original.customerName
              : ''
        const phone =
          typeof next.customerPhone === 'string'
            ? next.customerPhone.trim()
            : typeof original.customerPhone === 'string'
              ? original.customerPhone
              : ''
        if (!name || !phone) {
          throw new APIError('Nama dan nomor telepon pelanggan wajib diisi.', 400)
        }
        next.customerName = name
        next.customerPhone = phone
        return next
      },
    ],
  },
  fields: [
    {
      name: 'customerName',
      type: 'text',
      required: true,
      label: 'Nama Pelanggan',
    },
    {
      name: 'customerPhone',
      type: 'text',
      required: true,
      label: 'No. Telepon',
    },
    {
      name: 'product',
      type: 'relationship',
      relationTo: 'products',
      label: 'Produk',
    },
    {
      name: 'variant',
      type: 'text',
      label: 'Varian',
    },
    {
      name: 'quantity',
      type: 'number',
      defaultValue: 1,
      min: 1,
      label: 'Jumlah',
    },
    {
      name: 'notes',
      type: 'textarea',
      label: 'Catatan',
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'new',
      required: true,
      label: 'Status',
      options: [
        { label: 'Baru', value: 'new' },
        { label: 'Dihubungi', value: 'contacted' },
        { label: 'Selesai', value: 'completed' },
      ],
    },
    branchField,
  ],
}
