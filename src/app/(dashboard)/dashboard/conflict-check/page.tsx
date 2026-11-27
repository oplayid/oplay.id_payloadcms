import { notFound } from 'next/navigation'

import { canAccessService } from '@/access/legal/roles'
import { requireInternalUser } from '@/lib/legal/auth'

import { ConflictCheckView } from '../components/conflict-check-view'
import { getUnifiedDashboardContext, isSlugVisible } from '../unified-collection-meta'

export default async function ConflictCheckPage() {
  const user = await requireInternalUser()
  const { context, enabledModules } = await getUnifiedDashboardContext(user)
  if (
    !canAccessService(user, 'legal-cases', context.tenantID, context.branchID) ||
    !isSlugVisible('matters', enabledModules, user, context.tenantID, context.branchID)
  ) {
    notFound()
  }

  return <ConflictCheckView />
}
