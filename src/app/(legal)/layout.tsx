import type { Metadata } from 'next'

import RootShell from '@/components/ui/RootShell'
import { translate } from '@/i18n/messages'
import { getServerAppLocale } from '@/lib/serverLocale'
import {
  brandingMetadata,
  brandingStyle,
  getRequestBranding,
} from '@/lib/webbuilder/tenantBranding'

import '../(frontend)/globals.css'

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getRequestBranding()
  const locale = await getServerAppLocale()
  return brandingMetadata({
    branding,
    title: translate(locale, 'portal.meta.title'),
    description: translate(locale, 'portal.meta.description', {
      brandName: branding.brandName,
    }),
  })
}

export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  const { branding } = await getRequestBranding()
  const locale = await getServerAppLocale()
  return (
    <RootShell lang={locale} style={brandingStyle(branding)}>
      <div className="min-h-screen bg-background text-foreground antialiased">{children}</div>
    </RootShell>
  )
}
