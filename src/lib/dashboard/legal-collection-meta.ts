import 'server-only'

import { isSuperAdmin } from '@/access'
import {
  LEGAL_ADMIN_ROLES,
  LEGAL_FINANCE_ROLES,
  LEGAL_INTERN_ROLES,
  LEGAL_LAWYER_ROLES,
  LEGAL_LEADERSHIP_ROLES,
  LEGAL_SENIOR_ROLES,
  LEGAL_VIEWER_ROLES,
  hasServiceRoleForTenant,
  isTenantManager,
} from '@/access/legal/roles'
import {
  deriveFormFields,
  findDashboardDocumentByID,
  getCollection,
  getDashboardRelationshipOptions,
  getDashboardTenantContext,
  scopeWhere,
  type DashboardFieldView,
  type DashboardTenantContext,
  type RelationshipOption,
} from '@/lib/dashboardCrud'
import { getUserAccessOptions } from '@/lib/dashboard/user-access-options'

export const DASHBOARD_SLUGS = [
  'matters',
  'contacts',
  'activities',
  'dockets',
  'legal-documents',
  'invoices',
  'tasks',
  'expenses',
  'retainer-transactions',
  'users',
] as const

export type DashboardSlug = (typeof DASHBOARD_SLUGS)[number]

export type ColumnKind = 'text' | 'primary' | 'badge' | 'money' | 'date' | 'relation' | 'bool'

export type ColumnMeta = {
  name: string
  label: string
  kind: ColumnKind
  sortable?: boolean
}

export type CollectionMeta = {
  slug: DashboardSlug
  label: string
  singular: string
  description: string
  group: string
  icon: string
  titleField: string
  defaultSort: string
  searchFields: string[]
  filter?: { name: string; label: string; options: string[] }
  columns: ColumnMeta[]
  createRoles: string[]
  deleteRoles: string[]
  viewRoles: string[]
}

const LEGAL_STAFF = ['superadmin', ...LEGAL_LAWYER_ROLES]
const INTERNAL = [...LEGAL_STAFF, ...LEGAL_FINANCE_ROLES]
const FINANCE = ['superadmin', ...LEGAL_LEADERSHIP_ROLES, ...LEGAL_FINANCE_ROLES]
const PARTNER = ['superadmin', ...LEGAL_LEADERSHIP_ROLES]
const OPERATIONS = ['superadmin', ...LEGAL_LAWYER_ROLES]
const LEGAL_VIEW = [...INTERNAL, ...LEGAL_VIEWER_ROLES]
const FINANCE_VIEW = [...FINANCE, ...LEGAL_SENIOR_ROLES, ...LEGAL_VIEWER_ROLES]
/** Administrasi melihat klien/perkara, tetapi tidak mengubah data lainnya. */
const ADMIN_VIEW = [...LEGAL_VIEW, ...LEGAL_ADMIN_ROLES]
/** Administrasi dan internship juga melihat agenda persidangan. */
const DOCKET_VIEW = [...LEGAL_VIEW, ...LEGAL_ADMIN_ROLES, ...LEGAL_INTERN_ROLES]
const MATTER_ASSIGNMENT_FIELDS = new Set(['client', 'leadLawyer', 'assignedTeam'])

