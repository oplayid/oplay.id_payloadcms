import type { MCPPluginConfig } from '@payloadcms/plugin-mcp'
import type { Access, CollectionSlug, PayloadRequest } from 'payload'

import { isSuperAdmin } from '@/access'
import { Users } from '@/collections/shared/Users'
import type { User } from '@/payload-types'

/**
 * Konfigurasi MCP terpusat untuk seluruh proyek.
 *
 * Plugin 3.93 memakai dua lapis izin:
 * 1. `enabled` di sini menentukan tool mana yang *bisa* didaftarkan.
 * 2. Checkbox pada dokumen `payload-mcp-api-keys` menentukan tool mana yang
 *    benar-benar aktif untuk sebuah klien.
 *
 * Keduanya masih melewati access control Payload, hook, dan batasan tenant,
 * karena tool bawaan plugin memanggil Local API dengan `overrideAccess: false`.
 */
type MCPUser = Partial<User> & { collection?: string }

type MCPResponse = {
  content: Array<{ text: string; type: string }>
}

const getMCPUser = (req: PayloadRequest): MCPUser | null =>
  req.user ? (req.user as MCPUser) : null

/**
 * Kunci MCP baru dibuat oleh user internal untuk dirinya sendiri. Field `user`
 * sengaja tidak diizinkan di-create/update oleh klien, sehingga kunci tidak
 * bisa dipindahkan ke user lain ( impersonasi ).
 */
const canManageOwnMCPKey: Access = ({ req }) => {
  const user = getMCPUser(req)
  return Boolean(user && user.collection === Users.slug && user.role !== 'client')
}

const ownMCPKeysOnly: Access = ({ req }) => {
  const user = getMCPUser(req)
  if (!user || user.collection !== Users.slug || user.role === 'client') return false
  if (isSuperAdmin(user)) return true
  return { user: { equals: user.id } }
}

const redactAuthSecrets = (response: MCPResponse): MCPResponse => ({
  content: response.content.map((item) => ({
    ...item,
    text: item.text
      .replace(/("hash"\s*:\s*)"[^"]*"/g, '$1"[redacted]"')
      .replace(/("salt"\s*:\s*)"[^"]*"/g, '$1"[redacted]"')
      .replace(/("resetPasswordToken"\s*:\s*)"[^"]*"/g, '$1"[redacted]"')
      .replace(/("verificationToken"\s*:\s*)"[^"]*"/g, '$1"[redacted]"')
      .replace(/("token"\s*:\s*)"[^"]*"/g, '$1"[redacted]"')
      .replace(/("tokenHash"\s*:\s*)"[^"]*"/g, '$1"[redacted]"')
      .replace(/("apiKey"\s*:\s*)"[^"]*"/g, '$1"[redacted]"'),
  })),
})

/** Sebagian koleksi hanya bisa dibaca; tidak ada tool delete untuk koleksi mana pun. */
const manageable = (description: string) => ({
  description,
  enabled: { find: true, create: true, update: true },
})

/** Koleksi upload tidak punya tool create yang berguna tanpa file di MCP 3.93. */
const uploadable = (description: string) => ({
  description,
  enabled: { find: true, update: true },
})

/** Koleksi append-only: hanya query, tanpa tool create/update/delete. */
const readable = (description: string) => ({
  description,
  enabled: { find: true },
})

const PROJECT_GUIDELINES = `# Oplay ID project map

This platform has three cores sharing one Payload config and MongoDB:

1. Web Builder — Pages, Posts, Events, Guests, Members, Themes, Templates,
   Branches, Redirects, Media. Public rendering lives in \`src/app/(frontend)\`.
2. Legal Case Management — Matters, Contacts, Activities, Dockets, Legal
   Documents, Tasks, Invoices, Expenses, Retainer Transactions, and find-only
   Legal Portal Grants (token hashes redacted). Operations live
   in \`/dashboard\`; the client portal lives in \`/portal\`.
3. E-Commerce Catalog — Product Categories, Products, Catalog Inquiries.

Tenants opt into services through \`enabledModules\` (\`web-builder\`,
\`legal-cases\`, \`ecommerce-catalog\`). Platform identity is \`Users.role\`
(\`superadmin|member|client\`). Per-tenant authorization lives in each
\`users.tenants[]\` row: \`tenantRole\` (\`owner|branch_manager|member\`, with
\`manager\` retained as a legacy alias) and an optional \`branch\`. Web Builder
and E-Commerce have no staff roles: their access is derived directly from
\`tenantRole\` (\`owner\` for the whole tenant, \`branch_manager\` for that branch).
Only Legal uses \`service-grants\`, with roles following the tenant's
\`legalOrganizationType\` (\`lawfirm\` or \`legal-aid\`/LBH-OBH) and a
\`legalServiceScope\` (\`tenant|branch\`) plus \`legalServiceBranch\`.
Superadmin is root-platform-only: only superadmin may create tenant owners,
enable modules, and set \`legalOrganizationType\`. Legal manager equivalents
(\`managing_partner\`, \`direktur\`) are implicit on owner/branch-manager rows and
must not be assigned as staff roles. Each tenant may have only one active Legal
role; writes are validated against the
caller's authority, active modules, Legal organization category, and branch
boundaries.

The canonical authorization records are \`tenant-memberships\` and
\`service-grants\`; they are mirrored to \`users.tenants[]\` for the multi-tenant
plugin. \`audit-logs\` records sensitive changes, and \`impersonation-sessions\`
is the only supported way for a superadmin to work inside a tenant that is not
their own membership (support access is time-limited and audited). Tenant
white-label features are additionally gated by the superadmin-only
\`tenants.entitlements\` group. Billing plans are intentionally not modeled yet.

Rules for MCP clients:

- Ask for \`select\` when you only need a few fields; documents can be large.
- Respect the active tenant and the permissions of the API key owner.
- Do not assume a collection is enabled for a tenant just because it exists.
- Use \`id\`/\`en\` for localized fields; locale data is automatic.
- Never write to another core's collections from a service-specific prompt.
`

