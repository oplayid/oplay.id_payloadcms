'use client'

import { useEffect, useMemo, useState } from 'react'

import { translate } from '@/i18n/messages'

export type BranchNetworkRow = {
  name: string
  city?: string | null
  address?: string | null
  phone?: string | null
  isMainBranch?: boolean | null
}

type Props = {
  data?: {
    title?: string
    subtitle?: string
    limit?: number
  }
  siteContext?: { tenantID?: string; locale?: string }
  /** Data dari pengambilan peladen (SSR). Saat kosong, tampilan mengambil via REST untuk pratinjau langsung. */
  branches?: BranchNetworkRow[]
}

type BranchDoc = {
  name?: unknown
  city?: unknown
  address?: unknown
  phone?: unknown
  isMainBranch?: unknown
}

/**
 * Versi klien dari BranchNetworkBlock — tanpa getPayload/@payload-config.
 * Dipakai oleh registry Live Preview agar paket Payload tidak masuk client bundle.
 */
export default function BranchNetworkBlockView({ data, siteContext, branches: serverBranches }: Props) {
  const locale = siteContext?.locale
  const title = data?.title || translate(locale, 'webbuilder.branch.title')
  const subtitle = data?.subtitle || translate(locale, 'webbuilder.branch.subtitle')
  const limit = typeof data?.limit === 'number' && data.limit > 0 ? Math.min(data.limit, 50) : 24

  const [fetchedBranches, setFetchedBranches] = useState<BranchNetworkRow[]>([])
  const branches = serverBranches ?? fetchedBranches
  const key = useMemo(
    () => JSON.stringify({ tenant: siteContext?.tenantID, limit }),
    [limit, siteContext?.tenantID],
  )

  useEffect(() => {
    if (Array.isArray(serverBranches)) return
    if (!siteContext?.tenantID || typeof window === 'undefined') return

    const params = new URLSearchParams({
      depth: '0',
      limit: String(limit),
      sort: '-isMainBranch,name',
      'where[tenant][equals]': siteContext.tenantID,
      'where[showOnWebsite][equals]': 'true',
    })

    let active = true
    const controller = new AbortController()

    fetch(`/api/branches?${params.toString()}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json || !Array.isArray(json.docs)) return
        setFetchedBranches(
          (json.docs as BranchDoc[]).map((d) => ({
            name: String(d.name || ''),
            city: (d.city as string | null | undefined) ?? null,
            address: (d.address as string | null | undefined) ?? null,
            phone: (d.phone as string | null | undefined) ?? null,
            isMainBranch: Boolean(d.isMainBranch),
          })),
        )
      })
      .catch(() => {
        // Biarkan daftar kosong bila pengambilan gagal.
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [key, limit, serverBranches, siteContext?.tenantID])

  return (
    <section className="py-12 px-4 max-w-6xl mx-auto">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-2">{subtitle}</p>
      </div>
      {branches.length === 0 ? (
        <p className="text-center text-muted-foreground">
          {translate(locale, 'webbuilder.branch.empty')}
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {branches.map((b, i) => (
            <li key={`${b.name}-${i}`} className="rounded-lg border p-4">
              <div className="font-medium">
                {b.name}
                {b.isMainBranch ? (
                  <span className="ml-2 text-xs text-primary">
                    ({translate(locale, 'webbuilder.branch.mainBranch')})
                  </span>
                ) : null}
              </div>
              {b.city ? <div className="text-sm text-muted-foreground">{b.city}</div> : null}
              {b.address ? <p className="text-sm mt-2">{b.address}</p> : null}
              {b.phone ? <p className="text-sm mt-1 text-muted-foreground">{b.phone}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
