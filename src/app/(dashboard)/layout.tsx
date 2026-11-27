import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import RootShell from '@/components/ui/RootShell'
import {
  brandingMetadata,
  brandingStyle,
  getRequestBranding,
} from '@/lib/webbuilder/tenantBranding'

import '../(frontend)/globals.css'

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getRequestBranding()
  return brandingMetadata({
    branding,
    title: 'Dashboard Utama',
    description: `Ruang kerja terpadu ${branding.brandName}.`,
  })
}

/**
 * Satu root layout untuk seluruh dashboard operasional. Token white-label
 * tenant aktif dipasang di sini sehingga header, sidebar, dan halaman login
 * memakai variabel `--brand-*` / `--theme-*` yang sama.
 */
export default async function DashboardGroupLayout({ children }: { children: ReactNode }) {
  const { branding } = await getRequestBranding()
  return (
    <RootShell style={brandingStyle(branding)}>
      <div className="min-h-screen bg-background text-foreground antialiased">{children}</div>
    </RootShell>
  )
}
