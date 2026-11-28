import { adminGroupLabel } from '@/i18n/adminGroups'
import { APIError, type CollectionConfig } from 'payload'
import { authenticated, webOwnerAccess } from '@/access'
import { branchField } from './branchField'
import { emitServiceEvent } from '@/platform/events'
import { normalizeRedirectTarget } from '@/lib/webbuilder/redirectPath'
import { normalizePagePath } from '@/lib/webbuilder/urls'

/**
 * Redirect lama -> baru.
 *
 * Sebagian besar baris dibuat otomatis ketika halaman di-rename
 * (`syncRedirectForPageChange`), tetapi superadmin juga bisa menambah redirect
 * manual untuk URL kampanye atau tautan lama dari situs sebelumnya.
 */
export const Redirects: CollectionConfig = {
  slug: 'redirects',
  labels: {
    singular: 'Redirect',
    plural: 'Redirect',
  },
  admin: {
    group: adminGroupLabel('webBuilder'),
    useAsTitle: 'from',
    defaultColumns: ['from', 'to', 'statusCode', 'automatic', 'tenant', 'updatedAt'],
    description:
      'Dibuat otomatis saat slug halaman berubah. Redirect manual juga bisa ditambahkan di sini.',
  },
  access: {
    // Frontend memakai Local API (overrideAccess). Di panel admin, plugin
    // multi-tenant membatasi tenant user ke tenant miliknya.
    read: authenticated,
    // Redirect bisa mengarahkan pengguna ke URL lain. Mutasi tenant hanya
    // superadmin/owner tenant. Redirect otomatis dari rename halaman tetap
    // berjalan karena syncRedirectForPathChange memakai overrideAccess: true.
    create: webOwnerAccess,
    update: webOwnerAccess,
    delete: webOwnerAccess,
  },
  hooks: {
    beforeValidate: [
      async ({ data, originalDoc, req, context }) => {
        if (!data) return data
        if (context?.skipRedirectValidation) return data

        const fromRaw = data.from ?? originalDoc?.from
        const toRaw = data.to ?? originalDoc?.to

        const from = fromRaw ? normalizePagePath(String(fromRaw)) : ''
        const to = toRaw ? normalizeRedirectTarget(String(toRaw)) : ''

        if (!from) throw new APIError('Jalur asal wajib diisi.', 400)
        if (!to) throw new APIError('Jalur tujuan wajib diisi.', 400)
        if (from === to) {
          throw new APIError('Jalur asal dan tujuan tidak boleh sama.', 400)
        }

        data.from = from
        data.to = to

        const tenantRef = data.tenant ?? originalDoc?.tenant
        const tenantID =
          tenantRef && typeof tenantRef === 'object' ? tenantRef.id : tenantRef

        if (!tenantID) return data

        const duplicate = await req.payload.find({
          collection: 'redirects',
          where: {
            and: [
              { tenant: { equals: tenantID } },
              { from: { equals: from } },
              ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
            ],
          },
          limit: 1,
          depth: 0,
          overrideAccess: true,
          req,
        })

        if (duplicate.docs.length > 0) {
          throw new APIError(
            `Redirect dari "${from}" sudah ada untuk tenant ini. Ubah baris yang ada.`,
            400,
          )
        }

        return data
      },
    ],
    afterChange: [
      async () => {
        await emitServiceEvent('shared.redirect.changed')
      },
    ],
    afterDelete: [
      async () => {
        await emitServiceEvent('shared.redirect.changed')
      },
    ],
  },
  fields: [
    {
      name: 'from',
      type: 'text',
      required: true,
      index: true,
      label: 'Dari jalur',
      admin: {
        description: 'Jalur lama, contoh: /tentang. Selalu diawali garis miring.',
      },
    },
    {
      name: 'to',
      type: 'text',
      required: true,
      label: 'Ke jalur / alamat',
      admin: {
        description:
          'Path baru (contoh: /tentang-kami) atau URL lengkap (https://...) untuk tujuan eksternal.',
      },
    },
    {
      name: 'statusCode',
      type: 'select',
      required: true,
      defaultValue: '301',
      label: 'Jenis pengalihan',
      options: [
        { label: '301 — Permanen (disarankan)', value: '301' },
        { label: '302 — Sementara', value: '302' },
      ],
    },
    {
      name: 'automatic',
      type: 'checkbox',
      defaultValue: false,
      label: 'Dibuat otomatis',
      admin: {
        readOnly: true,
        description: 'Ditandai sistem saat halaman diganti namanya. Boleh dihapus manual.',
        position: 'sidebar',
      },
    },
    {
      name: 'note',
      type: 'text',
      label: 'Catatan',
      admin: {
        description: 'Opsional, misalnya alasan pengalihan atau sumber tautan lama.',
        position: 'sidebar',
      },
    },
    branchField,
  ],
}
