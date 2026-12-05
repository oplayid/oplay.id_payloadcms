import { headers } from 'next/headers'
import type { MetadataRoute } from 'next'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Page, Tenant } from '@/payload-types'
import {
  localizePath,
  getOriginFromHost,
  getProtocolForHost,
} from '@/lib/webbuilder/urls'
import { extractPagePath } from '@/lib/webbuilder/pagePaths'
import { ROUTABLE_COLLECTIONS } from '@/lib/webbuilder/routableCollections'
import { getTenantBasePath, getTenantPrimaryHost } from '@/lib/webbuilder/site'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'

type SiteForSitemap = {
  tenant: Tenant
  basePath: string
  origin: string
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const headersList = await headers()
  const hostHeader = headersList.get('host')
  const resolved = await resolveTenantByHost(hostHeader)
  if (!resolved) return []

  const requestOrigin = getOriginFromHost(hostHeader)
  const sites: SiteForSitemap[] = []

  if (resolved.match === 'root-platform') {
    sites.push({ tenant: resolved.tenant, basePath: '', origin: requestOrigin })

    const payload = await getPayload({ config })
    const tenants = await payload.find({
      collection: 'tenants',
      where: {
        and: [
          { isRootPlatform: { not_equals: true } },
          { type: { not_equals: 'platform' } },
          { status: { not_equals: 'suspended' } },
        ],
      },
      limit: 500,
      depth: 0,
      overrideAccess: true,
    })

    // Di root platform, tenant lain tetap dipublikasikan lewat subpath agar
    // direktori lama tidak hilang. Custom domain masing-masing dilayani oleh
    // sitemap di host tersebut.
    for (const tenant of tenants.docs) {
      sites.push({
        tenant,
        basePath: getTenantBasePath(tenant),
        origin: requestOrigin,
      })
    }
  } else {
    const host = getTenantPrimaryHost(resolved.tenant) || resolved.host
    sites.push({
      tenant: resolved.tenant,
      basePath: '',
      origin: `${getProtocolForHost(host)}://${host}`,
    })
  }

  const payload = await getPayload({ config })
  const entries: MetadataRoute.Sitemap = []

  for (const site of sites) {
    // Selaraskan dengan metadata halaman: tenant yang noindex tidak boleh
    // tetap mempublikasikan URL-nya di sitemap.
    const tenantSEO = (site.tenant as Tenant & { seo?: { noIndex?: boolean | null } | null }).seo
    if (tenantSEO?.noIndex) continue

    const pages = await payload.find({
      collection: 'pages',
      where: {
        and: [
          { tenant: { equals: site.tenant.id } },
          { _status: { equals: 'published' } },
        ],
      },
      limit: 5000,
      depth: 0,
      overrideAccess: true,
    })

    for (const page of pages.docs as Page[]) {
      if ((page as Page & { seo?: { noIndex?: boolean | null } | null }).seo?.noIndex) continue

      const pagePath = extractPagePath(page)
      const idURL = `${site.origin}${localizePath(pagePath, site.basePath, 'id')}`.replace(/\/$/, '')
      const enURL = `${site.origin}${localizePath(pagePath, site.basePath, 'en')}`.replace(/\/$/, '')

      entries.push({
        url: idURL,
        lastModified: page.updatedAt ? new Date(page.updatedAt) : new Date(),
        changeFrequency: 'weekly',
        priority: pagePath === '/' ? 1 : 0.7,
        alternates: {
          languages: {
            id: idURL,
            en: enURL,
            'x-default': idURL,
          },
        },
      })
    }

    // Konten routable (artikel, dan koleksi lain yang terdaftar).
    for (const config of ROUTABLE_COLLECTIONS) {
      const prefix = config.prefixes[0]
      const docs = await payload.find({
        collection: config.collection as never,
        where: {
          and: [
            { tenant: { equals: site.tenant.id } },
            { _status: { equals: 'published' } },
            ...(config.publicWhere ? [config.publicWhere] : []),
          ],
        },
        limit: 5000,
        depth: 0,
        overrideAccess: true,
      })

      for (const doc of docs.docs as Array<Record<string, unknown>>) {
        const docSEO = doc.seo as { noIndex?: boolean | null } | null | undefined
        if (docSEO?.noIndex) continue

        const slug = doc[config.slugField]
        if (typeof slug !== 'string' || !slug) continue

        const contentPath = `/${prefix}/${slug}`
        const updatedAt = doc.updatedAt ? new Date(doc.updatedAt as string) : new Date()
        const idURL = `${site.origin}${localizePath(contentPath, site.basePath, 'id')}`.replace(
          /\/$/,
          '',
        )
        const enURL = `${site.origin}${localizePath(contentPath, site.basePath, 'en')}`.replace(
          /\/$/,
          '',
        )

        entries.push({
          url: idURL,
          lastModified: updatedAt,
          changeFrequency: 'monthly',
          priority: 0.6,
          alternates: {
            languages: {
              id: idURL,
              en: enURL,
              'x-default': idURL,
            },
          },
        })
      }
    }
  }

  return entries
}
