import type { Metadata } from 'next'
import type { ReactNode } from 'react'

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
    title: translate(locale, 'dashboard.meta.title'),
    description: translate(locale, 'dashboard.meta.description', {
      brandName: branding.brandName,
    }),
  })
}

/**
 * Satu root layout untuk seluruh dashboard operasional. Token white-label
 * tenant aktif dipasang di sini sehingga header, sidebar, dan halaman login
 * memakai variabel `--brand-*` / `--theme-*` yang sama.
 */
export default async function DashboardGroupLayout({ children }: { children: ReactNode }) {
  const { branding } = await getRequestBranding()
  const locale = await getServerAppLocale()
  return (
    <RootShell lang={locale} style={brandingStyle(branding)}>
      <div className="min-h-screen bg-background text-foreground antialiased">{children}</div>
    </RootShell>
  )
}
