import 'server-only'

import type { Tenant } from '@/payload-types'
import { getPublicBranches } from '@/platform/bridges'
import BranchNetworkBlockView from './BranchNetworkBlockView'

type Props = {
  data?: {
    title?: string
    subtitle?: string
    limit?: number
  }
  siteContext?: { tenantID?: string; tenant?: Tenant; locale?: string }
}

export default async function BranchNetworkBlock({ data, siteContext }: Props) {
  const tenantID = siteContext?.tenantID
  const limit = typeof data?.limit === 'number' && data.limit > 0 ? Math.min(data.limit, 50) : 24

  const branches = tenantID ? await getPublicBranches({ tenantID, limit }) : []

  return (
    <BranchNetworkBlockView data={data} siteContext={siteContext} branches={branches} />
  )
}
