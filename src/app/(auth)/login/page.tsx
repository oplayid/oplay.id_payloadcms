import { safeRedirectPath } from '@/lib/authFlow'
import { getRequestBranding } from '@/lib/webbuilder/tenantBranding'

import LoginForm from './LoginForm'

type LoginPageProps = {
  searchParams: Promise<{
    redirect?: string | string[]
    error?: string | string[]
  }>
}

const SSO_ERROR_MESSAGES: Record<string, string> = {
  NoCode: 'SSO tidak mengembalikan kode otorisasi.',
  InvalidState: 'Sesi SSO tidak valid. Silakan coba lagi.',
  MissingVerifier: 'Sesi SSO tidak lengkap. Silakan coba lagi.',
  TokenExchangeFailed: 'Gagal bertukar token dengan penyedia identitas.',
  UserInfoFailed: 'Gagal membaca identitas dari penyedia identitas.',
  NoEmail: 'Penyedia identitas tidak mengembalikan alamat email.',
  SSOAccountExists:
    'Email ini sudah terdaftar dengan kata sandi lokal. Masuk dengan kata sandi atau hubungi administrator.',
  SSOFailed: 'Gagal masuk dengan SSO. Silakan coba lagi.',
  SSONotConfigured: 'SSO belum dikonfigurasi.',
  InvalidReturnHost: 'Domain asal tidak dikenal. Silakan buka halaman login dari domain tenant.',
  InvalidExchange: 'Sesi SSO tidak valid atau sudah dipakai. Silakan coba lagi.',
  AdminOnly: 'Panel admin hanya tersedia untuk superadmin.',
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams
  const redirectTo = safeRedirectPath(
    Array.isArray(params.redirect) ? params.redirect[0] : params.redirect,
  )
  const errorCode = Array.isArray(params.error) ? params.error[0] : params.error
  const initialError = errorCode
    ? (SSO_ERROR_MESSAGES[errorCode] ?? 'Gagal masuk dengan SSO. Silakan coba lagi.')
    : ''
  const { branding } = await getRequestBranding()

  return <LoginForm initialError={initialError} redirectTo={redirectTo} branding={branding} />
}
