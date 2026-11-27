// src/app/(frontend)/llms.txt/route.ts
import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getPayload } from 'payload'
import config from '@payload-config'
import type { Page, Tenant } from '@/payload-types'
import {
  localizePath,
  getOriginFromHost,
  getProtocolForHost,
} from '@/lib/webbuilder/urls'
import { extractPagePath } from '@/lib/webbuilder/pagePaths'
import { getTenantBasePath, getTenantPrimaryHost } from '@/lib/webbuilder/site'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'
import { getTenantBranding } from '@/lib/webbuilder/tenantBranding'

export const dynamic = 'force-dynamic'

export async function GET() {
  const headersList = await headers()
  const hostHeader = headersList.get('host')
  const resolved = await resolveTenantByHost(hostHeader)
  const origin = getOriginFromHost(hostHeader)
  const payload = await getPayload({ config })
  const platform = resolved?.tenant
  const branding = await getTenantBranding(platform)

  let markdown = `# ${branding.brandName}

> Situs multi-tenant: setiap tenant memiliki halaman, tema, subdomain dari slug, custom domain terverifikasi, dan akses subpath di domain platform.

## Navigasi Utama
- [Beranda](${origin})

`

  if (platform) {
    const pages = await payload.find({
      collection: 'pages',
      where: {
        and: [
          { tenant: { equals: platform.id } },
          { _status: { equals: 'published' } },
        ],
      },
      limit: 1000,
      depth: 0,
      overrideAccess: true,
    })

    markdown += `## Halaman Platform\n`
    for (const page of pages.docs as Page[]) {
      const path = localizePath(extractPagePath(page), '', 'id')
      markdown += `- [${page.title}](${origin}${path})\n`
    }
    markdown += '\n'
  }

  if (resolved?.match === 'root-platform') {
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

    if (tenants.docs.length > 0) {
      markdown += `## Direktori Tenant\n`
      for (const tenant of tenants.docs as Array<Tenant & { name: string; slug?: string | null }>) {
        const host = getTenantPrimaryHost(tenant) || ''
        const tenantOrigin = host ? `${getProtocolForHost(host)}://${host}` : origin
        markdown += `- [${tenant.name}](${tenantOrigin}${getTenantBasePath(tenant)})\n`
      }
    }
  }

  return new NextResponse(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=3600',
    },
  })
}
