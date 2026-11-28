import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type CollectionConfig } from 'payload'
import { sharedAssetEditorAccess } from '@/access'
import { emitServiceEvent } from '@/platform/events'

export const Branches: CollectionConfig = {
  slug: 'branches',
  labels: {
    singular: 'Cabang',
    plural: 'Cabang',
  },
  admin: {
    group: adminGroupLabel('shared'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'city', 'isMainBranch', 'tenant'],
    description: 'Cabang/kantor tenant (mis. Kantor Pusat dan cabang wilayah).',
  },
  access: {
    // Frontend/server block memakai overrideAccess dengan filter eksplisit.
    // REST publik tetap dibatasi pada cabang yang ditandai untuk website.
    read: ({ req }) => (req.user ? true : { showOnWebsite: { equals: true } }),
    create: sharedAssetEditorAccess,
    update: sharedAssetEditorAccess,
    delete: sharedAssetEditorAccess,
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
          throw new APIError('Nama cabang wajib diisi.', 400)
        }
        next.name = name
        const tenantRef = next.tenant ?? original.tenant
        const tenantID =
          tenantRef && typeof tenantRef === 'object'
            ? (tenantRef as { id?: string }).id
            : (tenantRef as string | undefined)
        if (!tenantID) {
          throw new APIError('Tenant wajib dipilih untuk cabang.', 400)
        }
        return next
      },
    ],
    afterChange: [
      async ({ req }) => {
        await emitServiceEvent('shared.branch.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
    afterDelete: [
      async ({ req }) => {
        await emitServiceEvent('shared.branch.changed')
        try {
          const { revalidatePath } = await import('next/cache')
          revalidatePath('/')
        } catch {
          // ignore
        }
      },
    ],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      label: 'Nama Cabang',
    },
    {
      name: 'slug',
      type: 'text',
      label: 'Slug',
      admin: {
        description: 'Opsional; untuk identifikasi internal.',
      },
    },
    {
      name: 'address',
      type: 'textarea',
      label: 'Alamat',
    },
    {
      name: 'city',
      type: 'text',
      label: 'Kota',
    },
    {
      name: 'phone',
      type: 'text',
      label: 'Telepon',
    },
    {
      name: 'showOnWebsite',
      type: 'checkbox',
      defaultValue: true,
      label: 'Tampilkan di situs web publik',
      admin: {
        description: 'Blok jaringan cabang publik hanya menampilkan cabang yang ditandai ini.',
      },
    },
    {
      name: 'isMainBranch',
      type: 'checkbox',
      defaultValue: false,
      label: 'Cabang Utama (Kantor Pusat)',
      admin: {
        position: 'sidebar',
      },
    },
  ],
}
