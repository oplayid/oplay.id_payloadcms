/**
 * Satu sumber kebenaran untuk konfigurasi client SSO/Pocket ID.
 *
 * `NEXT_PUBLIC_OIDC_CLIENT_ID` dan `OIDC_CLIENT_ID` keduanya didukung karena
 * deploy lama memakai nama pertama, sedangkan bootstrap dan sebagian script
 * memakai nama kedua. Memisahkan sumber bisa membuat akun bootstrap terkunci.
 */
export function getOIDCClientID(): string {
  const nextPublic = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID?.trim() ?? ''
  if (nextPublic) return nextPublic
  return process.env.OIDC_CLIENT_ID?.trim() ?? ''
}

export type SSOAdoptionInput = {
  ssoManaged?: boolean | null
  role?: unknown
  emailVerified?: boolean
  adoptExisting?: boolean
  adoptPrivileged?: boolean
}

export type SSOAdoptionDecision =
  | { allowed: true }
  | { allowed: false; reason: 'disabled' | 'unverified' | 'privileged' }

/**
 * Adopsi akun lokal harus eksplisit, email terverifikasi, dan tidak boleh
 * mengambil alih akun pengelola platform tanpa opt-in terpisah.
 */
export function evaluateSSOAdoption(input: SSOAdoptionInput): SSOAdoptionDecision {
  if (input.ssoManaged) return { allowed: true }
  if (!input.adoptExisting) return { allowed: false, reason: 'disabled' }
  if (!input.emailVerified) return { allowed: false, reason: 'unverified' }
  if (input.role === 'superadmin' && !input.adoptPrivileged) {
    return { allowed: false, reason: 'privileged' }
  }
  return { allowed: true }
}
