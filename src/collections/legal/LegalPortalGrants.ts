import {
  APIError,
  type Access,
  type CollectionBeforeChangeHook,
  type CollectionConfig,
  type PayloadRequest,
} from 'payload'

import {
  canRequestAccessService,
  canRequestManageMatters,
} from '@/access/legal/roles'
import { localizedLabel, translate } from '@/i18n/messages'
import { portalGrantEndpoints } from '@/endpoints/legal/portalGrant'
import { catatPerubahanLegal } from '@/hooks/legal/auditLegal'
import { legalMatterFilterOptions } from '@/lib/legal/relationshipFilters'
import { PORTAL_TOKEN_TTL_SECONDS } from '@/lib/legal/portalAccessTokens'
import { relationID } from '@/lib/platform/ids'

const mattersRelation = 'matters' as never

const canReadGrants: Access = ({ req }) =>
  canRequestAccessService(req, 'legal-cases') || canRequestManageMatters(req)

const canManageGrants: Access = ({ req }) => canRequestManageMatters(req)

const auditGrantChange = catatPerubahanLegal('legal.portal-grant.changed')

/**
 * Validasi kanonik: satu grant hanya untuk klien yang memang terdaftar pada
 * perkara tersebut. Plugin multi-tenant menambahkan field `tenant` otomatis.
 */
const validateGrant: CollectionBeforeChangeHook = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (operation === 'update') return data

  const next = { ...(data as Record<string, any>) }
  const matterID = relationID(next.matter)
  const contactID = relationID(next.contact)
  const tokenHash = typeof next.tokenHash === 'string' ? next.tokenHash.trim() : ''

  if (!matterID || !contactID || !tokenHash) {
    throw new APIError(translate(req?.locale, 'errors.grantRequired'), 400)
  }

  const matter = (await req.payload.findByID({
    collection: 'matters',
    id: matterID,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Record<string, any> | null

  if (!matter) throw new APIError(translate(req?.locale, 'errors.matterNotFound'), 400)
  if (matter.status === 'archived') {
    throw new APIError(translate(req?.locale, 'errors.matterArchivedGrant'), 400)
  }
  if (relationID(matter.client) !== contactID) {
    throw new APIError(translate(req?.locale, 'errors.grantClientMismatch'), 400)
  }

  const matterTenantID = relationID(matter.tenant)
  const requestedTenantID = relationID(next.tenant)
  if (matterTenantID && requestedTenantID && matterTenantID !== requestedTenantID) {
    throw new APIError(translate(req?.locale, 'errors.grantTenantMismatch'), 400)
  }
  if (matterTenantID) next.tenant = matterTenantID

  if (!next.expiresAt) {
    next.expiresAt = new Date(Date.now() + PORTAL_TOKEN_TTL_SECONDS * 1000).toISOString()
  }
  if (!next.issuedBy && req.user?.id !== undefined && req.user?.id !== null) {
    next.issuedBy = req.user.id
  }

  // Field sensitif dan identitas perkara tidak diubah lewat jalur biasa.
  void originalDoc
  return next
}

export const LegalPortalGrants: CollectionConfig = {
  slug: 'legal-portal-grants',
  admin: {
    useAsTitle: 'contact',
    defaultColumns: ['matter', 'contact', 'expiresAt', 'tokenUsedAt', 'revokedAt'],
    description: localizedLabel('admin.collections.legalPortalGrants.description'),
  },
  access: {
    admin: ({ req }: { req: PayloadRequest }) =>
      Boolean(canRequestAccessService(req, 'legal-cases') || canRequestManageMatters(req)),
    read: canReadGrants,
    create: canManageGrants,
    update: canManageGrants,
    delete: canManageGrants,
  },
  indexes: [{ fields: ['matter', 'revokedAt'] }],
  hooks: {
    beforeChange: [validateGrant],
    afterChange: [
      async (args) => {
        if (args.context?.skipPortalGrantAudit === true) return
        await auditGrantChange(args)
      },
    ],
  },
  endpoints: portalGrantEndpoints,
  fields: [
    {
      name: 'matter',
      type: 'relationship',
      relationTo: mattersRelation,
      required: true,
      index: true,
      filterOptions: legalMatterFilterOptions,
      access: { update: () => false },
    },
    {
      name: 'contact',
      type: 'relationship',
      relationTo: 'contacts',
      required: true,
      filterOptions: async ({ req }) => {
        // Filter hanya dipakai UI admin; validasi nyata ada di beforeChange.
        const matterID = relationID((req.data as Record<string, unknown> | undefined)?.matter)
        if (!matterID) return { id: { in: [] } } as never
        try {
          const matter = (await req.payload.findByID({
            collection: 'matters',
            id: matterID,
            depth: 0,
            overrideAccess: false,
            req,
          })) as Record<string, any> | null
          const clientID = relationID(matter?.client)
          return clientID ? ({ id: { equals: clientID } } as never) : ({ id: { in: [] } } as never)
        } catch {
          return { id: { in: [] } } as never
        }
      },
      access: { update: () => false },
    },
    {
      name: 'tokenHash',
      type: 'text',
      required: true,
      unique: true,
      access: { create: () => false, update: () => false },
      admin: { readOnly: true },
    },
    {
      name: 'expiresAt',
      type: 'date',
      required: true,
      index: true,
      admin: { readOnly: true },
      // TTL 7 hari hanya ditulis helper penerbitan dengan overrideAccess.
      // REST/GraphQL tidak boleh memperpanjang grant yang sudah diterbitkan.
      access: { create: () => false, update: () => false },
    },
    {
      name: 'tokenUsedAt',
      type: 'date',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'revokedAt',
      type: 'date',
      index: true,
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'lastUsedAt',
      type: 'date',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
    {
      name: 'issuedBy',
      type: 'relationship',
      relationTo: 'users',
      admin: { readOnly: true },
      access: { create: () => false, update: () => false },
    },
  ],
  timestamps: true,
}
