import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/webbuilder/site', () => ({
  RESERVED_SLUGS: new Set(['admin', 'api', 'dashboard', 'portal']),
  TENANT_SLUG_REGEX: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
  isReservedPlatformHost: () => false,
  isValidTenantSlug: (value: unknown) => /^[a-z0-9-]+$/.test(String(value)),
  slugifyTenantName: (value: unknown) => String(value).toLowerCase(),
}))

import { Tenants } from '@/collections/shared/Tenants'
import { brandingStyle, themeBrandColors } from '@/lib/webbuilder/themeBranding'
import { themeRefID, themeRefValue } from '@/lib/webbuilder/themeRef'


type FieldLike = {
  name?: string
  type?: string
  relationTo?: unknown
  fields?: FieldLike[]
  hooks?: {
    afterRead?: Array<(args: { value: unknown; req?: unknown }) => Promise<unknown>>
  }
}

function findField(fields: FieldLike[] | undefined, name: string): FieldLike | undefined {
  return fields?.find((item) => item.name === name)
}

const tenantFields = Tenants.fields as unknown as FieldLike[]

describe('pemilihan tema Web Builder', () => {
  it('menormalisasi referensi tema dari ID maupun objek ter-populate', () => {
    expect(themeRefValue(' tema-a ')).toBe('tema-a')
    expect(themeRefValue({ id: 'id-tema', slug: 'tema-a' })).toBe('id-tema')
    expect(themeRefValue({ slug: 'tema-a' })).toBe('tema-a')
    expect(themeRefValue(null)).toBeNull()
    expect(themeRefID({ id: 'id-tema', slug: 'tema-a' })).toBe('id-tema')
    expect(themeRefID(null)).toBeNull()
  })

  it('tenant hanya memilih tema dari relasi themes', () => {
    const themePreset = findField(tenantFields, 'themePreset')
    const defaultPreset = findField(tenantFields, 'defaultThemePreset')
    const branding = findField(tenantFields, 'branding')

    expect(themePreset).toMatchObject({ type: 'relationship', relationTo: 'themes' })
    expect(defaultPreset).toMatchObject({ type: 'relationship', relationTo: 'themes' })
    expect(findField(branding?.fields, 'primaryColor')).toBeUndefined()
    expect(findField(branding?.fields, 'accentColor')).toBeUndefined()
    expect(findField(tenantFields, 'primaryColor')).toBeUndefined()
  })

  it('slug tema lama dinormalisasi sebelum Payload me-populate relasi', async () => {
    const hook = findField(tenantFields, 'themePreset')?.hooks?.afterRead?.[0]
    expect(hook).toBeTypeOf('function')

    const emptyReq = { payload: { find: async () => ({ docs: [] as Array<{ id: string }> }) } }
    const foundReq = {
      payload: { find: async () => ({ docs: [{ id: 'theme-id' }] }) },
    }

    expect(await hook!({ value: 'default-theme', req: foundReq })).toBe('theme-id')
    expect(await hook!({ value: 'default-theme', req: emptyReq })).toBeNull()
    expect(await hook!({ value: '507f1f77bcf86cd799439011', req: emptyReq })).toBeUndefined()
    expect(await hook!({ value: { id: 'theme-id' }, req: emptyReq })).toBeUndefined()
  })

  it('warna merek berasal dari token tema yang dipilih', () => {
    const colors = themeBrandColors({
      colors: { primary: '#123456', accent: '#abcdef' },
    })
    const style = brandingStyle({
      brandName: 'Klien A',
      platformName: 'Platform',
      logoLight: '',
      logoDark: '',
      favicon: '',
      hidePlatformCredit: false,
      ...colors,
    }) as Record<string, unknown>

    expect(colors.primaryColor).toBe('#123456')
    expect(colors.accentColor).toBe('#abcdef')
    expect(style['--theme-primary']).toBe('#123456')
    expect(style['--theme-accent']).toBe('#abcdef')
  })

  it('memakai fallback bila tema tidak punya warna valid', () => {
    expect(themeBrandColors(null)).toEqual({
      primaryColor: '#2563eb',
      accentColor: '#f59e0b',
    })
    expect(themeBrandColors({ colors: { primary: 'not-hex' } }).primaryColor).toBe('#2563eb')
  })
})
