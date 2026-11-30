import { adminGroupLabel } from '@/i18n/adminGroups'
import { localizedLabel, translate } from '@/i18n/messages'
import { APIError, type CollectionConfig } from 'payload'
import { sharedAssetEditorAccess } from '@/access'
import { localizedFieldLabel } from '@/lib/legal/dashboard'
import { publicBranchReadWhere } from '@/lib/platform/publicRead'
import { emitServiceEvent } from '@/platform/events'

export const Branches: CollectionConfig = {
  slug: 'branches',
  labels: {
    singular: localizedLabel('dashboard.nav.items.branches'),
    plural: localizedLabel('dashboard.nav.items.branches'),
  },
  admin: {
    group: adminGroupLabel('shared'),
    useAsTitle: 'name',
    defaultColumns: ['name', 'city', 'isMainBranch', 'tenant'],
    description: localizedLabel('admin.collections.branches.description'),
  },
  access: {
    // Frontend/server block memakai overrideAccess dengan filter eksplisit.
    // REST anonim dibatasi pada tenant dari Host dan cabang yang ditandai untuk
    // website; tanpa Host yang dikenal, akses ditolak.
    read: async ({ req }) => (req.user ? true : publicBranchReadWhere(req)),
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
          throw new APIError(translate(req?.locale, 'errors.branchNameRequired'), 400)
        }
        next.name = name
        const tenantRef = next.tenant ?? original.tenant
        const tenantID =
          tenantRef && typeof tenantRef === 'object'
            ? (tenantRef as { id?: string }).id
            : (tenantRef as string | undefined)
        if (!tenantID) {
          throw new APIError(translate(req?.locale, 'errors.branchTenantRequired'), 400)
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
      label: localizedFieldLabel('name'),
    },
    {
      name: 'slug',
      type: 'text',
      label: localizedFieldLabel('slug'),
      admin: {
        description: localizedLabel('admin.fields.branchSlug.description'),
      },
    },
    {
      name: 'address',
      type: 'textarea',
      label: localizedFieldLabel('address'),
    },
    {
      name: 'city',
      type: 'text',
      label: localizedLabel('admin.fields.branchCity.label'),
    },
    {
      name: 'phone',
      type: 'text',
      label: localizedFieldLabel('phone'),
    },
    {
      name: 'showOnWebsite',
      type: 'checkbox',
      defaultValue: true,
      label: localizedFieldLabel('showOnWebsite'),
      admin: {
        description: localizedLabel('admin.fields.showOnWebsite.description'),
      },
    },
    {
      name: 'isMainBranch',
      type: 'checkbox',
      defaultValue: false,
      label: localizedLabel('webbuilder.branch.mainBranch'),
      admin: {
        position: 'sidebar',
      },
    },
  ],
}
