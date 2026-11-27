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
    title: 'Masuk',
    description: `Masuk ke ${branding.brandName}.`,
  })
}

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { branding } = await getRequestBranding()
  return <RootShell style={brandingStyle(branding)}>{children}</RootShell>
}
