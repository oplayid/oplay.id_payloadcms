import { localizedLabel } from '@/i18n/messages'
import type { Field, PayloadRequest, Where } from 'payload'

type RequestWithTenant = PayloadRequest & {
  tenant?: unknown
  payloadTenantID?: unknown
}

type RequestHeaders = Headers & {
  cookie?: unknown
  'payload-tenant'?: unknown
}

function toID(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const record = value as { id?: unknown; _id?: unknown }
    const id = record.id ?? record._id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return String(value)
}

/**
 * Tenant aktif dari request: disuntikkan plugin multi-tenant lewat cookie
 * `payload-tenant`, atau diteruskan dashboard sebagai header untuk Local API.
 */
function getRequestTenantID(req: PayloadRequest): string | null {
  const request = req as RequestWithTenant
  const direct = toID(request.tenant) ?? toID(request.payloadTenantID)
  if (direct) return direct

  const headers = req.headers as RequestHeaders | undefined
  const header = headers?.get?.('payload-tenant') ?? headers?.['payload-tenant']
  const tenantFromHeader = toID(header)
  if (tenantFromHeader) return tenantFromHeader

  const cookieHeader =
    headers?.get?.('cookie') ?? (typeof headers?.cookie === 'string' ? headers.cookie : null)
  if (!cookieHeader) return null

  const entry = String(cookieHeader)
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('payload-tenant='))
  if (!entry) return null

  const value = entry.slice('payload-tenant='.length)
  try {
    return toID(decodeURIComponent(value))
  } catch {
    return toID(value)
  }
}

/** Relasi cabang opsional untuk dokumen milik tenant aktif. */
export const branchField: Field = {
  name: 'branch',
  type: 'relationship',
  relationTo: 'branches',
  saveToJWT: false,
  label: localizedLabel('admin.fields.branch.label'),
  admin: {
    position: 'sidebar',
    description: localizedLabel('admin.fields.branch.description'),
  },
  filterOptions: async ({ req }) => {
    const tenantID = getRequestTenantID(req)

    // Local API / endpoint publik tanpa user tidak boleh dikunci oleh access
    // control; create/update tetap dijaga access rule masing-masing koleksi.
    if (!tenantID) return true

    const where: Where = { tenant: { equals: tenantID } }
    const { docs } = await req.payload.find({
      collection: 'branches',
      where,
      depth: 0,
      limit: 0,
      pagination: false,
      // Hanya pembacaan atas nama user yang memakai access control.
      overrideAccess: !req.user,
      req,
    })

    return { id: { in: docs.map((doc) => doc.id) } }
  },
}
