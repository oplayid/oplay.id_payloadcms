import type { MCPPluginConfig } from '@payloadcms/plugin-mcp'
import { describe, expect, it } from 'vitest'

import { mcpConfig } from '@/plugins/mcp'

const config: MCPPluginConfig = mcpConfig

const EXPECTED_COLLECTIONS = [
  'users',
  'media',
  'tenants',
  'redirects',
  'members',
  'branches',
  'tenant-memberships',
  'service-grants',
  'audit-logs',
  'impersonation-sessions',
  'pages',
  'themes',
  'templates',
  'posts',
  'events',
  'guests',
  'contacts',
  'matters',
  'activities',
  'dockets',
  'legal-documents',
  'invoices',
  'tasks',
  'expenses',
  'retainer-transactions',
  'legal-portal-grants',
  'product-categories',
  'products',
  'catalog-inquiries',
]

describe('MCP configuration', () => {
  it('registers every current project collection', () => {
    expect(Object.keys(config.collections ?? {}).sort()).toEqual(EXPECTED_COLLECTIONS.sort())
    expect(config.userCollection).toBe('users')
  })

  it('never enables destructive collection tools', () => {
    for (const [slug, options] of Object.entries(config.collections ?? {})) {
      const enabled = options?.enabled
      expect(enabled, slug).not.toBe(true)
      if (enabled && typeof enabled === 'object') {
        expect(enabled.delete, slug).not.toBe(true)
      }
    }
  })

  it('keeps audit and impersonation records append-only', () => {
    for (const slug of [
      'audit-logs',
      'impersonation-sessions',
      'legal-portal-grants',
    ] as const) {
      expect(config.collections?.[slug]?.enabled, slug).toEqual({ find: true })
    }
  })
})
