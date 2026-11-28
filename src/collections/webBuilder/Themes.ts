import { adminGroupLabel } from '@/i18n/adminGroups'
import { slugField, type CollectionConfig } from 'payload'
import { superAdminOnly } from '@/access'
import { emitServiceEvent } from '@/platform/events'
import { slugifyForPayload } from '@/lib/webbuilder/slug'

export const Themes: CollectionConfig = {
  slug: 'themes',
  admin: {
    group: adminGroupLabel('webBuilder'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'slug', 'updatedAt'],
  },
  access: {
    read: () => true,
    // Tema dipakai bersama semua tenant. Mutasi hanya superadmin supaya member
    // tenant mana pun tidak bisa merusak theme milik tenant lain.
    create: superAdminOnly,
    update: superAdminOnly,
    delete: superAdminOnly,
  },
  hooks: {
    afterChange: [
      async () => {
        await emitServiceEvent('webbuilder.theme.changed')
      },
    ],
    afterDelete: [
      async () => {
        await emitServiceEvent('webbuilder.theme.changed')
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      label: 'Nama tema (contoh: tema utama bawaan)',
    },
    slugField({
      useAsSlug: 'name',
      slugify: slugifyForPayload,
      overrides: (field) => {
        const text = field.fields.find((item) => item.type === 'text' && item.name === 'slug')
        if (text?.type === 'text') text.label = 'Slug Tema'
        return field
      },
    }),
    {
      name: 'themeData',
      type: 'json',
      required: true,
      label: 'Konfigurasi JSON tema',
      admin: {
        description:
          'Tempelkan (paste) struktur JSON tema lengkap yang berisi colors, fonts, effects, dan layout di sini.',
      },
    },
  ],
}