export const COLLECTION_META: Record<DashboardSlug, CollectionMeta> = {
  matters: {
    slug: 'matters',
    label: 'Perkara',
    singular: 'Perkara',
    description: 'Semua perkara litigasi, non-litigasi, dan pro bono yang dikelola firma.',
    group: 'Perkara & Klien',
    icon: 'briefcase',
    titleField: 'title',
    defaultSort: '-updatedAt',
    searchFields: ['title', 'matterNumber', 'courtDetails.caseRegisterNumber'],
    filter: {
      name: 'status',
      label: 'Status',
      options: ['conflict_check', 'open', 'on_hold', 'closed_won', 'closed_lost', 'archived'],
    },
    columns: [
      { name: 'matterNumber', label: 'Nomor', kind: 'text', sortable: true },
      { name: 'title', label: 'Judul Perkara', kind: 'primary', sortable: true },
      { name: 'client', label: 'Klien', kind: 'relation' },
      { name: 'matterType', label: 'Jenis', kind: 'badge' },
      { name: 'status', label: 'Status', kind: 'badge', sortable: true },
      { name: 'leadLawyer', label: 'Penanggung Jawab', kind: 'relation' },
      { name: 'updatedAt', label: 'Diperbarui', kind: 'date', sortable: true },
    ],
    createRoles: LEGAL_STAFF,
    deleteRoles: PARTNER,
    viewRoles: ADMIN_VIEW,
  },
  contacts: {
    slug: 'contacts',
    label: 'Kontak',
    singular: 'Kontak',
    description: 'Klien, pihak lawan, saksi, notaris, dan instansi terkait.',
    group: 'Perkara & Klien',
    icon: 'users',
    titleField: 'fullName',
    defaultSort: '-createdAt',
    searchFields: ['fullName', 'email', 'identityNumber', 'phone'],
    filter: {
      name: 'category',
      label: 'Kategori',
      options: ['client', 'opposing_party', 'witness', 'court_official', 'notary'],
    },
    columns: [
      { name: 'fullName', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'entityType', label: 'Jenis Entitas', kind: 'badge' },
      { name: 'category', label: 'Kategori', kind: 'badge', sortable: true },
      { name: 'email', label: 'Email', kind: 'text' },
      { name: 'phone', label: 'Telepon', kind: 'text' },
    ],
    createRoles: LEGAL_STAFF,
    deleteRoles: PARTNER,
    viewRoles: ADMIN_VIEW,
  },
  activities: {
    slug: 'activities',
    label: 'Catatan Waktu',
    singular: 'Aktivitas',
    description: 'Catatan waktu kerja, tarif terkunci, dan status persetujuan waktu dapat ditagih.',
    group: 'Operasional',
    icon: 'clock',
    titleField: 'description',
    defaultSort: '-date',
    searchFields: ['description'],
    filter: { name: 'approvalStatus', label: 'Persetujuan', options: ['draft', 'submitted', 'approved', 'rejected'] },
    columns: [
      { name: 'description', label: 'Aktivitas', kind: 'primary', sortable: true },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'date', label: 'Tanggal', kind: 'date', sortable: true },
      { name: 'durationHours', label: 'Jam', kind: 'text', sortable: true },
      { name: 'appliedRate', label: 'Tarif', kind: 'money' },
      { name: 'approvalStatus', label: 'Persetujuan', kind: 'badge', sortable: true },
      { name: 'billingStatus', label: 'Penagihan', kind: 'badge', sortable: true },
    ],
    createRoles: LEGAL_STAFF,
    deleteRoles: OPERATIONS,
    viewRoles: LEGAL_VIEW,
  },
  dockets: {
    slug: 'dockets',
    label: 'Agenda Sidang',
    singular: 'Acara',
    description: 'Jadwal sidang, tenggat hukum, rapat, dan pengingat terkait.',
    group: 'Operasional',
    icon: 'calendar-clock',
    titleField: 'title',
    defaultSort: 'startDateTime',
    searchFields: ['title', 'location'],
    filter: {
      name: 'eventType',
      label: 'Jenis Acara',
      options: ['hearing', 'statutory_deadline', 'internal_deadline', 'meeting'],
    },
    columns: [
      { name: 'title', label: 'Acara', kind: 'primary', sortable: true },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'eventType', label: 'Jenis', kind: 'badge', sortable: true },
      { name: 'startDateTime', label: 'Waktu', kind: 'date', sortable: true },
      { name: 'location', label: 'Lokasi', kind: 'text' },
      { name: 'reminderSent', label: 'Pengingat', kind: 'bool' },
    ],
    createRoles: OPERATIONS,
    deleteRoles: PARTNER,
    viewRoles: DOCKET_VIEW,
  },
  'legal-documents': {
    slug: 'legal-documents',
    label: 'Dokumen',
    singular: 'Dokumen',
    description: 'Bank dokumen perkara dengan riwayat versi dan pembagian ke klien.',
    group: 'Operasional',
    icon: 'folder-open',
    titleField: 'documentNumber',
    defaultSort: '-createdAt',
    searchFields: ['documentNumber', 'notes'],
    filter: {
      name: 'documentCategory',
      label: 'Kategori',
      options: ['power_of_attorney', 'pleading', 'evidence', 'court_decision', 'contract', 'correspondence'],
    },
    columns: [
      { name: 'documentNumber', label: 'Nomor Dokumen', kind: 'primary', sortable: true },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'documentCategory', label: 'Kategori', kind: 'badge', sortable: true },
      { name: 'filename', label: 'Berkas', kind: 'text' },
      { name: 'isSharedWithClient', label: 'Dibagikan', kind: 'bool' },
      { name: 'createdAt', label: 'Diunggah', kind: 'date', sortable: true },
    ],
    createRoles: OPERATIONS,
    deleteRoles: PARTNER,
    viewRoles: LEGAL_VIEW,
  },
  invoices: {
    slug: 'invoices',
    label: 'Tagihan',
    singular: 'Tagihan',
    description: 'Tagihan klien dengan kalkulasi PPN, potongan honorarium, dan sisa tagihan.',
    group: 'Keuangan',
    icon: 'receipt',
    titleField: 'invoiceNumber',
    defaultSort: '-issueDate',
    searchFields: ['invoiceNumber'],
    filter: {
      name: 'status',
      label: 'Status',
      options: ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'],
    },
    columns: [
      { name: 'invoiceNumber', label: 'Nomor', kind: 'primary', sortable: true },
      { name: 'client', label: 'Klien', kind: 'relation' },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'issueDate', label: 'Diterbitkan', kind: 'date', sortable: true },
      { name: 'dueDate', label: 'Jatuh Tempo', kind: 'date', sortable: true },
      { name: 'status', label: 'Status', kind: 'badge', sortable: true },
      { name: 'totalAmount', label: 'Total', kind: 'money', sortable: true },
      { name: 'balanceDue', label: 'Saldo', kind: 'money' },
    ],
    createRoles: FINANCE,
    deleteRoles: PARTNER,
    viewRoles: FINANCE_VIEW,
  },
  tasks: {
    slug: 'tasks',
    label: 'Tugas',
    singular: 'Tugas',
    description: 'Delegasi tugas internal dan daftar periksa tahapan perkara.',
    group: 'Operasional',
    icon: 'list-checks',
    titleField: 'title',
    defaultSort: 'dueDate',
    searchFields: ['title', 'description'],
    filter: { name: 'status', label: 'Status', options: ['todo', 'in_progress', 'review', 'done'] },
    columns: [
      { name: 'title', label: 'Tugas', kind: 'primary', sortable: true },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'assignedTo', label: 'Ditugaskan', kind: 'relation' },
      { name: 'priority', label: 'Prioritas', kind: 'badge', sortable: true },
      { name: 'status', label: 'Status', kind: 'badge', sortable: true },
      { name: 'dueDate', label: 'Tenggat', kind: 'date', sortable: true },
    ],
    createRoles: INTERNAL,
    deleteRoles: PARTNER,
    viewRoles: LEGAL_VIEW,
  },
  expenses: {
    slug: 'expenses',
    label: 'Biaya',
    singular: 'Biaya',
    description: 'Biaya panjar pengadilan, penggantian biaya, dan status persetujuannya.',
    group: 'Keuangan',
    icon: 'wallet',
    titleField: 'description',
    defaultSort: '-date',
    searchFields: ['description'],
    filter: { name: 'approvalStatus', label: 'Persetujuan', options: ['submitted', 'approved', 'rejected'] },
    columns: [
      { name: 'description', label: 'Keterangan', kind: 'primary', sortable: true },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'category', label: 'Kategori', kind: 'badge' },
      { name: 'amount', label: 'Jumlah', kind: 'money', sortable: true },
      { name: 'date', label: 'Tanggal', kind: 'date', sortable: true },
      { name: 'approvalStatus', label: 'Persetujuan', kind: 'badge', sortable: true },
      { name: 'billingStatus', label: 'Penagihan', kind: 'badge' },
    ],
    createRoles: OPERATIONS,
    deleteRoles: PARTNER,
    viewRoles: LEGAL_VIEW,
  },
  'retainer-transactions': {
    slug: 'retainer-transactions',
    label: 'Honorarium',
    singular: 'Transaksi Honorarium',
    description: 'Buku besar mutasi uang muka klien dan sinkronisasi saldo perkara.',
    group: 'Keuangan',
    icon: 'landmark',
    titleField: 'notes',
    defaultSort: '-transactionDate',
    searchFields: ['notes'],
    filter: {
      name: 'transactionType',
      label: 'Jenis',
      options: ['deposit', 'deduction', 'refund'],
    },
    columns: [
      { name: 'transactionType', label: 'Jenis', kind: 'badge', sortable: true },
      { name: 'matter', label: 'Perkara', kind: 'relation' },
      { name: 'client', label: 'Klien', kind: 'relation' },
      { name: 'amount', label: 'Jumlah', kind: 'money', sortable: true },
      { name: 'transactionDate', label: 'Tanggal', kind: 'date', sortable: true },
      { name: 'paymentMethod', label: 'Metode', kind: 'badge' },
    ],
    createRoles: FINANCE,
    deleteRoles: PARTNER,
    viewRoles: FINANCE_VIEW,
  },
  users: {
    slug: 'users',
    label: 'Pengguna',
    singular: 'Pengguna',
    description: 'Akun internal dan akun portal klien beserta perannya.',
    group: 'Pengaturan',
    icon: 'user-cog',
    titleField: 'name',
    defaultSort: '-createdAt',
    searchFields: ['name', 'email'],
    filter: {
      name: 'role',
      label: 'Peran',
      options: [
        'owner',
        'branch_manager',
        'member',
        ...LEGAL_LAWYER_ROLES,
        ...LEGAL_FINANCE_ROLES,
        ...LEGAL_ADMIN_ROLES,
        ...LEGAL_INTERN_ROLES,
        ...LEGAL_VIEWER_ROLES,
        'client',
      ]
    },
    columns: [
      { name: 'name', label: 'Nama', kind: 'primary', sortable: true },
      { name: 'email', label: 'Email', kind: 'text' },
      { name: 'role', label: 'Peran', kind: 'badge', sortable: true },
      { name: 'clientProfile', label: 'Profil Klien', kind: 'relation' },
      { name: 'createdAt', label: 'Bergabung', kind: 'date', sortable: true },
    ],
    createRoles: PARTNER,
    deleteRoles: PARTNER,
    viewRoles: PARTNER,
  },
}