export const mcpConfig = {
  disabled: process.env.MCP_DISABLED === 'true',
  userCollection: Users.slug as CollectionSlug,
  collections: {
    // Shared layer
    users: {
      ...manageable(
        'Platform identities, tenant memberships, platform role, tenant role, and per-service roles. Auth hashes and tokens are redacted from MCP responses.',
      ),
      overrideResponse: redactAuthSecrets,
    },
    media: uploadable('Shared uploaded media library backed by R2/S3.'),
    tenants: manageable(
      'Root tenant/workspace records, branding, enabledModules, and branch configuration.',
    ),
    redirects: manageable('Public URL redirects used by tenant websites.'),
    members: manageable('Shared staff and advocate directory shown on websites and legal matters.'),
    branches: manageable('Tenant branch/network locations.'),
    'tenant-memberships': manageable(
      'Canonical tenant membership and hierarchy records. Mirrored to users.tenants[].',
    ),
    'service-grants': manageable(
      'Canonical one-role-per-service grants. Mirrored to users.tenants[].',
    ),
    'audit-logs': readable(
      'Append-only audit trail for tenant, membership, grant, and impersonation changes.',
    ),
    'impersonation-sessions': {
      ...readable(
        'Time-limited, audited superadmin support sessions scoped to one tenant.',
      ),
      overrideResponse: redactAuthSecrets,
    },

    // Web Builder
    pages: manageable('Web Builder pages rendered by the public catch-all route.'),
    themes: manageable('Web Builder themes and design tokens.'),
    templates: manageable('Reusable Web Builder page templates.'),
    posts: manageable('Web Builder articles/blog posts.'),
    events: manageable('Web Builder events and schedules.'),
    guests: manageable('Invitation guests for Web Builder invitation pages.'),

    // Legal case management
    contacts: manageable('Legal case contacts and clients.'),
    matters: manageable('Legal matters/cases with their assigned team and status.'),
    activities: manageable('Time tracking and legal activity logs.'),
    dockets: manageable('Court dockets, hearings, and counseling schedules.'),
    'legal-documents': uploadable('Uploaded legal case documents and evidence.'),
    invoices: manageable('Legal billing invoices and payment state.'),
    tasks: manageable('Legal matter tasks and assignments.'),
    expenses: manageable('SPJ/reimbursement expenses and approval state.'),
    'retainer-transactions': manageable('Retainer balance transactions.'),
    'legal-portal-grants': {
      ...readable(
        'One-time client portal grants per legal matter. Token hashes are redacted; issue and revoke through the dashboard or portal endpoints.',
      ),
      overrideResponse: redactAuthSecrets,
    },

    // E-Commerce catalog
    'product-categories': manageable('UMKM product categories in the e-commerce catalog.'),
    products: manageable('UMKM products, prices, and WhatsApp inquiry settings.'),
    'catalog-inquiries': manageable('Incoming catalog inquiries from potential buyers.'),
  },
  overrideApiKeyCollection: (collection) => ({
    ...collection,
    access: {
      create: canManageOwnMCPKey,
      read: ownMCPKeysOnly,
      update: ownMCPKeysOnly,
      delete: ownMCPKeysOnly,
      unlock: ownMCPKeysOnly,
    },
    admin: {
      ...collection.admin,
      description:
        'MCP credentials. A key acts as its owner, so keys can only be created for the signed-in internal user.',
      group: 'Platform / MCP',
    },
  }),
  mcp: {
    handlerOptions: {
      maxDuration: 120,
      verboseLogs: process.env.MCP_VERBOSE_LOGS === 'true',
    },
    serverOptions: {
      serverInfo: {
        name: 'Oplay ID Payload MCP',
        version: '1.0.0',
      },
      instructions: PROJECT_GUIDELINES,
    },
    resources: [
      {
        name: 'projectGuidelines',
        title: 'Oplay ID project guidelines',
        description:
          'Architecture, three-core module map, tenant/service-role model, and safe MCP usage rules for this project.',
        uri: 'oplay://project-guidelines',
        mimeType: 'text/markdown',
        handler: (uri: { href: string }) => ({
          contents: [{ uri: uri.href, text: PROJECT_GUIDELINES }],
        }),
      },
    ],
  },
} satisfies MCPPluginConfig

export default mcpConfig
