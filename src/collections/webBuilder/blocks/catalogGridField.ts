import { Block } from 'payload'

export const catalogGridField: Block = {
  slug: 'CatalogGrid',
  labels: { singular: 'Catalog Grid', plural: 'Catalog Grid' },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Judul',
      defaultValue: 'Katalog Produk',
    },
    {
      name: 'subtitle',
      type: 'text',
      label: 'Subjudul',
      defaultValue: 'Pilih produk dan hubungi kami via WhatsApp',
    },
    {
      name: 'limit',
      type: 'number',
      label: 'Maks. produk',
      defaultValue: 12,
      min: 1,
      max: 48,
    },
    {
      name: 'onlyFeatured',
      type: 'checkbox',
      label: 'Hanya produk unggulan',
      defaultValue: false,
    },
  ],
}
