import { cache } from 'react'
import { headers } from 'next/headers'
import { getPayload, type Where } from 'payload'
import config from '@payload-config'
import type { User } from '@/payload-types'
import { isSuperAdmin } from '@/access'
import { getServerURL, getProtocolForHost } from '@/lib/webbuilder/urls'
import { getTenantBasePath, getTenantPrimaryHost } from '@/lib/webbuilder/site'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'

export type TenantSwitcherOption = {
  id: string
  label: string
  origin: string
  basePath: string
  current?: boolean
}

type SwitcherUser = {
  id?: string | number
  role?: string
  /**session user dan Payload user punya bentuk relationship yang berbeda. */
  tenants?: unknown
}

/**
 * Daftar tenant yang boleh dipakai pengguna. Query memakai access control
 * Payload (`overrideAccess: false`) — bukan hanya isi JWT — agar perubahan
 * keanggotaan/tenant langsung terasa setelah token diperbarui.
 */
export const getTenantSwitcherOptions = cache(
  async (user: SwitcherUser | null | undefined): Promise<TenantSwitcherOption[]> => {
    if (!user) return []

    const payloadUser = user as unknown as User
    // Berpindah workspace adalah kewenangan root platform, bukan fitur tenant
    // atau portal klien. Superadmin control-plane tidak perlu menjadi anggota
    // tenant untuk melihat/menukar workspace.
    if (!isSuperAdmin(payloadUser)) return []

    const payload = await getPayload({ config })
    const where: Where = { status: { not_equals: 'suspended' } }

    const { docs } = await payload.find({
      collection: 'tenants',
      where,
      limit: 50,
      depth: 0,
      sort: 'name',
      overrideAccess: false,
      user: payloadUser,
    })

    const headersList = await headers()
    const resolved = await resolveTenantByHost(headersList.get('host'))
    const currentID = resolved?.tenant?.id

    return docs.map((tenant) => {
      const label =
        (tenant.branding?.brandName?.trim() || tenant.name || tenant.slug || 'Tenant') as string
      const host = getTenantPrimaryHost(tenant)
      const origin = host
        ? `${getProtocolForHost(host)}://${host}`
        : getServerURL().replace(/\/$/, '')
      const basePath = host ? '' : getTenantBasePath(tenant)

      return {
        id: String(tenant.id),
        label,
        origin,
        basePath,
        current: String(tenant.id) === String(currentID),
      }
    })
  },
)
