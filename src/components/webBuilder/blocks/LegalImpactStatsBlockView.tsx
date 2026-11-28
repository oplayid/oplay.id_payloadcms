'use client'

import { useEffect, useMemo, useState } from 'react'

import { translate } from '@/i18n/messages'

export type LegalImpactStats = {
  matters: number
  dockets: number
  branches: number
}

const EMPTY_STATS: LegalImpactStats = { matters: 0, dockets: 0, branches: 0 }

type Props = {
  data?: {
    title?: string
    subtitle?: string
  }
  siteContext?: { tenantID?: string; locale?: string }
  /** Data dari fetch server (SSR). Saat kosong, view mengambil via REST untuk Live Preview. */
  stats?: LegalImpactStats
}

async function fetchCount(collection: string, tenantID: string, signal: AbortSignal): Promise<number> {
  const params = new URLSearchParams({
    limit: '0',
    depth: '0',
    'where[tenant][equals]': tenantID,
  })
  const res = await fetch(`/api/${collection}?${params.toString()}`, {
    credentials: 'include',
    signal,
  })
  if (!res.ok) return 0
  const json = (await res.json()) as { totalDocs?: number }
  return typeof json.totalDocs === 'number' ? json.totalDocs : 0
}

/**
 * Versi klien dari LegalImpactStatsBlock — tanpa getPayload/@payload-config.
 * Dipakai oleh registry Live Preview agar paket Payload tidak masuk client bundle.
 */
export default function LegalImpactStatsBlockView({ data, siteContext, stats: serverStats }: Props) {
  const title = data?.title || 'Dampak & Aktivitas'
  const subtitle = data?.subtitle || 'Ringkasan publik (tanpa data klien rahasia)'

  const [fetchedStats, setFetchedStats] = useState<LegalImpactStats>(EMPTY_STATS)
  const stats = serverStats ?? fetchedStats
  const key = useMemo(() => JSON.stringify({ tenant: siteContext?.tenantID }), [siteContext?.tenantID])

  useEffect(() => {
    if (serverStats) return
    if (!siteContext?.tenantID || typeof window === 'undefined') return

    let active = true
    const controller = new AbortController()
    const tenantID = siteContext.tenantID

    Promise.all([
      fetchCount('matters', tenantID, controller.signal),
      fetchCount('dockets', tenantID, controller.signal),
      fetchCount('branches', tenantID, controller.signal),
    ])
      .then(([matters, dockets, branches]) => {
        if (active) setFetchedStats({ matters, dockets, branches })
      })
      .catch(() => {
        // Biarkan angka nol bila fetch gagal/akses ditolak.
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [key, serverStats, siteContext?.tenantID])

  return (
    <section className="py-12 px-4 max-w-6xl mx-auto">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-semibold">{title}</h2>
        <p className="text-muted-foreground mt-2">{subtitle}</p>
      </div>
      <div className="grid gap-6 sm:grid-cols-3">
        <div className="rounded-lg border p-6 text-center">
          <div className="text-4xl font-bold">{stats.matters.toLocaleString('id-ID')}</div>
          <div className="text-sm text-muted-foreground mt-2">
            {translate(siteContext?.locale, 'webbuilder.legalImpact.matters')}
          </div>
        </div>
        <div className="rounded-lg border p-6 text-center">
          <div className="text-4xl font-bold">{stats.dockets.toLocaleString('id-ID')}</div>
          <div className="text-sm text-muted-foreground mt-2">
            {translate(siteContext?.locale, 'webbuilder.legalImpact.dockets')}
          </div>
        </div>
        <div className="rounded-lg border p-6 text-center">
          <div className="text-4xl font-bold">{stats.branches.toLocaleString('id-ID')}</div>
          <div className="text-sm text-muted-foreground mt-2">
            {translate(siteContext?.locale, 'webbuilder.legalImpact.branches')}
          </div>
        </div>
      </div>
    </section>
  )
}
