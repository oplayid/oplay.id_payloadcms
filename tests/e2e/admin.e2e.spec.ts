import { test, expect, type Page } from '@playwright/test'

import { login } from '../helpers/login'
import {
  cleanupTestUsers,
  memberUser,
  seedTestUser,
  superadminUser,
} from '../helpers/seedUser'

const BASE_URL = 'http://localhost:3000'

test.describe('Admin Panel — superadmin only', () => {
  let superadminPage: Page
  let memberPage: Page

  test.beforeAll(async ({ browser }, testInfo) => {
    testInfo.setTimeout(180_000)
    await seedTestUser(superadminUser)
    await seedTestUser(memberUser)

    const superadminContext = await browser.newContext()
    superadminPage = await superadminContext.newPage()
    await login({ page: superadminPage, user: superadminUser, expectedPath: '/admin' })

    const memberContext = await browser.newContext()
    memberPage = await memberContext.newPage()
    await login({ page: memberPage, user: memberUser, expectedPath: '/dashboard' })
  })

  test.afterAll(async () => {
    await cleanupTestUsers()
  })

  test('superadmin can open the Payload backend', async () => {
    await superadminPage.goto(`${BASE_URL}/admin`)
    await expect(superadminPage).toHaveURL(`${BASE_URL}/admin`)
    await expect(superadminPage.locator('span[title="Dashboard"]').first()).toBeVisible()
  })

  test('superadmin can open collection list and create views', async () => {
    await superadminPage.goto(`${BASE_URL}/admin/collections/users`)
    await expect(superadminPage.locator('h1', { hasText: 'Users' }).first()).toBeVisible()

    await superadminPage.goto(`${BASE_URL}/admin/collections/users/create`)
    await expect(superadminPage.locator('input[name="email"]')).toBeVisible()
  })

  test('member cannot open the Payload backend', async () => {
    for (const path of [
      '/admin',
      '/admin/collections/users',
      '/admin/login',
      '/admin/manifest.json',
    ]) {
      await memberPage.goto(`${BASE_URL}${path}`)
      await expect(memberPage).toHaveURL(`${BASE_URL}/dashboard`)
      await expect(memberPage.locator('span[title="Dashboard"]')).toHaveCount(0)
    }
  })
})
