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
    label: 'legal.collections.matters.label',
    singular: 'legal.collections.matters.singular',
    description: 'legal.collections.matters.description',
    group: 'legal.groups.caseClients',
    icon: 'briefcase',
    titleField: 'title',
    defaultSort: '-updatedAt',
    searchFields: ['title', 'matterNumber', 'courtDetails.caseRegisterNumber'],
    filter: {
      name: 'status',
      label: 'legal.filters.status',
      options: ['conflict_check', 'open', 'on_hold', 'closed_won', 'closed_lost', 'archived'],
    },
    columns: [
      { name: 'matterNumber', label: 'legal.collections.matters.columns.matterNumber', kind: 'text', sortable: true },
      { name: 'title', label: 'legal.collections.matters.columns.title', kind: 'primary', sortable: true },
      { name: 'client', label: 'legal.collections.matters.columns.client', kind: 'relation' },
      { name: 'matterType', label: 'legal.collections.matters.columns.matterType', kind: 'badge' },
      { name: 'status', label: 'legal.collections.matters.columns.status', kind: 'badge', sortable: true },
      { name: 'leadLawyer', label: 'legal.collections.matters.columns.leadLawyer', kind: 'relation' },
      { name: 'updatedAt', label: 'legal.collections.matters.columns.updatedAt', kind: 'date', sortable: true },
    ],
    createRoles: LEGAL_STAFF,
    deleteRoles: PARTNER,
    viewRoles: ADMIN_VIEW,
  },
  contacts: {
    slug: 'contacts',
    label: 'legal.collections.contacts.label',
    singular: 'legal.collections.contacts.singular',
    description: 'legal.collections.contacts.description',
    group: 'legal.groups.caseClients',
    icon: 'users',
    titleField: 'fullName',
    defaultSort: '-createdAt',
    searchFields: ['fullName', 'email', 'identityNumber', 'phone'],
    filter: {
      name: 'category',
      label: 'legal.filters.category',
      options: ['client', 'opposing_party', 'witness', 'court_official', 'notary'],
    },
    columns: [
      { name: 'fullName', label: 'legal.collections.contacts.columns.fullName', kind: 'primary', sortable: true },
      { name: 'entityType', label: 'legal.collections.contacts.columns.entityType', kind: 'badge' },
      { name: 'category', label: 'legal.collections.contacts.columns.category', kind: 'badge', sortable: true },
      { name: 'email', label: 'legal.collections.contacts.columns.email', kind: 'text' },
      { name: 'phone', label: 'legal.collections.contacts.columns.phone', kind: 'text' },
    ],
    createRoles: LEGAL_STAFF,
    deleteRoles: PARTNER,
    viewRoles: ADMIN_VIEW,
  },
  activities: {
    slug: 'activities',
    label: 'legal.collections.activities.label',
    singular: 'legal.collections.activities.singular',
    description: 'legal.collections.activities.description',
    group: 'legal.groups.operations',
    icon: 'clock',
    titleField: 'description',
    defaultSort: '-date',
    searchFields: ['description'],
    filter: { name: 'approvalStatus', label: 'legal.filters.approval', options: ['draft', 'submitted', 'approved', 'rejected'] },
    columns: [
      { name: 'description', label: 'legal.collections.activities.columns.description', kind: 'primary', sortable: true },
      { name: 'matter', label: 'legal.collections.activities.columns.matter', kind: 'relation' },
      { name: 'date', label: 'legal.collections.activities.columns.date', kind: 'date', sortable: true },
      { name: 'durationHours', label: 'legal.collections.activities.columns.durationHours', kind: 'text', sortable: true },
      { name: 'appliedRate', label: 'legal.collections.activities.columns.appliedRate', kind: 'money' },
      { name: 'approvalStatus', label: 'legal.collections.activities.columns.approvalStatus', kind: 'badge', sortable: true },
      { name: 'billingStatus', label: 'legal.collections.activities.columns.billingStatus', kind: 'badge', sortable: true },
    ],
    createRoles: LEGAL_STAFF,
    deleteRoles: OPERATIONS,
    viewRoles: LEGAL_VIEW,
  },
  dockets: {
    slug: 'dockets',
    label: 'legal.collections.dockets.label',
    singular: 'legal.collections.dockets.singular',
    description: 'legal.collections.dockets.description',
    group: 'legal.groups.operations',
    icon: 'calendar-clock',
    titleField: 'title',
    defaultSort: 'startDateTime',
    searchFields: ['title', 'location'],
    filter: {
      name: 'eventType',
      label: 'legal.filters.eventType',
      options: ['hearing', 'statutory_deadline', 'internal_deadline', 'meeting'],
    },
    columns: [
      { name: 'title', label: 'legal.collections.dockets.columns.title', kind: 'primary', sortable: true },
      { name: 'matter', label: 'legal.collections.dockets.columns.matter', kind: 'relation' },
      { name: 'eventType', label: 'legal.collections.dockets.columns.eventType', kind: 'badge', sortable: true },
      { name: 'startDateTime', label: 'legal.collections.dockets.columns.startDateTime', kind: 'date', sortable: true },
      { name: 'location', label: 'legal.collections.dockets.columns.location', kind: 'text' },
      { name: 'reminderSent', label: 'legal.collections.dockets.columns.reminderSent', kind: 'bool' },
    ],
    createRoles: OPERATIONS,
    deleteRoles: PARTNER,
    viewRoles: DOCKET_VIEW,
  },
  'legal-documents': {
    slug: 'legal-documents',
    label: 'legal.collections.legalDocuments.label',
    singular: 'legal.collections.legalDocuments.singular',
    description: 'legal.collections.legalDocuments.description',
    group: 'legal.groups.operations',
    icon: 'folder-open',
    titleField: 'documentNumber',
    defaultSort: '-createdAt',
    searchFields: ['documentNumber', 'notes'],
    filter: {
      name: 'documentCategory',
      label: 'legal.filters.documentCategory',
      options: ['power_of_attorney', 'pleading', 'evidence', 'court_decision', 'contract', 'correspondence'],
    },
    columns: [
      { name: 'documentNumber', label: 'legal.collections.legalDocuments.columns.documentNumber', kind: 'primary', sortable: true },
      { name: 'matter', label: 'legal.collections.legalDocuments.columns.matter', kind: 'relation' },
      { name: 'documentCategory', label: 'legal.collections.legalDocuments.columns.documentCategory', kind: 'badge', sortable: true },
      { name: 'filename', label: 'legal.collections.legalDocuments.columns.filename', kind: 'text' },
      { name: 'isSharedWithClient', label: 'legal.collections.legalDocuments.columns.isSharedWithClient', kind: 'bool' },
      { name: 'createdAt', label: 'legal.collections.legalDocuments.columns.createdAt', kind: 'date', sortable: true },
    ],
    createRoles: OPERATIONS,
    deleteRoles: PARTNER,
    viewRoles: LEGAL_VIEW,
  },
  invoices: {
    slug: 'invoices',
    label: 'legal.collections.invoices.label',
    singular: 'legal.collections.invoices.singular',
    description: 'legal.collections.invoices.description',
    group: 'legal.groups.finance',
    icon: 'receipt',
    titleField: 'invoiceNumber',
    defaultSort: '-issueDate',
    searchFields: ['invoiceNumber'],
    filter: {
      name: 'status',
      label: 'legal.filters.status',
      options: ['draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void'],
    },
    columns: [
      { name: 'invoiceNumber', label: 'legal.collections.invoices.columns.invoiceNumber', kind: 'primary', sortable: true },
      { name: 'client', label: 'legal.collections.invoices.columns.client', kind: 'relation' },
      { name: 'matter', label: 'legal.collections.invoices.columns.matter', kind: 'relation' },
      { name: 'issueDate', label: 'legal.collections.invoices.columns.issueDate', kind: 'date', sortable: true },
      { name: 'dueDate', label: 'legal.collections.invoices.columns.dueDate', kind: 'date', sortable: true },
      { name: 'status', label: 'legal.collections.invoices.columns.status', kind: 'badge', sortable: true },
      { name: 'totalAmount', label: 'legal.collections.invoices.columns.totalAmount', kind: 'money', sortable: true },
      { name: 'balanceDue', label: 'legal.collections.invoices.columns.balanceDue', kind: 'money' },
    ],
    createRoles: FINANCE,
    deleteRoles: PARTNER,
    viewRoles: FINANCE_VIEW,
  },
  tasks: {
    slug: 'tasks',
    label: 'legal.collections.tasks.label',
    singular: 'legal.collections.tasks.singular',
    description: 'legal.collections.tasks.description',
    group: 'legal.groups.operations',
    icon: 'list-checks',
    titleField: 'title',
    defaultSort: 'dueDate',
    searchFields: ['title', 'description'],
    filter: { name: 'status', label: 'legal.filters.status', options: ['todo', 'in_progress', 'review', 'done'] },
    columns: [
      { name: 'title', label: 'legal.collections.tasks.columns.title', kind: 'primary', sortable: true },
      { name: 'matter', label: 'legal.collections.tasks.columns.matter', kind: 'relation' },
      { name: 'assignedTo', label: 'legal.collections.tasks.columns.assignedTo', kind: 'relation' },
      { name: 'priority', label: 'legal.collections.tasks.columns.priority', kind: 'badge', sortable: true },
      { name: 'status', label: 'legal.collections.tasks.columns.status', kind: 'badge', sortable: true },
      { name: 'dueDate', label: 'legal.collections.tasks.columns.dueDate', kind: 'date', sortable: true },
    ],
    createRoles: INTERNAL,
    deleteRoles: PARTNER,
    viewRoles: LEGAL_VIEW,
  },
  expenses: {
    slug: 'expenses',
    label: 'legal.collections.expenses.label',
    singular: 'legal.collections.expenses.singular',
    description: 'legal.collections.expenses.description',
    group: 'legal.groups.finance',
    icon: 'wallet',
    titleField: 'description',
    defaultSort: '-date',
    searchFields: ['description'],
    filter: { name: 'approvalStatus', label: 'legal.filters.approval', options: ['submitted', 'approved', 'rejected'] },
    columns: [
      { name: 'description', label: 'legal.collections.expenses.columns.description', kind: 'primary', sortable: true },
      { name: 'matter', label: 'legal.collections.expenses.columns.matter', kind: 'relation' },
      { name: 'category', label: 'legal.collections.expenses.columns.category', kind: 'badge' },
      { name: 'amount', label: 'legal.collections.expenses.columns.amount', kind: 'money', sortable: true },
      { name: 'date', label: 'legal.collections.expenses.columns.date', kind: 'date', sortable: true },
      { name: 'approvalStatus', label: 'legal.collections.expenses.columns.approvalStatus', kind: 'badge', sortable: true },
      { name: 'billingStatus', label: 'legal.collections.expenses.columns.billingStatus', kind: 'badge' },
    ],
    createRoles: OPERATIONS,
    deleteRoles: PARTNER,
    viewRoles: LEGAL_VIEW,
  },
  'retainer-transactions': {
    slug: 'retainer-transactions',
    label: 'legal.collections.retainerTransactions.label',
    singular: 'legal.collections.retainerTransactions.singular',
    description: 'legal.collections.retainerTransactions.description',
    group: 'legal.groups.finance',
    icon: 'landmark',
    titleField: 'notes',
    defaultSort: '-transactionDate',
    searchFields: ['notes'],
    filter: {
      name: 'transactionType',
      label: 'legal.filters.transactionType',
      options: ['deposit', 'deduction', 'refund'],
    },
    columns: [
      { name: 'transactionType', label: 'legal.collections.retainerTransactions.columns.transactionType', kind: 'badge', sortable: true },
      { name: 'matter', label: 'legal.collections.retainerTransactions.columns.matter', kind: 'relation' },
      { name: 'client', label: 'legal.collections.retainerTransactions.columns.client', kind: 'relation' },
      { name: 'amount', label: 'legal.collections.retainerTransactions.columns.amount', kind: 'money', sortable: true },
      { name: 'transactionDate', label: 'legal.collections.retainerTransactions.columns.transactionDate', kind: 'date', sortable: true },
      { name: 'paymentMethod', label: 'legal.collections.retainerTransactions.columns.paymentMethod', kind: 'badge' },
    ],
    createRoles: FINANCE,
    deleteRoles: PARTNER,
    viewRoles: FINANCE_VIEW,
  },
  users: {
    slug: 'users',
    label: 'legal.collections.users.label',
    singular: 'legal.collections.users.singular',
    description: 'legal.collections.users.description',
    group: 'legal.groups.settings',
    icon: 'user-cog',
    titleField: 'name',
    defaultSort: '-createdAt',
    searchFields: ['name', 'email'],
    filter: {
      name: 'role',
      label: 'legal.filters.role',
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
      { name: 'name', label: 'legal.collections.users.columns.name', kind: 'primary', sortable: true },
      { name: 'email', label: 'legal.collections.users.columns.email', kind: 'text' },
      { name: 'role', label: 'legal.collections.users.columns.role', kind: 'badge', sortable: true },
      { name: 'clientProfile', label: 'legal.collections.users.columns.clientProfile', kind: 'relation' },
      { name: 'createdAt', label: 'legal.collections.users.columns.createdAt', kind: 'date', sortable: true },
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
    locale?: string | null
  } = {},
): Promise<FormField[]> {
  const collection = getCollection(payload, slug)
  const fields = deriveFormFields(collection, slug, {
    includeStatus: true,
    includePassword: options.includePassword ?? (slug === 'users' && !options.id),
    locale: options.locale,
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
    slug === 'users'
      ? getUserAccessOptions(payload, user, context, context.locale)
      : Promise.resolve(undefined),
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
