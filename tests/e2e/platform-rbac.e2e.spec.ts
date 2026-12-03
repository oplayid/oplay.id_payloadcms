import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'

import { login } from '../helpers/login'
import {
  cleanupRbacFixtures,
  seedRbacFixtures,
  type RbacFixtures,
} from '../helpers/seedRbacFixtures'

test.describe.configure({ mode: 'serial' })

const IMPERSONATION_COOKIE = 'oplay-impersonation'
const IMPERSONATION_HEADER = 'x-oplay-impersonation'
const TENANT_COOKIE = 'payload-tenant'

// Payload memvalidasi cookie auth dengan CSRF allowlist. APIRequestContext
// Playwright tidak mengirim Sec-Fetch-Site seperti browser navigation, jadi
// kirim Origin yang sama dengan baseURL saat memanggil endpoint lewat request.
const API_HEADERS = { Origin: process.env.SERVER_URL || 'http://localhost:3000' }

let fixtures: RbacFixtures
let superadminContext: BrowserContext
let superadminPage: Page
let superadminOwnerPage: Page
let legalOnlyPage: Page
let branchManagerPage: Page
let memberPage: Page
const sessionIDs: string[] = []

function nav(page: Page): Locator {
  return page.locator('nav[aria-label="Navigasi ruang kerja"]')
}

async function groupLabels(page: Page): Promise<string[]> {
  return nav(page).locator('p').allTextContents()
}

async function optionValues(locator: Locator): Promise<string[]> {
  return locator.locator('option').evaluateAll((options) =>
    options.map((option) => (option as HTMLOptionElement).value),
  )
}

/**
 * Next 16 dapat mengirim shell 200 lebih dulu untuk halaman notFound(),
 * jadi status HTTP saja tidak cukup. Periksa halaman 404 yang benar-benar tampil.
 */
async function expectNotFound(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: '404', exact: true })).toBeVisible()
}

function relationID(value: unknown): string {
  if (value && typeof value === 'object' && 'id' in value) {
    return String((value as { id?: unknown }).id ?? '')
  }
  return value === null || value === undefined ? '' : String(value)
}

function selectForLabel(row: Locator, label: string): Locator {
  return row.locator('label').filter({ hasText: label }).locator('select').first()
}

async function createPageWithHeroBlock(page: Page, slug: string): Promise<void> {
  await page.goto('/dashboard/collections/pages/new')
  await page.locator('#field-title').fill(`Halaman ${slug}`)
  await page.locator('#field-slug').fill(slug)

  const blockSelect = page.getByRole('combobox', { name: 'Pilih jenis blok' })
  await blockSelect.selectOption('HeroBanner')
  await page.getByRole('button', { name: 'Tambah blok' }).click()

  await expect(page.locator('#field-block-0-title')).toBeVisible()
  await page.locator('#field-block-0-title').fill(`Hero ${slug}`)

  await page.getByRole('button', { name: 'Simpan' }).click()
  await expect(page.locator('div[aria-live="polite"]')).toContainText(
    /data berhasil dibuat/i,
  )
}

async function startImpersonation(data: Record<string, unknown>) {
  const response = await superadminPage.request.post('/api/platform/impersonation', {
    data,
    headers: API_HEADERS,
  })
  expect(response.status()).toBe(200)
  const body = (await response.json()) as {
    session: { id: string | number; scopes: string[]; status: string; expiresAt: string }
  }
  expect(body).not.toHaveProperty('token')
  sessionIDs.push(String(body.session.id))
  const cookies = await superadminContext.cookies()
  const token = cookies.find((cookie) => cookie.name === IMPERSONATION_COOKIE)?.value ?? ''
  expect(token).not.toBe('')
  return { response, body, token }
}

