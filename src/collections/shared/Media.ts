import { adminGroupLabel } from '@/i18n/adminGroups'
import type { CollectionConfig } from 'payload'
import { sharedAssetEditorAccess } from '@/access'
import { emitServiceEvent } from '@/platform/events'
import { branchField } from './branchField'

export const Media: CollectionConfig = {
  slug: 'media',
  admin: {
    group: adminGroupLabel('webBuilder'),
  },
  access: {
    read: () => true,
    create: sharedAssetEditorAccess,
    update: sharedAssetEditorAccess,
    delete: sharedAssetEditorAccess,
  },
  hooks: {
    // Media dipakai lintas halaman/konten (termasuk logo & favicon tenant).
    // Saat file diganti/dihapus, cache publik harus dibuang agar URL lama
    // tidak terus disajikan sampai TTL habis.
    afterChange: [
      async () => {
        await emitServiceEvent('shared.media.changed')
      },
    ],
    afterDelete: [
      async () => {
        await emitServiceEvent('shared.media.changed')
      },
    ],
  },
  fields: [
    {
      name: 'alt',
      type: 'text',
      required: true,
    },
    branchField,
  ],
  upload: {
    staticDir: 'media', // Dipakai saat R2 tidak aktif (local development)

    // Batasi dimensi file asli agar tidak ada gambar raksasa di bucket.
    resizeOptions: {
      width: 2560,
      height: 2560,
      fit: 'inside',
      withoutEnlargement: true,
    },

    // Konversi file asli ke WebP agar lebih kecil dari JPEG/PNG.
    formatOptions: {
      format: 'webp',
      options: { quality: 82 },
    },

    // Turunan responsif. Setiap size butuh formatOptions sendiri.
    imageSizes: [
      {
        name: 'thumbnail',
        width: 320,
        formatOptions: { format: 'webp', options: { quality: 80 } },
      },
      {
        name: 'card',
        width: 768,
        formatOptions: { format: 'webp', options: { quality: 80 } },
      },
      {
        name: 'hero',
        width: 1600,
        formatOptions: { format: 'webp', options: { quality: 82 } },
      },
      {
        name: 'og',
        width: 1200,
        height: 630,
        position: 'centre',
        formatOptions: { format: 'webp', options: { quality: 82 } },
      },
    ],

    adminThumbnail: 'thumbnail',
  },
}
