import { CACHE_TAGS, invalidateContent } from '@/platform/cache'

/**
 * Event domain → cache tag. Layanan pemilik hanya perlu memancarkan event;
 * layanan yang menampilkan data (Web Builder) berlangganan lewat tag.
 *
 * Menambah konsumen baru tidak boleh membuat service A mengimpor service B.
 */
export const SERVICE_EVENT_TAGS = {
  'webbuilder.page.changed': [CACHE_TAGS.pages, CACHE_TAGS.redirects],
  'webbuilder.post.changed': [CACHE_TAGS.posts],
  'webbuilder.event.changed': [CACHE_TAGS.events, CACHE_TAGS.invitations],
  'webbuilder.invitation.changed': [CACHE_TAGS.invitations],
  'webbuilder.theme.changed': [CACHE_TAGS.themes],
  'webbuilder.template.changed': [CACHE_TAGS.pages],
  'legal.matter.changed': [CACHE_TAGS.pages, CACHE_TAGS.legal],
  'legal.docket.changed': [CACHE_TAGS.pages, CACHE_TAGS.legal],
  'ecommerce.product.changed': [CACHE_TAGS.products],
  'ecommerce.category.changed': [CACHE_TAGS['product-categories']],
  'shared.branch.changed': [CACHE_TAGS.branches, CACHE_TAGS.legal, CACHE_TAGS.pages],
  'shared.member.changed': [CACHE_TAGS.members],
  'shared.redirect.changed': [CACHE_TAGS.redirects],
  'shared.media.changed': [
    CACHE_TAGS.tenants,
    CACHE_TAGS.pages,
    CACHE_TAGS.posts,
    CACHE_TAGS.members,
    CACHE_TAGS.events,
    CACHE_TAGS.products,
    CACHE_TAGS.legal,
  ],
  'shared.tenant.changed': [
    CACHE_TAGS.tenants,
    CACHE_TAGS.pages,
    CACHE_TAGS.redirects,
    CACHE_TAGS.branches,
  ],
} as const

export type ServiceEvent = keyof typeof SERVICE_EVENT_TAGS

export async function emitServiceEvent(event: ServiceEvent): Promise<void> {
  await invalidateContent(SERVICE_EVENT_TAGS[event])
}
