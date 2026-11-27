import { expect, test } from '@playwright/test'

test.describe('Frontend', () => {
  test('renders the localized not-found page when no root page is published', async ({ page }) => {
    await page.goto('http://localhost:3000')

    await expect(page).toHaveTitle(/Halaman tidak ditemukan/)
    await expect(page.locator('h1').first()).toHaveText('Halaman tidak ditemukan')
    await expect(page.getByRole('link', { name: 'Kembali ke beranda' })).toBeVisible()
  })
})