test.beforeAll(async ({ browser }, testInfo) => {
  testInfo.setTimeout(180_000)
  fixtures = await seedRbacFixtures()

  superadminContext = await browser.newContext()
  superadminPage = await superadminContext.newPage()
  await login({
    page: superadminPage,
    user: fixtures.superadminUser,
    expectedPath: '/admin',
  })

  const ownerContext = await browser.newContext()
  superadminOwnerPage = await ownerContext.newPage()
  await login({
    page: superadminOwnerPage,
    user: fixtures.superadminOwnerUser,
    expectedPath: '/admin',
  })

  const legalContext = await browser.newContext()
  legalOnlyPage = await legalContext.newPage()
  await login({
    page: legalOnlyPage,
    user: fixtures.legalOnlyUser,
    expectedPath: '/dashboard',
  })

  const branchContext = await browser.newContext()
  branchManagerPage = await branchContext.newPage()
  await login({
    page: branchManagerPage,
    user: fixtures.branchManagerUser,
    expectedPath: '/dashboard',
  })

  const memberContext = await browser.newContext()
  memberPage = await memberContext.newPage()
  await login({
    page: memberPage,
    user: fixtures.plainMemberUser,
    expectedPath: '/dashboard',
  })
})

test.afterAll(async () => {
  if (fixtures && sessionIDs.length > 0) {
    await fixtures.payload
      .delete({
        collection: 'impersonation-sessions',
        where: { id: { in: sessionIDs } },
        overrideAccess: true,
      })
      .catch(() => undefined)
  }
  await cleanupRbacFixtures()
  for (const context of [
    superadminContext,
    superadminPage?.context(),
    superadminOwnerPage?.context(),
    legalOnlyPage?.context(),
    branchManagerPage?.context(),
    memberPage?.context(),
  ]) {
    if (context) await context.close().catch(() => undefined)
  }
})

test('superadmin tanpa keanggotaan hanya melihat control plane', async () => {
  await superadminPage.goto('/dashboard')

  const labels = await groupLabels(superadminPage)
  expect(labels).toEqual(expect.arrayContaining(['Platform', 'Pengaturan']))
  expect(labels).not.toContain('Web Builder')
  expect(labels).not.toContain('Legal Management')
  expect(labels).not.toContain('E-Commerce Katalog')

  await expect(nav(superadminPage).locator('a[href="/dashboard/collections/tenants"]')).toBeVisible()
  await expect(nav(superadminPage).locator('a[href="/dashboard/platform/impersonation"]')).toBeVisible()
  await expect(nav(superadminPage).locator('a[href="/dashboard/collections/pages"]')).toHaveCount(0)
  await expect(nav(superadminPage).locator('a[href="/dashboard/collections/matters"]')).toHaveCount(0)
  await expect(nav(superadminPage).locator('a[href="/dashboard/collections/products"]')).toHaveCount(0)

  for (const slug of ['pages', 'matters', 'products']) {
    await superadminPage.goto(`/dashboard/collections/${slug}`)
    await expectNotFound(superadminPage)
  }
})

test('superadmin dengan keanggotaan owner mengikuti modul tenant', async () => {
  await superadminOwnerPage.goto('/dashboard')

  const labels = await groupLabels(superadminOwnerPage)
  expect(labels).toEqual(
    expect.arrayContaining([
      'Platform',
      'Web Builder',
      'Legal Management',
      'E-Commerce Katalog',
    ]),
  )
  await expect(
    nav(superadminOwnerPage).locator('a[href="/dashboard/collections/matters"]'),
  ).toBeVisible()
  await expect(
    nav(superadminOwnerPage).locator('a[href="/dashboard/collections/products"]'),
  ).toBeVisible()
})

test('anggota legal-only tidak melihat modul dan rute layanan lain', async () => {
  await legalOnlyPage.goto('/dashboard')

  const labels = await groupLabels(legalOnlyPage)
  expect(labels).toContain('Legal Management')
  expect(labels).not.toContain('Web Builder')
  expect(labels).not.toContain('E-Commerce Katalog')
  expect(labels).not.toContain('Platform')

  await expect(nav(legalOnlyPage).locator('a[href="/dashboard/collections/matters"]')).toBeVisible()
  await expect(nav(legalOnlyPage).locator('a[href="/dashboard/collections/dockets"]')).toBeVisible()
  await expect(nav(legalOnlyPage).locator('a[href="/dashboard/collections/pages"]')).toHaveCount(0)
  await expect(nav(legalOnlyPage).locator('a[href="/dashboard/collections/products"]')).toHaveCount(0)

  expect((await legalOnlyPage.goto('/dashboard/collections/matters'))?.status()).toBe(200)
  await legalOnlyPage.goto('/dashboard/collections/pages')
  await expectNotFound(legalOnlyPage)
  await legalOnlyPage.goto('/dashboard/collections/products')
  await expectNotFound(legalOnlyPage)
})

