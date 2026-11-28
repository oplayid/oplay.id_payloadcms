import 'server-only'

import type { Tenant } from '@/payload-types'
import { getPublicLegalImpact } from '@/platform/bridges'
import LegalImpactStatsBlockView from './LegalImpactStatsBlockView'

type Props = {
  data?: {
    title?: string
    subtitle?: string
  }
  siteContext?: { tenantID?: string; tenant?: Tenant; locale?: string }
}

export default async function LegalImpactStatsBlock({ data, siteContext }: Props) {
  const tenantID = siteContext?.tenantID
  const stats = tenantID
    ? await getPublicLegalImpact(tenantID)
    : { matters: 0, dockets: 0, branches: 0 }

  return <LegalImpactStatsBlockView data={data} siteContext={siteContext} stats={stats} />
}