export function resolveSlug(value: string | undefined): DashboardSlug | null {
  if (!value) return null
  return (DASHBOARD_SLUGS as readonly string[]).includes(value) ? (value as DashboardSlug) : null
}

/** Pengguna tenant dikelola superadmin / owner / manager cabang. */
function canManageUsers(
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  return isSuperAdmin(user) || isTenantManager(user, tenantID, branchID)
}

export function canView(
  slug: DashboardSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (slug === 'users') return canManageUsers(user, tenantID, branchID)
  return hasServiceRoleForTenant(
    user,
    'legal-cases',
    COLLECTION_META[slug].viewRoles,
    tenantID,
    branchID,
  )
}

export function canCreate(
  slug: DashboardSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (slug === 'users') return canManageUsers(user, tenantID, branchID)
  return hasServiceRoleForTenant(
    user,
    'legal-cases',
    COLLECTION_META[slug].createRoles,
    tenantID,
    branchID,
  )
}

export function canDelete(
  slug: DashboardSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (slug === 'users') return canManageUsers(user, tenantID, branchID)
  return hasServiceRoleForTenant(
    user,
    'legal-cases',
    COLLECTION_META[slug].deleteRoles,
    tenantID,
    branchID,
  )
}

/** Update permissions are slightly wider than create permissions in the PRD. */
export function canEdit(
  slug: DashboardSlug,
  user: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (slug === 'users') return canManageUsers(user, tenantID, branchID)
  // Administrasi LBH/OBH hanya mengubah penugasan klien/tim pada perkara.
  if (slug === 'matters') {
    return hasServiceRoleForTenant(
      user,
      'legal-cases',
      [...LEGAL_STAFF, ...LEGAL_ADMIN_ROLES],
      tenantID,
      branchID,
    )
  }
  if (slug === 'expenses') {
    return hasServiceRoleForTenant(
      user,
      'legal-cases',
      [...PARTNER, ...LEGAL_FINANCE_ROLES, ...LEGAL_SENIOR_ROLES],
      tenantID,
      branchID,
    )
  }
  if (slug === 'invoices') {
    return hasServiceRoleForTenant(
      user,
      'legal-cases',
      [...FINANCE, ...LEGAL_SENIOR_ROLES],
      tenantID,
      branchID,
    )
  }
  return canCreate(slug, user, tenantID, branchID)
}

