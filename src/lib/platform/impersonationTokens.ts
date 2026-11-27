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
