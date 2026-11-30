import type { ReactNode } from 'react'

import { canSwitchTenant } from '@/access/legal/roles'
import { translate, type MessageKey } from '@/i18n/messages'
import { getBranchSwitcherOptions } from '@/lib/branchSwitcher'
import { requireInternalUser } from '@/lib/legal/auth'
import { effectiveRoleLabel } from '@/lib/platform/effectiveRole'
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
const QUICK_CREATE: Array<{ slug: UnifiedSlug; labelKey: MessageKey; icon: string }> = [
  { slug: 'matters', labelKey: 'dashboard.quickCreate.matter', icon: 'briefcase' },
  { slug: 'pages', labelKey: 'dashboard.quickCreate.page', icon: 'globe' },
  { slug: 'products', labelKey: 'dashboard.quickCreate.product', icon: 'package' },
  { slug: 'dockets', labelKey: 'dashboard.quickCreate.docket', icon: 'calendar-clock' },
  { slug: 'posts', labelKey: 'dashboard.quickCreate.post', icon: 'file-text' },
  { slug: 'branches', labelKey: 'dashboard.quickCreate.branch', icon: 'git-branch' },
  { slug: 'media', labelKey: 'dashboard.quickCreate.media', icon: 'image' },
]

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const user = await requireInternalUser()
  const { branding } = await getRequestBranding()
  const { payload, context, enabledModules } = await getUnifiedDashboardContext(user)

  // Hanya superadmin puncak yang boleh berpindah tenant.
  const tenantOptions = canSwitchTenant(user)
    ? await getTenantSwitcherOptions(user)
    : []
  const branchOptions = await getBranchSwitcherOptions(user, context)
  const roleLabel = await effectiveRoleLabel({
    payload,
    user,
    tenantID: context.tenantID,
    branchID: context.branchID,
    enabledModules,
    locale: context.locale,
  })

  const quickActions = QUICK_CREATE.filter(
    (action) =>
      canCreate(action.slug, user, context.tenantID, context.branchID) &&
      isSlugVisible(action.slug, enabledModules, user, context.tenantID, context.branchID),
  ).map((action) => ({
    href: `/dashboard/collections/${action.slug}/new`,
    icon: action.icon,
    label: translate(context.locale, action.labelKey),
  }))

  return (
    <DashboardShell
      roleLabel={roleLabel}
      user={{
        email: user.email,
        id: user.id,
        name: user.name,
        role: user.role,
        tenants: user.tenants,
        legalServiceRole: user.legalServiceRole,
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
