import { adminGroupLabel } from '@/i18n/adminGroups'
import { localizedLabel, translate } from '@/i18n/messages'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { APIError, type CollectionConfig } from 'payload'
import { catalogEditorAccess } from '@/access'
import { branchField } from '@/collections/shared/branchField'

export const CatalogInquiries: CollectionConfig = {
  slug: 'catalog-inquiries',
  labels: {
    singular: localizedLabel('ecommerce.dashboard.collections.catalogInquiries.singular'),
    plural: localizedLabel('ecommerce.dashboard.collections.catalogInquiries.label'),
  },
  admin: {
    group: adminGroupLabel('ecommerce'),
    useAsTitle: 'customerName',
    defaultColumns: ['customerName', 'customerPhone', 'product', 'status', 'tenant'],
    description: localizedLabel('admin.collections.catalogInquiries.description'),
  },
  access: {
    read: ({ req }) => Boolean(req.user),
    create: () => true,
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
          throw new APIError(translate(req?.locale, 'errors.inquiryIdentityRequired'), 400)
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
      label: localizedFieldLabel('customerName'),
    },
    {
      name: 'customerPhone',
      type: 'text',
      required: true,
      label: localizedFieldLabel('customerPhone'),
    },
    {
      name: 'product',
      type: 'relationship',
      relationTo: 'products',
      label: localizedFieldLabel('product'),
    },
    {
      name: 'variant',
      type: 'text',
      label: localizedFieldLabel('variants'),
    },
    {
      name: 'quantity',
      type: 'number',
      defaultValue: 1,
      min: 1,
      label: localizedFieldLabel('amount'),
    },
    {
      name: 'notes',
      type: 'textarea',
      label: localizedFieldLabel('notes'),
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'new',
      required: true,
      label: localizedFieldLabel('status'),
      options: ['new', 'contacted', 'completed'].map((value) => ({
        value,
        label: localizedFieldLabel(value),
      })),
    },
    branchField,
  ],
}
