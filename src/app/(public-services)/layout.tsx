import type { ReactNode } from 'react'

import RootShell from '@/components/ui/RootShell'
import { getServerAppLocale } from '@/lib/serverLocale'
import {
  brandingStyle,
  getRequestBranding,
} from '@/lib/webbuilder/tenantBranding'

import '../(frontend)/globals.css'

/**
 * Root layout untuk permukaan publik di luar Web Builder. Saat ini hanya
 * `/ecommerce`; Legal tidak memiliki proyeksi publik.
 */
export default async function PublicServicesLayout({ children }: { children: ReactNode }) {
  const [{ branding }, locale] = await Promise.all([getRequestBranding(), getServerAppLocale()])

  return (
    <RootShell lang={locale} style={brandingStyle(branding)}>
      <div className="min-h-screen bg-background text-foreground antialiased">{children}</div>
    </RootShell>
  )
}
