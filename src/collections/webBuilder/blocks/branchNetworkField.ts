import { Block } from 'payload'

export const branchNetworkField: Block = {
  slug: 'BranchNetwork',
  labels: { singular: 'Branch Network', plural: 'Branch Network' },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Judul',
      defaultValue: 'Jaringan Cabang',
    },
    {
      name: 'subtitle',
      type: 'text',
      label: 'Subjudul',
      defaultValue: 'Lokasi layanan kami',
    },
    {
      name: 'limit',
      type: 'number',
      label: 'Maks. cabang ditampilkan',
      defaultValue: 24,
      min: 1,
      max: 50,
    },
  ],
}
