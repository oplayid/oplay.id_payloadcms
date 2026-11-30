import type { LegalOrganizationType } from '@/access/legal/roles'

/**
 * Klasifikasi tenant untuk aplikasi SaaS white-label.
 *
 * `workspaceCategory` tetap menjadi satu-satunya data yang disimpan. Nilainya
 * sengaja kompatibel dengan data lama (`law-firm`, `obh-nonprofit`,
 * `umkm-catalog`, `company-profile`) dan tetap memakai `platform` untuk tenant
 * pertama milik penyedia SaaS (dogfooding). Labelnya diperbarui ke SaaS tanpa
 * mengubah nilai tersimpan di database.
 */
export const TENANT_ENTITY_GROUPS = ['platform', 'legal-entity', 'business-entity'] as const
export type TenantEntityGroup = (typeof TENANT_ENTITY_GROUPS)[number]

export const TENANT_ENTITY_GROUP_LABELS: Record<TenantEntityGroup, string> = {
  platform: 'Penyedia SaaS / internal',
  'legal-entity': 'Badan hukum',
  'business-entity': 'Badan usaha',
}

type TenantCategoryValue =
  | 'platform'
  | 'law-firm'
  | 'obh-nonprofit'
  | 'umkm-catalog'
  | 'company-profile'

type TenantCategoryMeta = {
  value: TenantCategoryValue
  label: string
  entityGroup: TenantEntityGroup
  legalOrganizationType?: LegalOrganizationType
}

export const TENANT_CATEGORIES = [
  {
    value: 'platform',
    label: 'Penyedia SaaS / internal (dogfooding)',
    entityGroup: 'platform',
  },
  {
    value: 'law-firm',
    label: 'Badan hukum — Firma Hukum',
    entityGroup: 'legal-entity',
    legalOrganizationType: 'lawfirm',
  },
  {
    value: 'obh-nonprofit',
    label: 'Badan hukum — LBH/OBH',
    entityGroup: 'legal-entity',
    legalOrganizationType: 'legal-aid',
  },
  {
    value: 'umkm-catalog',
    label: 'Badan usaha — UMKM',
    entityGroup: 'business-entity',
  },
  {
    value: 'company-profile',
    label: 'Badan usaha — CV/PT/Perusahaan',
    entityGroup: 'business-entity',
  },
] as const satisfies readonly TenantCategoryMeta[]

export type TenantCategory = (typeof TENANT_CATEGORIES)[number]['value']

export function tenantCategoryMeta(value: unknown): TenantCategoryMeta | null {
  if (typeof value !== 'string') return null
  return (
    (TENANT_CATEGORIES as readonly TenantCategoryMeta[]).find((entry) => entry.value === value) ??
    null
  )
}

/** Kelompok entitas turunan; ditampilkan sebagai field virtual di Payload. */
export function tenantEntityGroupFor(value: unknown): TenantEntityGroup | null {
  return tenantCategoryMeta(value)?.entityGroup ?? null
}

/** Pasangan legalOrganizationType yang disjointukan oleh kategori tenant. */
export function legalOrganizationTypeForTenantCategory(
  value: unknown,
): LegalOrganizationType | null {
  return tenantCategoryMeta(value)?.legalOrganizationType ?? null
}