test('manager cabang hanya dapat memilih role dan scope di cabangnya', async () => {
  await branchManagerPage.goto('/dashboard')
  await expect(
    nav(branchManagerPage).locator('a[href="/dashboard/collections/users"]'),
  ).toBeVisible()
  await expect(branchManagerPage.locator('select[aria-label="Pilih cabang"]')).toHaveValue(
    fixtures.branchID,
  )

  await branchManagerPage.goto(
    `/dashboard/collections/users/${fixtures.targetUserID}/edit`,
  )

  const membership = branchManagerPage.locator('div.space-y-3.rounded-lg').first()
  await expect(membership).toBeVisible()

  expect(await optionValues(selectForLabel(membership, 'Role tenant'))).toEqual(['member'])

  const legalCard = membership.locator('div.space-y-2.rounded-md').filter({
    hasText: 'Legal Management',
  })
  const legalRole = selectForLabel(legalCard, 'Role')
  expect(await optionValues(legalRole)).toEqual([
    'none',
    'senior_associate',
    'associate',
    'paralegal',
    'finance',
    'viewer',
    'internship',
  ])

  await legalRole.selectOption('senior_associate')
  expect(await optionValues(selectForLabel(legalCard, 'Scope'))).toEqual(['branch'])
  await selectForLabel(legalCard, 'Cabang akses').selectOption(fixtures.branchID)

  await branchManagerPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(branchManagerPage.locator('div[aria-live="polite"]')).toContainText(
    /perubahan tersimpan/i,
  )

  const updated = (await fixtures.payload.findByID({
    collection: 'users',
    id: fixtures.targetUserID,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
  const rows = Array.isArray(updated.tenants) ? updated.tenants : []
  const row = rows.find(
    (entry) => relationID((entry as Record<string, unknown>).tenant) === fixtures.tenantIDs.branch,
  ) as Record<string, unknown> | undefined

  expect(row?.legalServiceRole).toBe('senior_associate')
  expect(row?.legalServiceScope).toBe('branch')
  expect(relationID(row?.legalServiceBranch)).toBe(fixtures.branchID)

  await branchManagerPage.goto('/dashboard/collections/tenants')
  await expectNotFound(branchManagerPage)
})

test('owner tenant dapat menyusun blok lewat dashboard', async () => {
  await superadminOwnerPage.goto('/dashboard/collections/pages/new')
  const blockSelect = superadminOwnerPage.getByRole('combobox', { name: 'Pilih jenis blok' })
  await expect(blockSelect).toBeVisible()
  await expect(blockSelect.locator('option')).not.toHaveCount(0)
  expect(await optionValues(blockSelect)).toContain('AdvancedHTML')

  await createPageWithHeroBlock(superadminOwnerPage, 'halaman-blok-owner-e2e')

  const result = await fixtures.payload.find({
    collection: 'pages',
    locale: 'id',
    depth: 0,
    limit: 10,
    overrideAccess: true,
    where: { slug: { equals: 'halaman-blok-owner-e2e' } },
  })
  const blocks = (result.docs[0] as unknown as { canvasBlocks?: unknown[] })?.canvasBlocks ?? []
  expect(blocks).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        blockType: 'HeroBanner',
        title: 'Hero halaman-blok-owner-e2e',
      }),
    ]),
  )
})

test('manager cabang dapat menyusun blok tanpa opsi AdvancedHTML', async () => {
  await branchManagerPage.goto('/dashboard/collections/pages/new')
  const blockSelect = branchManagerPage.getByRole('combobox', { name: 'Pilih jenis blok' })
  await expect(blockSelect).toBeVisible()
  await expect(blockSelect.locator('option')).not.toHaveCount(0)
  expect(await optionValues(blockSelect)).not.toContain('AdvancedHTML')

  await createPageWithHeroBlock(branchManagerPage, 'halaman-blok-cabang-e2e')

  const result = await fixtures.payload.find({
    collection: 'pages',
    locale: 'id',
    depth: 0,
    limit: 10,
    overrideAccess: true,
    where: { slug: { equals: 'halaman-blok-cabang-e2e' } },
  })
  const page = result.docs[0] as unknown as {
    branch?: unknown
    canvasBlocks?: unknown[]
  }
  expect(relationID(page.branch)).toBe(fixtures.branchID)
  expect(page.canvasBlocks ?? []).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        blockType: 'HeroBanner',
        title: 'Hero halaman-blok-cabang-e2e',
      }),
    ]),
  )
})

