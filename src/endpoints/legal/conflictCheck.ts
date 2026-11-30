import {
  canRequestAccessService,
  getRequestEffectiveTenantID,
  isClient,
} from '@/access/legal/roles'
import { translate } from '@/i18n/messages'
import { APIError } from 'payload'
import type { CollectionSlug, Endpoint, PayloadRequest, Where } from 'payload'

type RolePredicate = (input: any) => unknown

const roleAllows = (predicate: RolePredicate, req: PayloadRequest): boolean => {
  if (!req.user) {
    return false
  }
  return predicate(req.user) === true || predicate({ req }) === true
}

interface ConflictCheckBody {
  clientName?: unknown
  identityNumber?: unknown
  opposingPartyNames?: unknown
  matterTitle?: unknown
}

type ContactDoc = {
  id: string
  fullName?: unknown
  category?: unknown
}

type MatterDoc = {
  id: string
  title?: unknown
  client?: unknown
  opposingParties?: unknown
}

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

const asTextArray = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

const asId = (value: unknown): string | null => {
  if (value === null || value === undefined) {
    return null
  }
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined ? null : String(id)
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

const asIds = (value: unknown): string[] => {
  if (!Array.isArray(value)) {
    return []
  }
  return value.map(asId).filter((id): id is string => id !== null)
}

export const conflictCheckEndpoint: Endpoint = {
  path: '/conflict-check',
  method: 'post',
  handler: async (req) => {
    if (!req.user) {
      throw new APIError(translate(req.locale, 'errors.unauthorized'), 401)
    }
    if (
      roleAllows(isClient, req) ||
      (Array.isArray((req.user as { roles?: unknown }).roles) &&
        ((req.user as { roles?: string[] }).roles ?? []).includes('client')) ||
      (req.user as { role?: unknown }).role === 'client'
    ) {
      throw new APIError(translate(req.locale, 'errors.clientsCannotConflictCheck'), 403)
    }

    const tenantID = await getRequestEffectiveTenantID(req)
    if (!tenantID || !canRequestAccessService(req, 'legal-cases')) {
      throw new APIError(translate(req.locale, 'errors.legalAccessRequired'), 403)
    }

    if (typeof req.json !== 'function') {
      throw new APIError(translate(req.locale, 'errors.invalidBody'), 400)
    }

    let body: ConflictCheckBody
    try {
      body = (await req.json()) as ConflictCheckBody
    } catch {
      throw new APIError(translate(req.locale, 'errors.invalidBody'), 400)
    }

    const clientName = asText(body?.clientName)
    const identityNumber = asText(body?.identityNumber)
    const opposingPartyNames = asTextArray(body?.opposingPartyNames)
    const matterTitle = asText(body?.matterTitle)

    if (!clientName && !identityNumber && opposingPartyNames.length === 0 && !matterTitle) {
      throw new APIError(translate(req.locale, 'errors.conflictCheckInputRequired'), 400)
    }

    try {
      // Kontak: nomor identitas sama persis atau nama sebagian. Akses tetap
      // dibatasi karena pemanggilan memakai overrideAccess: false.
      const contactClauses: Where[] = []
      if (identityNumber) {
        contactClauses.push({ identityNumber: { equals: identityNumber } })
      }
      if (clientName) {
        contactClauses.push({ fullName: { contains: clientName } })
      }
      for (const name of opposingPartyNames) {
        contactClauses.push({ fullName: { contains: name } })
      }

      let contacts: ContactDoc[] = []
      if (contactClauses.length > 0) {
        const result = await req.payload.find({
          collection: 'contacts' as CollectionSlug,
          where: { or: contactClauses },
          limit: 1000,
          depth: 0,
          req,
          overrideAccess: false,
        })
        contacts = result.docs.map((doc) => {
          const contact = doc as ContactDoc
          return {
            id: String(contact.id),
            fullName: contact.fullName,
            category: contact.category,
          }
        })
      }

      const matchedContactIds = Array.from(new Set(contacts.map((contact) => contact.id)))
      const clientIds = contacts
        .filter((contact) => contact.category === 'client')
        .map((contact) => contact.id)

      // Perkara: pihak lawan sama, judul mirip, atau klien sama.
      const matterClauses: Where[] = []
      if (matchedContactIds.length > 0) {
        matterClauses.push({ opposingParties: { in: matchedContactIds } })
      }
      if (matterTitle) {
        matterClauses.push({ title: { contains: matterTitle } })
      }
      if (clientIds.length > 0) {
        matterClauses.push({ client: { in: clientIds } })
      }

      const matches: Array<{ matterId: string; title: string; reason: string }> = []
      if (matterClauses.length > 0) {
        const result = await req.payload.find({
          collection: 'matters' as CollectionSlug,
          where: { or: matterClauses },
          limit: 1000,
          depth: 0,
          req,
          overrideAccess: false,
        })

        const seen = new Set<string>()
        for (const doc of result.docs) {
          const matter = doc as MatterDoc
          const matterId = String(matter.id)
          if (seen.has(matterId)) {
            continue
          }

          const reasons: string[] = []
          if (asIds(matter.opposingParties).some((id) => matchedContactIds.includes(id))) {
            reasons.push(translate(req.locale, 'errors.conflictReasonOpposingParty'))
          }
          if (
            matterTitle &&
            typeof matter.title === 'string' &&
            matter.title.toLowerCase().includes(matterTitle.toLowerCase())
          ) {
            reasons.push(translate(req.locale, 'errors.conflictReasonSimilarTitle'))
          }
          const matterClientId = asId(matter.client)
          if (matterClientId && clientIds.includes(matterClientId)) {
            reasons.push(translate(req.locale, 'errors.conflictReasonSameClient'))
          }

          seen.add(matterId)
          matches.push({
            matterId,
            title: typeof matter.title === 'string' ? matter.title : '',
            reason: reasons.join('; ') || translate(req.locale, 'errors.conflictReasonGeneric'),
          })
        }
      }

      return Response.json({ matches, count: matches.length })
    } catch (error) {
      if (error instanceof APIError) {
        throw error
      }
      req.payload.logger.error({
        msg: translate(req.locale, 'errors.conflictCheckFailed'),
        err: error instanceof Error ? error.message : String(error),
      })
      throw new APIError(translate(req.locale, 'errors.conflictCheckFailed'), 500)
    }
  },
}
