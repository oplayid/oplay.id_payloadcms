export const WHITE_LABEL_FEATURES = [
  'customDomain',
  'hidePlatformCredit',
  'customCode',
  'customEmailBranding',
] as const

export type WhiteLabelFeature = (typeof WHITE_LABEL_FEATURES)[number]

export const DEFAULT_ENTITLEMENTS = {
  maxUsers: 0,
  maxBranches: 0,
  maxStorageMB: 0,
  mcpEnabled: true,
  whiteLabelFeatures: {
    customDomain: true,
    hidePlatformCredit: true,
    customCode: true,
    customEmailBranding: true,
  },
} as const

/**
 * Data lama belum punya group `entitlements`. Seluruh fitur dianggap diizinkan
 * agar migrasi tidak memutus tenant yang sudah berjalan; superadmin bisa
 * membatasi salah satunya lewat field entitlements.
 */
export function hasWhiteLabelFeature(tenant: unknown, feature: WhiteLabelFeature): boolean {
  const value = (tenant as Record<string, unknown> | null)?.entitlements as
    | Record<string, unknown>
    | undefined
  const features = value?.whiteLabelFeatures as Record<string, unknown> | undefined
  return features?.[feature] !== false
}

export function getTenantLimit(tenant: unknown, key: 'maxUsers' | 'maxBranches' | 'maxStorageMB'): number {
  const entitlements = (tenant as Record<string, unknown> | null)?.entitlements as
    | Record<string, unknown>
    | undefined
  const raw = entitlements?.[key]
  const value = typeof raw === 'number' ? raw : Number(raw)
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function isMcpEnabledForTenant(tenant: unknown): boolean {
  const entitlements = (tenant as Record<string, unknown> | null)?.entitlements as
    | Record<string, unknown>
    | undefined
  return entitlements?.mcpEnabled !== false
}
