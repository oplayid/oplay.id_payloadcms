import { describe, expect, it } from 'vitest'

import { buildPayloadAuthHeaders } from '@/lib/legal/payloadAuthHeaders'

describe('buildPayloadAuthHeaders', () => {
  it('mengirim token cookie sebagai Bearer untuk request dari custom domain tenant', () => {
    const incoming = new Headers({
      cookie: 'payload-token=token-abc',
      origin: 'https://tenant.example.com',
      host: 'tenant.example.com',
    })

    const result = buildPayloadAuthHeaders(incoming, 'token-abc')

    expect(result.get('authorization')).toBe('Bearer token-abc')
    expect(result.get('cookie')).toBe('payload-token=token-abc')
    expect(result.get('origin')).toBe('https://tenant.example.com')
  })

  it('tidak menimpa Authorization yang sudah ada', () => {
    const incoming = new Headers({
      authorization: 'Bearer token-lain',
      origin: 'https://tenant.example.com',
    })

    const result = buildPayloadAuthHeaders(incoming, 'token-cookie')

    expect(result.get('authorization')).toBe('Bearer token-lain')
  })

  it('tidak menambah Authorization saat token tidak tersedia', () => {
    const incoming = new Headers({ origin: 'https://tenant.example.com' })

    expect(buildPayloadAuthHeaders(incoming, null).get('authorization')).toBeNull()
    expect(buildPayloadAuthHeaders(incoming, '').get('authorization')).toBeNull()
    expect(buildPayloadAuthHeaders(incoming, undefined).get('authorization')).toBeNull()
  })

  it('tetap mengembalikan header lain apa adanya', () => {
    const incoming = new Headers({
      cookie: 'payload-token=token-abc',
      'x-forwarded-host': 'tenant.example.com',
    })

    const result = buildPayloadAuthHeaders(incoming, 'token-abc')

    expect(result.get('x-forwarded-host')).toBe('tenant.example.com')
    expect(result.get('cookie')).toBe('payload-token=token-abc')
  })
})
