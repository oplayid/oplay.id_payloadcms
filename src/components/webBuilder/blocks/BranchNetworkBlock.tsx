import 'server-only'

import { getPayload } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'
import BranchNetworkBlockView, { type BranchNetworkRow } from './BranchNetworkBlockView'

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

  let branches: BranchNetworkRow[] = []

  if (tenantID) {
    try {
      const payload = await getPayload({ config })
      const res = await payload.find({
        collection: 'branches',
        where: { tenant: { equals: tenantID }, showOnWebsite: { equals: true } },
        limit,
        overrideAccess: true,
        sort: '-isMainBranch,name',
      })
      branches = res.docs.map((d) => ({
        name: String(d.name || ''),
        city: (d.city as string | null | undefined) ?? null,
        address: (d.address as string | null | undefined) ?? null,
        phone: (d.phone as string | null | undefined) ?? null,
        isMainBranch: Boolean(d.isMainBranch),
      }))
    } catch {
      branches = []
    }
  }

  return (
    <BranchNetworkBlockView data={data} siteContext={siteContext} branches={branches} />
  )
}
