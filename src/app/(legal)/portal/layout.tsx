import { LogOut } from 'lucide-react'
import Link from 'next/link'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { logoutAction } from '@/app/(auth)/login/actions'
import { Button } from '@/components/ui/Button'
import TenantLogo from '@/components/ui/TenantLogo'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { requireClientUser } from '@/lib/legal/auth'
import {
  brandingMetadata,
  getRequestBranding,
} from '@/lib/webbuilder/tenantBranding'

import { PortalNav } from './components/portal-nav'

function clientDisplayName(user: {
  clientProfile?: unknown
  email?: string
  name?: string
}): string {
  if (user.name) return user.name

  const profile = user.clientProfile
  if (profile && typeof profile === 'object') {
    const candidate = (profile as { fullName?: unknown; name?: unknown }).fullName
      ?? (profile as { fullName?: unknown; name?: unknown }).name
    if (typeof candidate === 'string' && candidate.trim()) return candidate
  }

  return user.email ?? 'Klien'
}

export async function generateMetadata(): Promise<Metadata> {
  const { branding } = await getRequestBranding()
  return brandingMetadata({
    branding,
    title: 'Portal Klien',
    description: `Portal klien ${branding.brandName}.`,
  })
}

export default async function PortalLayout({ children }: { children: ReactNode }) {
  const user = await requireClientUser()
  const { branding } = await getRequestBranding()

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950 dark:bg-zinc-950 dark:text-zinc-50">
      <header className="sticky top-0 z-40 border-b border-zinc-200 bg-white/85 backdrop-blur-xl dark:border-zinc-800 dark:bg-[#09090B]/85">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <TenantLogo
            branding={branding}
            className="h-8 w-8 shrink-0 rounded-lg ring-1 ring-zinc-200 dark:ring-zinc-800"
          />
          <div className="min-w-0">
            <Link
              className="app-focus-ring block truncate rounded text-sm font-semibold tracking-tight"
              href="/portal"
            >
              {branding.brandName}
            </Link>
            <p className="hidden text-[10px] font-medium uppercase tracking-widest text-zinc-400 sm:block">
              Portal Klien · Halo, {clientDisplayName(user)}
            </p>
          </div>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <PortalNav />
            <ThemeToggle />
            <form action={logoutAction}>
              <Button aria-label="Keluar" size="sm" type="submit" variant="outline">
                <LogOut aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span className="hidden md:inline">Keluar</span>
              </Button>
            </form>
          </div>
        </div>
        <div className="h-0.5 app-brand-rule opacity-70" />
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</main>

      {!branding.hidePlatformCredit && (
        <footer className="mx-auto max-w-6xl px-4 pb-8 text-[10px] text-zinc-400 sm:px-6">
          Ditenagai oleh {branding.platformName}
        </footer>
      )}
    </div>
  )
}
