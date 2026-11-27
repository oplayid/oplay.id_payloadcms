export const IMPERSONATION_HEADER = 'x-oplay-impersonation'
export const IMPERSONATION_COOKIE = 'oplay-impersonation'

/**
 * Field sementara yang disuntikkan `afterRead` ke pengguna superadmin.
 * Tidak disimpan ke database; hanya dipakai helper RBAC untuk membatasi
 * layanan sesuai `scopes` sesi impersonasi.
 */
export const IMPERSONATION_SCOPES_KEY = '__oplayImpersonationScopes'

export function getImpersonationScopes(user: unknown): string[] | null {
  const value = (user as Record<string, unknown> | null)?.[IMPERSONATION_SCOPES_KEY]
  if (!Array.isArray(value)) return null
  return value.map(String)
}

export function impersonationAllowsModule(user: unknown, module: string): boolean {
  const scopes = getImpersonationScopes(user)
  if (!scopes) return true
  return scopes.includes('platform') || scopes.includes(module)
}

/**
 * Perubahan struktur platform (tenant, akun, keanggotaan, grant, aset shared)
 * hanya boleh dilakukan oleh superadmin yang tidak sedang memakai sesi
 * impersonasi terbatas. Scope layanan tidak boleh menjadi eskalasi control plane.
 */
export function impersonationAllowsControlPlane(user: unknown): boolean {
  const scopes = getImpersonationScopes(user)
  return scopes === null || scopes.includes('platform')
}

/**
 * Koleksi lintas-core yang bukan dokumen layanan biasa. Sesi impersonasi
 * terbatas hanya boleh membacanya dalam scope tenant, tidak mengubahnya.
 */
export const CONTROL_PLANE_SLUGS = new Set([
  'users',
  'tenants',
  'templates',
  'themes',
  'members',
  'branches',
  'media',
  'redirects',
])

export function isControlPlaneSlug(slug: string): boolean {
  return CONTROL_PLANE_SLUGS.has(slug)
}

type HeaderReader = {
  get?: (name: string) => string | null
  cookie?: string
}

/** Baca token impersonasi dari header atau cookie request Payload/Next. */
export function readImpersonationToken(headers?: HeaderReader | null): string | null {
  if (!headers) return null

  const header = headers.get?.(IMPERSONATION_HEADER)
  if (header) return String(header)

  const cookieHeader =
    headers.get?.('cookie') ?? (typeof headers.cookie === 'string' ? headers.cookie : null)
  if (!cookieHeader) return null

  const entry = String(cookieHeader)
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${IMPERSONATION_COOKIE}=`))
  if (!entry) return null

  const value = entry.slice(`${IMPERSONATION_COOKIE}=`.length)
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}
