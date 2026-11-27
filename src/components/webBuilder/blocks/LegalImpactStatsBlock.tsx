import 'server-only'

import { getPayload } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'
import LegalImpactStatsBlockView, { type LegalImpactStats } from './LegalImpactStatsBlockView'

type Props = {
  data?: {
    title?: string
    subtitle?: string
  }
  siteContext?: { tenantID?: string; tenant?: Tenant; locale?: string }
}

export default async function LegalImpactStatsBlock({ data, siteContext }: Props) {
  const tenantID = siteContext?.tenantID
  const stats: LegalImpactStats = { matters: 0, dockets: 0, branches: 0 }

  if (tenantID) {
    try {
      const payload = await getPayload({ config })
      const [mattersRes, docketsRes, branchesRes] = await Promise.all([
        payload.count({
          collection: 'matters',
          where: { tenant: { equals: tenantID } },
          overrideAccess: true,
        }),
        payload.count({
          collection: 'dockets',
          where: { tenant: { equals: tenantID } },
          overrideAccess: true,
        }),
        payload.count({
          collection: 'branches',
          where: { tenant: { equals: tenantID } },
          overrideAccess: true,
        }),
      ])
      stats.matters = mattersRes.totalDocs
      stats.dockets = docketsRes.totalDocs
      stats.branches = branchesRes.totalDocs
    } catch {
      // keep zeros on error
    }
  }

  return <LegalImpactStatsBlockView data={data} siteContext={siteContext} stats={stats} />
}