test('owner tenant dapat mengisi field array lewat editor baris', async () => {
  await superadminOwnerPage.goto('/dashboard/collections/products/new')
  await superadminOwnerPage.locator('#field-name').fill('Produk Varian E2E')
  await superadminOwnerPage.locator('#field-slug').fill('rbac-variant-product-e2e')

  const addRow = superadminOwnerPage.getByRole('button', { name: 'Tambah data' })
  await expect(addRow).toBeVisible()
  await addRow.click()
  await expect(superadminOwnerPage.locator('#field-row-0-name')).toBeVisible()
  await superadminOwnerPage.locator('#field-row-0-name').fill('Ukuran')
  await superadminOwnerPage.locator('#field-row-0-value').fill('L')
  await superadminOwnerPage.locator('#field-row-0-priceDelta').fill('2500')

  await superadminOwnerPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(superadminOwnerPage.locator('div[aria-live="polite"]')).toContainText(
    /data berhasil dibuat/i,
  )

  const result = await fixtures.payload.find({
    collection: 'products',
    depth: 0,
    limit: 10,
    overrideAccess: true,
    where: { slug: { equals: 'rbac-variant-product-e2e' } },
  })
  expect((result.docs[0] as unknown as { variants?: unknown[] })?.variants ?? []).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ name: 'Ukuran', value: 'L', priceDelta: 2500 }),
    ]),
  )
})

test('field yang tersembunyi dalam tab Payload tampil di dashboard', async () => {
  await superadminOwnerPage.goto('/dashboard/collections/members/new')

  await expect(superadminOwnerPage.locator('#field-name')).toBeVisible()
  await expect(superadminOwnerPage.locator('#field-bio')).toBeVisible()
  await expect(superadminOwnerPage.getByText('Tautan Sosial / Profesional')).toBeVisible()
  await expect(
    superadminOwnerPage.getByRole('button', { name: 'Tambah data' }).first(),
  ).toBeVisible()
})

test('editor rich text WYSIWYG menyimpan konten Lexical', async () => {
  await superadminOwnerPage.goto('/dashboard/collections/members/new')
  await superadminOwnerPage.locator('#field-name').fill('Anggota Rich Text E2E')
  await superadminOwnerPage.locator('#field-slug').fill('anggota-richtext-e2e')

  const editor = superadminOwnerPage.locator('#field-bio[contenteditable="true"]')
  await expect(editor).toBeVisible()
  await editor.fill('Biografi WYSIWYG E2E')

  await superadminOwnerPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(superadminOwnerPage.locator('div[aria-live="polite"]')).toContainText(
    /data berhasil dibuat/i,
  )

  const result = await fixtures.payload.find({
    collection: 'members',
    depth: 0,
    limit: 10,
    overrideAccess: true,
    where: { slug: { equals: 'anggota-richtext-e2e' } },
  })
  const bio = (result.docs[0] as unknown as { bio?: unknown })?.bio
  expect(JSON.stringify(bio ?? {})).toContain('Biografi WYSIWYG E2E')
})

test('template tema mengisi JSON dan validasi schema berjalan', async () => {
  await superadminPage.goto('/dashboard/collections/themes/new')
  await superadminPage.locator('#field-name').fill('Tema Template E2E')
  await superadminPage.locator('#field-slug').fill('tema-template-e2e')
  await superadminPage.getByRole('button', { name: 'Gunakan template tema' }).click()

  const themeJSON = await superadminPage.locator('#field-themeData').inputValue()
  expect(themeJSON).toContain('"colors"')
  expect(themeJSON).toContain('"fonts"')
  expect(themeJSON).toContain('"effects"')

  await superadminPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(superadminPage.locator('div[aria-live="polite"]')).toContainText(
    /data berhasil dibuat/i,
  )

  const result = await fixtures.payload.find({
    collection: 'themes',
    depth: 0,
    limit: 10,
    overrideAccess: true,
    where: { slug: { equals: 'tema-template-e2e' } },
  })
  const theme = result.docs[0] as unknown as {
    id: string
    themeData?: { colors?: { bg?: string } }
  }
  expect(theme?.themeData?.colors?.bg).toBe('#ffffff')

  await superadminPage.goto(`/dashboard/collections/themes/${theme.id}/edit`)
  await superadminPage.locator('#field-themeData').fill('{"colors":{}}')
  await superadminPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(superadminPage.locator('div[aria-live="polite"]')).toContainText(
    /objek "fonts"/i,
  )
})

