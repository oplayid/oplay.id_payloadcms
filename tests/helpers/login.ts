import type { Page } from '@playwright/test'
import { expect } from '@playwright/test'

export interface LoginOptions {
  page: Page
  serverURL?: string
  user: {
    email: string
    password: string
  }
  /** Tujuan akhir yang diharapkan setelah login universal. */
  expectedPath?: string
  /** Path yang diminta lewat query `redirect` saat membuka /login. */
  redirectTo?: string
}

/**
 * Login lewat /login universal. Arahkan eksplisit ke /admin hanya untuk
 * superadmin; pengguna lain akan dibersihkan ke dashboard layanan.
 */
export async function login({
  page,
  serverURL = 'http://localhost:3000',
  user,
  expectedPath = '/dashboard',
  redirectTo = '/admin',
}: LoginOptions): Promise<void> {
  await page.goto(`${serverURL}/login?redirect=${encodeURIComponent(redirectTo)}`)

  await page.fill('#field-email', user.email)
  await page.fill('#field-password', user.password)
  await page.click('button[type="submit"]')

  await page.waitForURL((url) => url.pathname === expectedPath, { timeout: 60_000 })
  if (expectedPath === '/admin') {
    await expect(page.locator('span[title="Dashboard"]').first()).toBeVisible()
  }
}
