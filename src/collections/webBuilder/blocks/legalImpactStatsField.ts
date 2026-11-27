import { Block } from 'payload'

export const legalImpactStatsField: Block = {
  slug: 'LegalImpactStats',
  labels: { singular: 'Legal Impact Stats', plural: 'Legal Impact Stats' },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Judul',
      defaultValue: 'Dampak & Aktivitas',
    },
    {
      name: 'subtitle',
      type: 'text',
      label: 'Subjudul',
      defaultValue: 'Ringkasan publik (tanpa data klien rahasia)',
    },
  ],
}
