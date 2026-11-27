/**
 * Helper link undangan absolut.
 *
 * Dipakai panel "Bagikan Undangan" di admin dan hasil ekspor CSV impor tamu,
 * supaya keduanya memakai identitas publik tenant yang sama: custom domain
 * terverifikasi, subdomain default `<slug>.<domain platform>`, atau subpath.
 */

import { isRootTenant, normalizeCustomDomain } from './tenantIdentity'
import { getProtocolForHost } from './urls'

export type InvitationTenantInfo = {
  slug?: string | null
  type?: string | null
  isRootPlatform?: boolean | null
  customDomains?: Array<{
    domain?: string | null
    verified?: boolean | null
    isPrimary?: boolean | null
  }> | null
}

export type InvitationLinkBase = {
  origin: string
  basePath: string
}

/**
 * Menentukan origin + base path dari data tenant.
 *
 * - Custom domain terverifikasi diutamakan (primary bila ditandai).
 * - Tanpa custom domain: subdomain default tenant dipakai bila tersedia.
 * - Fallback terakhir: subpath `/<slug>` pada origin yang diberikan caller.
 */
export function resolveInvitationLinkBase(
  tenant: InvitationTenantInfo | null | undefined,
  fallbackOrigin = '',
): InvitationLinkBase {
  const domains = Array.isArray(tenant?.customDomains) ? tenant.customDomains : []
  const candidates = domains.filter(
    (entry) => entry?.domain && entry.verified === true,
  )
  const primary =
    candidates.find((entry) => entry.isPrimary)?.domain || candidates[0]?.domain || ''

  const host = primary ? normalizeCustomDomain(primary) : ''
  const protocol = host ? getProtocolForHost(host) : ''
  const origin = host ? `${protocol}://${host}` : fallbackOrigin
  const basePath = host || isRootTenant(tenant || {}) || !tenant?.slug ? '' : `/${tenant.slug}`

  return { origin, basePath }
}

export function buildAbsoluteInvitationLink(
  linkSlug: string | null | undefined,
  tenant: InvitationTenantInfo | null | undefined,
  fallbackOrigin = '',
): string {
  const slug = String(linkSlug || '').trim()
  if (!slug) return ''

  const { origin, basePath } = resolveInvitationLinkBase(tenant, fallbackOrigin)
  return `${origin}${basePath}/undangan/${slug}`
}

export function buildInvitationWhatsAppLink(link: string, phone: string | null | undefined): string {
  if (!link) return ''

  const digits = String(phone || '').replace(/[^\d]/g, '')
  const normalized = digits.startsWith('0') ? `62${digits.slice(1)}` : digits
  const text = `Berikut link undangan kami: ${link}`

  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
}
