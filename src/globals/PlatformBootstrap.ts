import type { GlobalConfig } from 'payload'

/**
 * Penanda internal bootstrap superadmin pertama.
 *
 * Sengaja disembunyikan dari admin dan ditutup untuk REST/GraphQL: nilai ini
 * hanya boleh ditulis oleh `onInit` melalui Local API dengan overrideAccess.
 * Global dipakai (bukan file/env) supaya penanda ikut database produksi dan
 * tidak hilang saat container di-restart.
 */
export const PlatformBootstrap: GlobalConfig = {
  slug: 'platform-bootstrap',
  admin: {
    hidden: true,
  },
  access: {
    read: () => false,
    update: () => false,
  },
  fields: [
    {
      name: 'completedAt',
      type: 'date',
      label: 'Selesai pada',
    },
    {
      name: 'superadminEmail',
      type: 'text',
      label: 'Email superadmin',
    },
    {
      name: 'method',
      type: 'select',
      label: 'Metode',
      options: [
        { label: 'Dibuat', value: 'created' },
        { label: 'Dipromosikan', value: 'promoted' },
        { label: 'Sudah ada', value: 'existing' },
      ],
    },
  ],
}
