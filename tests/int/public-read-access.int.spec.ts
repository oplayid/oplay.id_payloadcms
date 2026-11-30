import { describe, expect, it } from 'vitest'

import { publicCatalogReadWhere } from '@/lib/platform/publicRead'
import { getPlatformHosts } from '@/lib/webbuilder/urls'

function anonymousRequest(host: string, payload: unknown) {
  return {
    payload,
    user: null,
    headers: new Headers({ host }),
    context: {},
  } as never
}

describe('akses baca publik REST', () => {
  it('mengenali tenant root pada host platform sebagai custom domain', async () => {
    const root = {
      id: 'root-id',
      isRootPlatform: true,
      type: 'platform',
      status: 'active',
      enabledModules: ['ecommerce-catalog'],
    }
    const clauses: unknown[] = []
    const payload = {
      find: async (args: { where?: unknown }) => {
        clauses.push(args.where)
        return { docs: [root] }
      },
    }

    const where = await publicCatalogReadWhere(
      anonymousRequest(`${getPlatformHosts()[0]}:3000`, payload),
      'products',
    )

    expect(where).toEqual({
      and: [{ tenant: { equals: 'root-id' } }, { showOnWebsite: { equals: true } }],
    })
    expect(JSON.stringify(clauses[0])).toContain('isRootPlatform')
    expect(JSON.stringify(clauses[0])).toContain('"type"')
  })

  it('mengabaikan payload-tenant dan memakai tenant dari subdomain host', async () => {
    const tenant = {
      id: 'toko-id',
      slug: 'toko-e2e',
      status: 'active',
      enabledModules: ['ecommerce-catalog'],
    }
    const payload = { find: async () => ({ docs: [tenant] }) }
    const req = anonymousRequest(`toko-e2e.${getPlatformHosts()[0]}`, payload)
    ;(req as { headers: Headers }).headers.set('payload-tenant', 'tenant-dari-header')

    const where = await publicCatalogReadWhere(req, 'products')

    expect(where).toEqual({
      and: [{ tenant: { equals: 'toko-id' } }, { showOnWebsite: { equals: true } }],
    })
  })
})