export type FormField = DashboardFieldView

export function getPayloadCollection(slug: DashboardSlug, payload: any): any {
  return getCollection(payload, slug)
}

/** Derive editable form fields from the live Payload collection config. */
export async function getFormFields(
  slug: DashboardSlug,
  payload: any,
  options: {
    includePassword?: boolean
    id?: string | null
    user?: unknown
    tenantID?: string | null
    branchID?: string | null
  } = {},
): Promise<FormField[]> {
  const collection = getCollection(payload, slug)
  const fields = deriveFormFields(collection, slug, {
    includeStatus: true,
    includePassword: options.includePassword ?? (slug === 'users' && !options.id),
  })

  if (slug === 'users' && !isSuperAdmin(options.user)) {
    return fields.map((field) =>
      field.name === 'role'
        ? { ...field, options: (field.options ?? []).filter((option) => option !== 'superadmin') }
        : field,
    )
  }

  if (
    slug === 'matters' &&
    options.user &&
    !isSuperAdmin(options.user) &&
    hasServiceRoleForTenant(
      options.user,
      'legal-cases',
      LEGAL_ADMIN_ROLES,
      options.tenantID,
      options.branchID,
    )
  ) {
    return fields.filter((field) => MATTER_ASSIGNMENT_FIELDS.has(field.name))
  }

  return fields
}

