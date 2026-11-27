'use server'

import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

import {
  ADMIN_GATE_COOKIE,
  ADMIN_GATE_VALUE,
  authCookieOptions,
  getLoginDestination,
  LOGIN_GATE_COOKIE,
  LOGIN_GATE_VALUE,
  safeRedirectPath,
} from '@/lib/authFlow'
import { getPayloadClient, logoutUser } from '@/lib/legal/auth'

export type LoginState = {
  error: string
}

export async function loginAction(
  _prevState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')

  if (!email || !password) {
    return { error: 'Email atau kata sandi salah.' }
  }

  let token: string
  let role: string | undefined
  let destination: string

  try {
    const payload = await getPayloadClient()
    const result = await payload.login({
      collection: 'users',
      data: { email, password },
    })

    if (!result?.token) {
      return { error: 'Email atau kata sandi salah.' }
    }

    token = result.token
    role = (result.user as { role?: string } | undefined)?.role
    destination = getLoginDestination(role, safeRedirectPath(formData.get('redirect')))
  } catch {
    return { error: 'Email atau kata sandi salah.' }
  }

  const cookieStore = await cookies()
  cookieStore.set('payload-token', token, authCookieOptions())
  cookieStore.set(LOGIN_GATE_COOKIE, LOGIN_GATE_VALUE, authCookieOptions())
  if (role === 'superadmin') {
    cookieStore.set(ADMIN_GATE_COOKIE, ADMIN_GATE_VALUE, authCookieOptions())
  } else {
    cookieStore.delete(ADMIN_GATE_COOKIE)
  }

  // `redirect()` sengaja di luar try: Next melempar error kontrol untuk
  // navigasi, dan catch di bawah akan menelannya sebagai "login gagal".
  redirect(destination)
}

export async function logoutAction(): Promise<void> {
  await logoutUser()
  redirect('/login')
}
