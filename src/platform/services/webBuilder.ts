import { Events } from '@/collections/webBuilder/Events'
import { Guests } from '@/collections/webBuilder/Guests'
import { Pages } from '@/collections/webBuilder/Pages'
import { Posts } from '@/collections/webBuilder/Posts'
import { Templates } from '@/collections/webBuilder/Templates'
import { Themes } from '@/collections/webBuilder/Themes'
import { CACHE_TAGS } from '@/lib/webbuilder/cacheTags'

import type { ServiceManifest } from './types'

/**
 * Core 1 — Visual Web Builder.
 *
 * Themes/Templates adalah aset konfigurasi platform: ikut koleksi layanan,
 * tetapi tidak digate oleh modul tenant seperti halaman/artikel/acara.
 */
export const webBuilderService: ServiceManifest = {
  id: 'web-builder',
  moduleKey: 'web-builder',
  labelKey: 'admin.services.webBuilder',
  collections: [Pages, Themes, Templates, Posts, Events, Guests],
  moduleGatedCollectionSlugs: ['pages', 'posts', 'events', 'guests'],
  cacheTags: [
    CACHE_TAGS.pages,
    CACHE_TAGS.themes,
    CACHE_TAGS.posts,
    CACHE_TAGS.events,
    CACHE_TAGS.invitations,
  ],
  emits: [
    'webbuilder.page.changed',
    'webbuilder.post.changed',
    'webbuilder.event.changed',
    'webbuilder.invitation.changed',
    'webbuilder.theme.changed',
    'webbuilder.template.changed',
  ],
  // Blok publik hanya membaca data lintas layanan lewat jembatan DTO.
  listens: [
    'legal.matter.changed',
    'legal.docket.changed',
    'ecommerce.product.changed',
    'shared.branch.changed',
  ],
  publicBridgeIds: [],
}