export type DocumentFormData = {
  fields: FormField[]
  doc: Record<string, any>
  relationOptions: Record<string, RelationshipOption[]>
  tenantAccessOptions?: Awaited<ReturnType<typeof getUserAccessOptions>>
}

/** Load everything needed to render a create/edit form with the caller's access rights. */
export async function getDocumentFormData(
  slug: DashboardSlug,
  id: string | null,
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
): Promise<DocumentFormData> {
  const fields = await getFormFields(slug, payload, {
    id,
    user,
    tenantID: context.tenantID,
    branchID: context.branchID,
  })
  const doc = id
    ? ((await findDashboardDocumentByID({
        payload,
        user,
        context,
        slug,
        id,
        depth: 1,
      })) ?? {})
    : {}

  const [optionPairs, tenantAccessOptions] = await Promise.all([
    Promise.all(
      [...new Set(fields.filter((field) => field.relationTo).map((field) => field.relationTo!))].map(
        async (relationTo) => [
          relationTo,
          await getDashboardRelationshipOptions({ payload, user, context, relationTo }),
        ] as const,
      ),
    ),
    slug === 'users' ? getUserAccessOptions(payload, user, context) : Promise.resolve(undefined),
  ])

  return {
    doc,
    fields,
    relationOptions: Object.fromEntries(optionPairs),
    tenantAccessOptions,
  }
}

/** Fetch a compact option list for relationship fields using the caller's access rights. */
export async function getRelationshipOptions(
  payload: any,
  user: unknown,
  context: DashboardTenantContext,
  relationTo: string,
): Promise<RelationshipOption[]> {
  return getDashboardRelationshipOptions({ payload, user, context, relationTo })
}

export function legalScopeWhere(
  slug: DashboardSlug,
  where: any,
  context: DashboardTenantContext,
  user: unknown,
) {
  return scopeWhere(slug, where, context, user)
}

export { getDashboardTenantContext }
