import type { MetadataRoute } from 'next'

import { getRequestBranding } from '@/lib/webbuilder/tenantBranding'

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { branding } = await getRequestBranding()

  return {
    name: branding.brandName,
    short_name: branding.brandName.slice(0, 30),
    description: `Situs resmi ${branding.brandName}.`,
    start_url: '/',
    display: 'standalone',
    background_color: branding.primaryColor,
    theme_color: branding.primaryColor,
    icons: branding.favicon
      ? [{ src: branding.favicon, sizes: 'any' }]
      : undefined,
  }
}
