import { describe, expect, it, vi } from 'vitest'

vi.mock('@payload-config', () => ({ default: {} }))

import { Tenants } from '@/collections/shared/Tenants'
import { faviconFromTenant } from '@/lib/webbuilder/pageBuilder'

type FieldLike = { name?: string }

describe('branding tenant (favicon/logo)', () => {
  it('memakai URL media favicon yang sudah ter-populate', () => {
    const favicon = faviconFromTenant({
      branding: { favicon: { url: 'https://cdn.example.com/favicon.webp' } },
    } as never)

    expect(favicon).toBe('https://cdn.example.com/favicon.webp')
  })

  it('mengabaikan ID media depth 0 agar fallback branding dipakai', () => {
    const favicon = faviconFromTenant({
      branding: { favicon: '507f1f77bcf86cd799439011' },
    } as never)

    expect(favicon).toBe('')
  })

  it('tidak lagi memakai field favicon legacy di root tenant', () => {
    const fields = Tenants.fields as FieldLike[]
    expect(fields.find((field) => field.name === 'favicon')).toBeUndefined()
  })
})
