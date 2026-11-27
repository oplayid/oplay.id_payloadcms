import { describe, expect, it } from 'vitest'

import { redactForAudit } from '@/lib/platform/audit'

describe('audit redaction', () => {
  it('hides credentials and session data in nested audit values', () => {
    const redacted = redactForAudit({
      email: 'staff@example.com',
      password: 'rahasia',
      token: 'abc123',
      sessions: [{ id: 'session-1' }],
      tenants: [
        {
          tenant: 'tenant-1',
          tenantRole: 'owner',
          serviceGrants: [{ role: 'direktur', apiKey: 'secret-key' }],
        },
      ],
    }) as {
      email?: unknown
      password?: unknown
      token?: unknown
      sessions?: unknown
      tenants?: Array<{
        tenantRole?: unknown
        serviceGrants?: Array<{ role?: unknown; apiKey?: unknown }>
      }>
    }

    expect(redacted.email).toBe('staff@example.com')
    expect(redacted.password).toBe('[REDACTED]')
    expect(redacted.token).toBe('[REDACTED]')
    expect(redacted.sessions).toBe('[REDACTED]')
    expect(redacted.tenants?.[0]?.tenantRole).toBe('owner')
    expect(redacted.tenants?.[0]?.serviceGrants?.[0]?.role).toBe('direktur')
    expect(redacted.tenants?.[0]?.serviceGrants?.[0]?.apiKey).toBe('[REDACTED]')
  })
})