test('kategori organisasi legal dipilih sebelum role legal dapat ditetapkan', async () => {
  await superadminPage.goto(`/dashboard/collections/tenants/${fixtures.tenantIDs.gating}/edit`)

  await expect(superadminPage.locator('#field-legalOrganizationType')).toBeVisible()
  const modulePanel = superadminPage
    .locator('div.space-y-2')
    .filter({ has: superadminPage.getByText('Modul Aktif', { exact: true }) })
    .first()
  await modulePanel.getByRole('button', { name: 'Legal Management' }).click()

  await superadminPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(superadminPage.locator('div[aria-live="polite"]')).toContainText(
    'Pilih kategori organisasi hukum (Firma Hukum atau LBH/OBH) sebelum mengaktifkan modul Legal Management.',
  )

  await superadminPage.locator('#field-legalOrganizationType').selectOption('lawfirm')
  await superadminPage.getByRole('button', { name: 'Simpan' }).click()
  await expect(superadminPage.locator('div[aria-live="polite"]')).toContainText(
    /perubahan tersimpan/i,
  )

  const tenant = (await fixtures.payload.findByID({
    collection: 'tenants',
    id: fixtures.tenantIDs.gating,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
  expect(tenant.enabledModules).toContain('legal-cases')
  expect(tenant.legalOrganizationType).toBe('lawfirm')

  await superadminPage.goto('/dashboard/collections/users/new')
  await superadminPage.getByRole('button', { name: 'Tambah keanggotaan' }).click()
  const membership = superadminPage.locator('div.space-y-3.rounded-lg').first()
  await selectForLabel(membership, 'Tenant').selectOption(fixtures.tenantIDs.gating)
  await selectForLabel(membership, 'Role tenant').selectOption('member')

  const legalRole = selectForLabel(
    membership.locator('div.space-y-2.rounded-md').filter({ hasText: 'Legal Management' }),
    'Role',
  )
  const lawfirmRoles = await optionValues(legalRole)
  expect(lawfirmRoles).toContain('senior_associate')
  expect(lawfirmRoles).not.toContain('pengacara_publik')
  expect(lawfirmRoles).not.toContain('managing_partner')
  expect(lawfirmRoles).not.toContain('direktur')

  await selectForLabel(membership, 'Tenant').selectOption(fixtures.tenantIDs.legalAid)
  const legalAidRoles = await optionValues(legalRole)
  expect(legalAidRoles).toContain('pengacara_publik')
  expect(legalAidRoles).toContain('bendahara')
  expect(legalAidRoles).not.toContain('senior_associate')
  expect(legalAidRoles).not.toContain('managing_partner')
  expect(legalAidRoles).not.toContain('direktur')
})

test('REST katalog anonim hanya menampilkan produk yang ditandai publik', async ({ request }) => {
  // Pembaca anonim tidak boleh memilih tenant lewat `payload-tenant`; host
  // adalah satu-satunya sumber kebenaran untuk konten publik.
  const serverURL = new URL(process.env.SERVER_URL || 'http://localhost:3000')
  const tenant = (await fixtures.payload.findByID({
    collection: 'tenants',
    id: fixtures.tenantIDs.all,
    depth: 0,
    overrideAccess: true,
  })) as unknown as { slug?: string }
  const tenantHost = `${tenant.slug}.${serverURL.hostname}${
    serverURL.port ? `:${serverURL.port}` : ''
  }`
  const response = await request.get('/api/products?limit=20&depth=0', {
    headers: { ...API_HEADERS, Host: tenantHost },
  })
  expect(response.status()).toBe(200)

  const body = (await response.json()) as {
    docs?: Array<{ slug?: string; showOnWebsite?: boolean }>
  }
  const slugs = (body.docs ?? []).map((doc) => String(doc.slug ?? ''))
  expect(slugs).toContain('rbac-public-product-e2e')
  expect(slugs).not.toContain('rbac-hidden-product-e2e')
  expect(body.docs?.every((doc) => doc.showOnWebsite === true)).toBe(true)
})

test('impersonation hanya untuk superadmin dan memvalidasi input', async () => {
  for (const method of ['get', 'post', 'delete'] as const) {
    const response = await memberPage.request[method]('/api/platform/impersonation', {
      data: method === 'post' ? { tenant: fixtures.tenantIDs.all, reason: 'e2e' } : undefined,
      headers: API_HEADERS,
    })
    expect(response.status()).toBe(403)
    expect(await response.json()).toEqual({ error: 'Akses hanya untuk superadmin.' })
  }

  const cases: Array<{ body: Record<string, unknown>; error: string }> = [
    { body: {}, error: 'Tenant tujuan wajib dipilih.' },
    {
      body: { tenant: fixtures.tenantIDs.all, reason: '   ' },
      error: 'Alasan impersonasi wajib diisi.',
    },
    {
      body: { tenant: fixtures.tenantIDs.all, reason: 'e2e', lifetimeMinutes: 1441 },
      error: 'Durasi impersonasi maksimal 24 jam.',
    },
  ]

  for (const item of cases) {
    const response = await superadminPage.request.post('/api/platform/impersonation', {
      data: item.body,
      headers: API_HEADERS,
    })
    expect(response.status()).toBe(400)
    expect(await response.json()).toEqual({ error: item.error })
  }

  const unknownTenant = await superadminPage.request.post('/api/platform/impersonation', {
    data: { tenant: 'nonexistent-id', reason: 'E2E tenant tidak ada' },
    headers: API_HEADERS,
  })
  expect(unknownTenant.status()).toBe(400)

  const { body } = await startImpersonation({
    tenant: fixtures.tenantIDs.all,
    reason: 'E2E scope tidak dikenal',
    scopes: ['bogus'],
  })
  expect(body.session.scopes).toEqual(['platform'])
})

test('sesi impersonasi mengikuti scope, diverifikasi, dan dicabut', async () => {
  const { response, body, token } = await startImpersonation({
    tenant: fixtures.tenantIDs.all,
    reason: 'E2E dukungan legal',
    scopes: ['legal-cases'],
    lifetimeMinutes: 5,
  })

  expect(body.session).toMatchObject({
    tenant: fixtures.tenantIDs.all,
    status: 'active',
    scopes: ['legal-cases'],
    reason: 'E2E dukungan legal',
  })
  expect(new Date(body.session.expiresAt).getTime()).toBeGreaterThan(Date.now())

  const setCookie = response.headers()['set-cookie'] ?? ''
  expect(setCookie).toContain(`${IMPERSONATION_COOKIE}=`)
  expect(setCookie).toContain('HttpOnly')
  expect(setCookie.toLowerCase()).toContain('samesite=lax')
  expect(setCookie).toContain('Path=/')
  expect(setCookie).toContain('Max-Age=300')
  expect(setCookie).toContain(`${TENANT_COOKIE}=${fixtures.tenantIDs.all}`)

  const cookies = await superadminContext.cookies()
  expect(cookies.find((cookie) => cookie.name === IMPERSONATION_COOKIE)?.value).toBe(token)
  expect(cookies.find((cookie) => cookie.name === IMPERSONATION_COOKIE)?.httpOnly).toBe(true)
  expect(cookies.find((cookie) => cookie.name === TENANT_COOKIE)?.value).toBe(
    fixtures.tenantIDs.all,
  )

  const viaCookie = await superadminPage.request.get('/api/platform/impersonation', {
    headers: API_HEADERS,
  })
  expect(await viaCookie.json()).toMatchObject({ session: { id: body.session.id } })

  const invalidHeader = await superadminPage.request.get('/api/platform/impersonation', {
    headers: { ...API_HEADERS, [IMPERSONATION_HEADER]: 'invalid-token' },
  })
  expect(await invalidHeader.json()).toEqual({ session: null })

  await superadminContext.addCookies([
    {
      domain: 'localhost',
      path: '/',
      name: IMPERSONATION_COOKIE,
      value: 'invalid-cookie',
    },
  ])
  const headerWins = await superadminPage.request.get('/api/platform/impersonation', {
    headers: { ...API_HEADERS, [IMPERSONATION_HEADER]: token },
  })
  expect(await headerWins.json()).toMatchObject({ session: { id: body.session.id } })

  // Kembali ke cookie yang valid sebelum memeriksa navigasi dashboard: cookie
  // invalid di atas hanya dipakai untuk membuktikan prioritas header.
  await superadminContext.addCookies([
    {
      domain: 'localhost',
      path: '/',
      name: IMPERSONATION_COOKIE,
      value: token,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])

  await superadminPage.goto('/dashboard')
  const legalLabels = await groupLabels(superadminPage)
  expect(legalLabels).toContain('Legal Management')
  expect(legalLabels).not.toContain('Web Builder')
  expect(legalLabels).not.toContain('E-Commerce Katalog')
  await expect(
    nav(superadminPage).locator('a[href="/dashboard/collections/matters"]'),
  ).toBeVisible()

  // Sesi terbatas tidak boleh menerbitkan sesi platform baru (eskalasi scope).
  const escalation = await superadminPage.request.post('/api/platform/impersonation', {
    data: {
      tenant: fixtures.tenantIDs.all,
      reason: 'E2E eskalasi scope',
      scopes: ['platform'],
    },
    headers: API_HEADERS,
  })
  expect(escalation.status()).toBe(403)

  // Scope layanan tidak boleh menulis aset/struktur control plane lewat REST.
  for (const slug of ['redirects', 'members', 'branches', 'media']) {
    const write = await superadminPage.request.delete(`/api/${slug}/scope-escalation`, {
      headers: API_HEADERS,
    })
    expect(write.status(), `${slug} write`).toBe(403)
  }

  // Pembacaan shared tetap dibatasi tenant impersonasi, bukan lintas tenant.
  const crossTenant = await superadminPage.request.get(
    `/api/branches?where[tenant][equals]=${fixtures.tenantIDs.branch}&limit=10&depth=0`,
    { headers: API_HEADERS },
  )
  expect(crossTenant.status()).toBe(200)
  expect((await crossTenant.json()).docs).toHaveLength(0)

  // Cabut sesi terbatas, lalu mulai sesi platform dari identitas superadmin asli.
  const scopedRevoke = await superadminPage.request.delete('/api/platform/impersonation', {
    headers: API_HEADERS,
  })
  expect(scopedRevoke.status()).toBe(200)

  const platform = await startImpersonation({
    tenant: fixtures.tenantIDs.all,
    reason: 'E2E platform scope',
    scopes: ['platform'],
  })
  await superadminPage.goto('/dashboard')
  const platformLabels = await groupLabels(superadminPage)
  expect(platformLabels).toEqual(
    expect.arrayContaining([
      'Platform',
      'Web Builder',
      'Legal Management',
      'E-Commerce Katalog',
    ]),
  )

  const revoked = await superadminPage.request.delete('/api/platform/impersonation', {
    headers: API_HEADERS,
  })
  expect(revoked.status()).toBe(200)
  expect(await revoked.json()).toEqual({ revoked: true })

  const cookiesAfter = await superadminContext.cookies()
  expect(cookiesAfter.find((cookie) => cookie.name === IMPERSONATION_COOKIE)).toBeUndefined()
  expect(cookiesAfter.find((cookie) => cookie.name === TENANT_COOKIE)).toBeUndefined()
  expect(
    await (
      await superadminPage.request.get('/api/platform/impersonation', { headers: API_HEADERS })
    ).json(),
  ).toEqual({ session: null })

  const stored = (await fixtures.payload.findByID({
    collection: 'impersonation-sessions',
    id: String(platform.body.session.id),
    depth: 0,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
  const actors = await fixtures.payload.find({
    collection: 'users',
    where: { email: { equals: fixtures.superadminUser.email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  expect(stored.status).toBe('revoked')
  expect(relationID(stored.revokedBy)).toBe(String(actors.docs[0]?.id))

  await superadminPage.goto('/dashboard')
  const afterLabels = await groupLabels(superadminPage)
  expect(afterLabels).not.toContain('Web Builder')
  expect(afterLabels).not.toContain('Legal Management')
  expect(afterLabels).not.toContain('E-Commerce Katalog')
})
