import type { Metadata } from 'next'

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
    title: 'Manajemen Perkara',
    description: `Manajemen perkara ${branding.brandName}.`,
  })
}

export default async function LegalLayout({ children }: { children: React.ReactNode }) {
  const { branding } = await getRequestBranding()
  return (
    <RootShell style={brandingStyle(branding)}>
      <div className="min-h-screen bg-background text-foreground antialiased">{children}</div>
    </RootShell>
  )
}
