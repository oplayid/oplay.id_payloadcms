import { unstable_cache } from 'next/cache'

/**
 * Tag cache konten lintas layanan. File ini berada di platform agar bridges
 * tidak perlu mengimpor modul Web Builder hanya untuk keperluan invalidasi.
 */
export const CACHE_TAGS = {
  tenants: 'tenants',
  branches: 'branches',
  pages: 'pages',
  redirects: 'redirects',
  themes: 'themes',
  posts: 'posts',
  members: 'members',
  legal: 'legal',
  events: 'events',
  invitations: 'invitations',
  'product-categories': 'product-categories',
  products: 'products',
  'catalog-inquiries': 'catalog-inquiries',
} as const

/** Set `CONTENT_CACHE=off` untuk mematikan cache lintas request. */
export function isContentCacheEnabled(): boolean {
  return process.env.CONTENT_CACHE !== 'off'
}

type CacheQueryOptions = {
  key: string
  tags: readonly string[]
  revalidate?: number
}

/** Membungkus query dengan cache lintas request bila tidak dimatikan. */
export function cacheQuery<Args extends unknown[], Result>(
  { key, tags, revalidate = 300 }: CacheQueryOptions,
  query: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  if (!isContentCacheEnabled()) return query

  return unstable_cache(query, [key], {
    tags: [...tags],
    revalidate,
  })
}

/** Menandai cache basi; aman dipanggil dari proses CLI tanpa runtime Next. */
export async function invalidateContent(tags: readonly string[]): Promise<void> {
  if (tags.length === 0) return
  if (!isContentCacheEnabled()) return
  if (!process.env.NEXT_RUNTIME) return

  try {
    const { revalidateTag } = await import('next/cache')
    for (const tag of tags) {
      revalidateTag(tag, { expire: 0 })
    }
  } catch {
    // Tidak ada cache dalam proses ini.
  }
}
