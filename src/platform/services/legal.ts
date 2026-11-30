import { Activities } from '@/collections/legal/Activities'
import { Contacts } from '@/collections/legal/Contacts'
import { Dockets } from '@/collections/legal/Dockets'
import { Expenses } from '@/collections/legal/Expenses'
import { Invoices } from '@/collections/legal/Invoices'
import { LegalDocuments } from '@/collections/legal/LegalDocuments'
import { LegalPortalGrants } from '@/collections/legal/LegalPortalGrants'
import { Matters } from '@/collections/legal/Matters'
import { RetainerTransactions } from '@/collections/legal/RetainerTransactions'
import { Tasks } from '@/collections/legal/Tasks'
import { CACHE_TAGS } from '@/lib/webbuilder/cacheTags'

import type { ServiceManifest } from './types'

/** Core 2 — Legal Case Management. */
export const legalService: ServiceManifest = {
  id: 'legal-cases',
  moduleKey: 'legal-cases',
  labelKey: 'admin.services.legal',
  collections: [
    Contacts,
    Matters,
    Activities,
    Dockets,
    LegalDocuments,
    Invoices,
    Tasks,
    Expenses,
    RetainerTransactions,
    LegalPortalGrants,
  ],
  moduleGatedCollectionSlugs: [
    'contacts',
    'matters',
    'activities',
    'dockets',
    'legal-documents',
    'invoices',
    'tasks',
    'expenses',
    'retainer-transactions',
    'legal-portal-grants',
  ],
  cacheTags: [CACHE_TAGS.pages, CACHE_TAGS.legal],
  emits: ['legal.matter.changed', 'legal.docket.changed'],
  listens: [],
  publicBridgeIds: ['legal-impact-stats'],
}
