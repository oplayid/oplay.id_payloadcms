import type { Payload } from 'payload'

import { hasWhiteLabelFeature } from '@/lib/platform/entitlements'
import { getDefaultFromAddress, getDefaultFromName } from '@/lib/email'

export type EmailIdentity = {
  from: { address: string; name: string }
  replyTo?: string
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function isValidEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function relationID(value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'object' && 'id' in value) {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined ? null : String(id)
  }
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null
}

/**
 * Branding email tenant hanya dipakai bila entitlement mengizinkan dan
 * alamatnya valid. Job sistem boleh membaca tenant dengan overrideAccess.
 */
export function getTenantEmailIdentity(tenant: unknown): EmailIdentity | null {
  if (!tenant || !hasWhiteLabelFeature(tenant, 'customEmailBranding')) return null

  const whiteLabel = (tenant as Record<string, unknown>).whiteLabel as
    | Record<string, unknown>
    | undefined
  const email = whiteLabel?.email as Record<string, unknown> | undefined
  if (!email) return null

  const fromAddress = asText(email.fromAddress)
  const replyTo = asText(email.replyTo)
  const fromName = asText(email.fromName) || getDefaultFromName()

  return {
    from: {
      address: isValidEmail(fromAddress) ? fromAddress : getDefaultFromAddress(),
      name: fromName,
    },
    ...(isValidEmail(replyTo) ? { replyTo } : {}),
  }
}

export async function resolveTenantEmailIdentity(
  payload: Payload,
  tenantRef: unknown,
): Promise<EmailIdentity | null> {
  const id = relationID(tenantRef)
  if (!id) return null

  try {
    const tenant = await payload.findByID({
      collection: 'tenants' as never,
      id,
      depth: 0,
      overrideAccess: true,
    })
    return getTenantEmailIdentity(tenant)
  } catch {
    return null
  }
}
