import type { ReactNode } from 'react'

import { canSwitchTenant } from '@/access/legal/roles'
import { getBranchSwitcherOptions } from '@/lib/branchSwitcher'
import { requireInternalUser } from '@/lib/legal/auth'
import { getImpersonationScopes } from '@/lib/platform/impersonationTokens'
import { getRequestBranding } from '@/lib/webbuilder/tenantBranding'
import { getTenantSwitcherOptions } from '@/lib/tenantSwitcher'

import { DashboardShell } from './components/dashboard-shell'
import {
  canCreate,
  getUnifiedDashboardContext,
  isSlugVisible,
  type UnifiedSlug,
} from './unified-collection-meta'

/**
 * Dashboard layanan tunggal untuk Web Builder, Legal Management, dan
 * E-Commerce Katalog. Menu dan data mengikuti tenant aktif serta role user.
 * Payload /admin tetap terpisah dan hanya untuk superadmin.
 */
const QUICK_CREATE: Array<{ slug: UnifiedSlug; label: string; icon: string }> = [
  { slug: 'matters', label: 'Perkara baru', icon: 'briefcase' },
  { slug: 'pages', label: 'Halaman baru', icon: 'globe' },
  { slug: 'products', label: 'Tambah produk', icon: 'package' },
  { slug: 'dockets', label: 'Jadwal sidang', icon: 'calendar-clock' },
  { slug: 'posts', label: 'Artikel baru', icon: 'file-text' },
  { slug: 'branches', label: 'Cabang baru', icon: 'git-branch' },
  { slug: 'media', label: 'Unggah media', icon: 'image' },
]

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireInternalUser()
  const { branding } = await getRequestBranding()
  const { context, enabledModules } = await getUnifiedDashboardContext(user)

  // Hanya superadmin puncak yang boleh berpindah tenant.
  const tenantOptions = canSwitchTenant(user)
    ? await getTenantSwitcherOptions(user)
    : []
  const branchOptions = await getBranchSwitcherOptions(user, context)

  const quickActions = QUICK_CREATE.filter(
    (action) =>
      canCreate(action.slug, user, context.tenantID, context.branchID) &&
      isSlugVisible(action.slug, enabledModules, user, context.tenantID, context.branchID),
  ).map((action) => ({
    href: `/dashboard/collections/${action.slug}/new`,
    icon: action.icon,
    label: action.label,
  }))

  return (
    <DashboardShell
      user={{
        email: user.email,
        id: user.id,
        name: user.name,
        role: user.role,
        tenants: user.tenants,
        webServiceRole: user.webServiceRole,
        legalServiceRole: user.legalServiceRole,
        catalogServiceRole: user.catalogServiceRole,
        impersonationScopes: getImpersonationScopes(user) ?? undefined,
      }}
      branding={branding}
      enabledModules={enabledModules}
      tenantOptions={tenantOptions}
      branchOptions={branchOptions}
      quickActions={quickActions}
      tenantID={context.tenantID}
      branchID={context.branchID}
    >
      {children}
    </DashboardShell>
  )
}
