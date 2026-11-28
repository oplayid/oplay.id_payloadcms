import { adminGroupLabel } from '@/i18n/adminGroups'
import { slugField, type CollectionConfig } from 'payload'
import { authenticated, superAdminOnly } from '@/access'
import { getDynamicBlocks } from './blocks'
import { templateFooterField, templateNavigationField } from './fields/siteChromeFields'
import { emitServiceEvent } from '@/platform/events'
import { slugifyForPayload } from '@/lib/webbuilder/slug'

/**
 * Templat situs: kumpulan halaman siap pakai, bilah navigasi/bawah, dan tema.
 *
 * Dibuat oleh pengelola platform, lalu diterapkan ke ruang kerja lewat endpoint
 * `POST /api/tenants/:id/apply-template`. Tidak ada komponen yang dilarang —
 * templat hanya titik awal, ruang kerja tetap bebas mengubah semuanya.
 */
export const Templates: CollectionConfig = {
  slug: 'templates',
  labels: {
    singular: 'Templat situs',
    plural: 'Templat situs',
  },
  admin: {
    group: adminGroupLabel('webBuilder'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'category', 'updatedAt'],
    description:
      'Halaman awal yang bisa disalin ke ruang kerja baru. Setelah diterapkan, halaman menjadi milik ruang kerja dan bebas diubah.',
  },
  access: {
    // Ruang kerja perlu membaca daftar templat untuk memilih titik awal.
    read: authenticated,
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  hooks: {
    afterChange: [
      async () => {
        // Templat tidak dipakai saat render, tetapi daftar pilihan di admin
        // memakai cache yang sama dengan koleksi lain.
        await emitServiceEvent('webbuilder.template.changed')
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      label: 'Nama templat',
      admin: { description: 'Contoh: Company Profile, UMKM Toko Online, Undangan Pernikahan.' },
    },
    slugField({
      useAsSlug: 'name',
      slugify: slugifyForPayload,
      overrides: (field) => {
        const text = field.fields.find((item) => item.type === 'text' && item.name === 'slug')
        if (text?.type === 'text') {
          text.label = 'Slug templat'
          text.admin = {
            ...text.admin,
            description: 'Huruf kecil dan tanda hubung, contoh: company-profile.',
          }
        }
        return field
      },
    }),
    {
      name: 'category',
      type: 'select',
      label: 'Kategori',
      defaultValue: 'business',
      options: [
        { label: 'Bisnis & profil perusahaan', value: 'business' },
        { label: 'UMKM & toko', value: 'umkm' },
        { label: 'Portofolio & pribadi', value: 'portfolio' },
        { label: 'Hukum & profesional', value: 'legal' },
        { label: 'Acara & Undangan', value: 'event' },
        { label: 'Lainnya', value: 'other' },
      ],
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Deskripsi singkat',
      admin: { description: 'Ditampilkan di daftar pilihan template.' },
    },
    {
      name: 'previewImage',
      type: 'upload',
      relationTo: 'media',
      label: 'Gambar pratinjau',
    },
    {
      name: 'themePreset',
      type: 'relationship',
      relationTo: 'themes',
      label: 'Tema bawaan',
      admin: {
        description:
          'Slug tema yang diterapkan ke tenant. Tanpa overwrite, hanya dipakai bila tenant belum punya tema.',
      },
    },
    {
      name: 'defaultLayoutMode',
      type: 'select',
      defaultValue: 'inherit',
      label: 'Tata letak halaman bawaan',
      options: [
        { label: 'Ikuti situs (bilah navigasi dan bawah otomatis)', value: 'inherit' },
        { label: 'Kanvas penuh (navbar/footer di dalam blok)', value: 'canvas' },
        { label: 'Polos (tanpa bilah navigasi dan bawah)', value: 'bare' },
      ],
      admin: {
        description:
          'Dipakai halaman template yang tidak menentukan layout sendiri. Halaman hasil salinan tetap bisa diubah per halaman.',
      },
    },
    templateNavigationField,
    templateFooterField,
    {
      name: 'pages',
      type: 'array',
      label: 'Halaman templat',
      labels: { singular: 'Halaman', plural: 'Halaman' },
      admin: {
        description:
          'Halaman dibuat berurutan: induk lebih dulu, lalu anak (isi "Slug induk").',
        initCollapsed: true,
      },
      fields: [
        {
          name: 'title',
          type: 'text',
          required: true,
          localized: true,
          label: 'Judul halaman',
        },
        {
          name: 'slug',
          type: 'text',
          required: true,
          label: 'Slug',
          admin: { description: 'Contoh: home, tentang-kami, layanan.' },
        },
        {
          name: 'parentSlug',
          type: 'text',
          label: 'Slug induk (opsional)',
          admin: {
            description:
              'Isi jika halaman ini adalah sub-halaman, contoh: isi "layanan" untuk layanan/konsultasi.',
          },
        },
        {
          name: 'layoutMode',
          type: 'select',
          label: 'Tata letak halaman',
          options: [
            { label: 'Ikuti template', value: 'inherit' },
            { label: 'Kanvas penuh', value: 'canvas' },
            { label: 'Polos (tanpa bilah navigasi dan bawah)', value: 'bare' },
          ],
          admin: { description: 'Kosongkan untuk memakai tata letak bawaan templat.' },
        },
        {
          name: 'blocks',
          type: 'blocks',
          label: 'Blok halaman',
          blocks: getDynamicBlocks(),
        },
      ],
    },
  ],
}
