/**
 * Label dan peta navigasi yang aman untuk klien pada ruang kerja internal.
 *
 * Berkas ini sengaja tidak mengimpor modus khusus peladen agar halaman peladen
 * dan komponen klien memakai kata-kata Bahasa Indonesia yang sama.
 */

import {
  getUserServiceRole,
  hasServiceRoleForTenant,
  isSuperAdmin,
  isTenantManager,
  SERVICE_MODULE_LABELS,
  type ServiceModule,
} from '@/access/legal/roles'


export const ROLE_LABELS: Record<string, string> = {
  superadmin: 'Pengelola platform',
  member: 'Anggota',
  managing_partner: 'Mitra pengelola',
  senior_associate: 'Pengacara senior',
  associate: 'Pengacara',
  paralegal: 'Asisten hukum',
  finance: 'Keuangan',
  direktur: 'Direktur',
  pengacara_publik: 'Pengacara publik',
  bendahara: 'Bendahara',
  administrasi: 'Administrasi',
  internship: 'Magang',
  lawfirm: 'Firma hukum',
  'legal-aid': 'Organisasi bantuan hukum (LBH/OBH)',
  client: 'Klien',
  owner: 'Pengelola utama',
  branch_manager: 'Pengelola cabang',
  editor: 'Penyunting',
  marketing: 'Pemasaran',
  staff: 'Staf',
  manager: 'Pengelola (lawas)',
  viewer: 'Pembaca',
  none: 'Tanpa akses',
}

const EXTRA_LABELS: Record<string, string> = {
  // Label kolom yang belum tercakup oleh statusLabel() pada formatters.ts
  individual: 'Perorangan',
  company: 'Badan Hukum',
  corporation: 'Badan Hukum',
  government: 'Instansi Pemerintah',
  government_institution: 'Instansi Pemerintah',
  client: 'Klien',
  opposing_party: 'Pihak Lawan',
  witness: 'Saksi',
  court_official: 'Pejabat Pengadilan',
  notary: 'Notaris',
  expert: 'Ahli',
  other: 'Lainnya',
  litigation: 'Litigasi',
  non_litigation: 'Non-litigasi',
  pro_bono: 'Pro Bono',
  hourly: 'Per Jam',
  flat_fee: 'Tarif Tetap',
  retainer: 'Honorarium Tetap',
  deposit: 'Setoran',
  deduction: 'Potongan',
  refund: 'Pengembalian',
  bank_transfer: 'Transfer Bank',
  virtual_account: 'Rekening Virtual',
  cash: 'Tunai',
  invoice_offset: 'Potong Tagihan',
  power_of_attorney: 'Surat Kuasa',
  pleading: 'Surat Plaidoi',
  evidence: 'Alat Bukti',
  court_decision: 'Putusan Pengadilan',
  contract: 'Kontrak',
  correspondence: 'Korespondensi',
  court_fee: 'Biaya Pengadilan',
  stamp_duty: 'Bea Meterai',
  travel_accommodation: 'Perjalanan & Akomodasi',
  courier_notary: 'Kurir & Notaris',
  expert_witness: 'Ahli / Saksi',
  drafting: 'Penyusunan Dokumen',
  court_hearing: 'Sidang Pengadilan',
  client_meeting: 'Rapat Klien',
  legal_research: 'Riset Hukum',
  correspondence_internal: 'Korespondensi',
  administration: 'Administrasi',
  low: 'Rendah',
  medium: 'Sedang',
  high: 'Tinggi',
  urgent: 'Mendesak',
  refunded: 'Dikembalikan',
}

/** Label Bahasa Indonesia untuk nama kolom Payload pada formulir, tabel, dan detail. */
const FIELD_LABELS: Record<string, string> = {
  alt: 'Teks Alternatif',
  activityType: 'Jenis Aktivitas',
  address: 'Alamat',
  amount: 'Jumlah',
  amountPaid: 'Jumlah Dibayar',
  appliedRate: 'Tarif Terpakai',
  approvalStatus: 'Status Persetujuan',
  assignedBy: 'Ditugaskan Oleh',
  assignedTeam: 'Tim Penanggung Jawab',
  assignedTo: 'Ditugaskan Kepada',
  balanceDue: 'Sisa Tagihan',
  billedActivities: 'Aktivitas Ditagihkan',
  billedExpenses: 'Biaya Ditagihkan',
  billingMethod: 'Metode Penagihan',
  billingStatus: 'Status Penagihan',
  caseRegisterNumber: 'Nomor Register Perkara',
  category: 'Kategori',
  client: 'Klien',
  clientProfile: 'Profil Klien',
  courtDetails: 'Detail Pengadilan',
  courtName: 'Nama Pengadilan',
  currentStage: 'Tahap Saat Ini',
  date: 'Tanggal',
  description: 'Keterangan',
  documentCategory: 'Kategori Dokumen',
  documentNumber: 'Nomor Dokumen',
  dueDate: 'Jatuh Tempo',
  durationHours: 'Durasi (Jam)',
  email: 'Email',
  entityType: 'Jenis Entitas',
  eventType: 'Jenis Acara',
  filename: 'Nama Berkas',
  fullName: 'Nama Lengkap',
  hourlyRate: 'Tarif Per Jam',
  identityNumber: 'Nomor Identitas',
  incidentDate: 'Tanggal Kejadian',
  invoiceNumber: 'Nomor Tagihan',
  isBillable: 'Dapat Ditagih',
  isReimbursable: 'Dapat Diganti',
  isSharedWithClient: 'Dibagikan ke Klien',
  isVisibleToClient: 'Terlihat oleh Klien',
  issueDate: 'Tanggal Terbit',
  leadLawyer: 'Pengacara Utama',
  location: 'Lokasi',
  matter: 'Perkara',
  matterNumber: 'Nomor Perkara',
  matterType: 'Jenis Perkara',
  manualAmount: 'Jumlah Manual',
  name: 'Nama',
  notes: 'Catatan',
  opposingParties: 'Pihak Lawan',
  password: 'Kata Sandi',
  paymentMethod: 'Metode Pembayaran',
  phone: 'Telepon',
  phoneNumber: 'Nomor Telepon',
  pic: 'Penanggung Jawab',
  picName: 'Nama Penanggung Jawab',
  practiceArea: 'Bidang Hukum',
  priority: 'Prioritas',
  receipt: 'Bukti Pembayaran',
  referenceInvoice: 'Tagihan Terkait',
  reminderSent: 'Pengingat Terkirim',
  retainerApplied: 'Potongan Honorarium',
  retainerBalance: 'Saldo Honorarium',
  role: 'Peran',
  startDateTime: 'Waktu Mulai',
  status: 'Status',
  subtotal: 'Subtotal',
  taxAmount: 'Jumlah PPN',
  taxPercentage: 'Persentase PPN',
  timelineUpdates: 'Pembaruan Kronologi',
  title: 'Judul',
  totalAmount: 'Total Tagihan',
  transactionDate: 'Tanggal Transaksi',
  transactionType: 'Jenis Transaksi',
  uploadedBy: 'Diunggah Oleh',
  url: 'Tautan',
  user: 'Pengguna',
}

export function fieldLabel(value?: string | null): string {
  if (!value) return '—'
  const key = String(value)
  if (SERVICE_MODULE_LABELS[key as ServiceModule]) return SERVICE_MODULE_LABELS[key as ServiceModule]
  if (ROLE_LABELS[key]) return ROLE_LABELS[key]
  if (EXTRA_LABELS[key]) return EXTRA_LABELS[key]
  if (FIELD_LABELS[key]) return FIELD_LABELS[key]

  return key
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/gu, (character) => character.toUpperCase())
}

/** Label sederhana untuk relasi Payload (ID atau dokumen yang sudah diisi). */
export function relationLabel(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  if (typeof value === 'object') {
    const doc = value as Record<string, unknown>
    for (const key of ['title', 'fullName', 'name', 'description', 'invoiceNumber', 'filename', 'documentNumber']) {
      if (typeof doc[key] === 'string' && doc[key]) return doc[key] as string
    }
    if (doc.id !== undefined) return String(doc.id)
  }
  return '—'
}

export function initials(name?: string | null): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return '?'
  return `${parts[0][0] ?? ''}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`.toUpperCase()
}

/** Kelas warna semantik untuk lencana status. */
export function badgeTone(value?: string | null): string {
  const key = String(value ?? '').toLowerCase()
  if (['approved', 'paid', 'done', 'open', 'closed_won', 'sent'].includes(key)) {
    return 'bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:ring-zinc-100'
  }
  if (['rejected', 'overdue', 'void', 'closed_lost', 'urgent'].includes(key)) {
    return 'border border-zinc-400 bg-transparent text-zinc-900 ring-0 dark:border-zinc-600 dark:text-zinc-100'
  }
  if (['submitted', 'invoiced', 'partially_paid', 'in_progress', 'review', 'on_hold'].includes(key)) {
    return 'bg-zinc-200 text-zinc-800 ring-zinc-300 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700'
  }
  if (['draft', 'todo', 'conflict_check', 'unbilled', 'archived'].includes(key)) {
    return 'bg-zinc-100 text-zinc-500 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-400 dark:ring-zinc-800'
  }
  return 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:ring-zinc-700'
}

export type TenantModule = 'web-builder' | 'legal-cases' | 'ecommerce-catalog'

export type NavItem = {
  href: string
  label: string
  icon: string
  badge?: string
  module?: TenantModule
  roles?: string[]
  hiddenRoles?: string[]
  superadminOnly?: boolean
  tenantManagerOnly?: boolean
  indent?: boolean
}

export type NavGroup = {
  label: string
  items: NavItem[]
  module?: TenantModule
  roles?: string[]
  hiddenRoles?: string[]
  superadminOnly?: boolean
  tenantManagerOnly?: boolean
}

/**
 * Peran layanan memakai satu nama per kategori: `editor` untuk Web Builder dan
 * `marketing` untuk E-Commerce Katalog. Legal tetap memakai banyak peran.
 * Pengelola platform, pengelola utama, dan pengelola cabang mendapat peran layanan
 * otomatis lewat `getUserServiceGrant`.
 */
const WEB_MENU_ROLES = ['editor']
const CATALOG_MENU_ROLES = ['marketing']
const LEGAL_MENU_ROLES = [
  'managing_partner',
  'direktur',
  'senior_associate',
  'associate',
  'pengacara_publik',
  'paralegal',
  'finance',
  'bendahara',
  'viewer',
  'administrasi',
]
const LEGAL_CALENDAR_ROLES = [...LEGAL_MENU_ROLES, 'internship']
const LEGAL_ADMIN_HIDDEN_ROLES = ['administrasi', 'internship']
const FINANCE_HIDDEN_ROLES = ['associate', 'paralegal', 'administrasi', 'internship']

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Ringkasan',
    items: [
      { href: '/dashboard', icon: 'layout-dashboard', label: 'Ikhtisar' },
      {
        href: '/dashboard/calendar',
        icon: 'calendar-days',
        label: 'Kalender Sidang',
        module: 'legal-cases',
        roles: LEGAL_CALENDAR_ROLES,
      },
      {
        href: '/dashboard/conflict-check',
        icon: 'shield-check',
        label: 'Cek Benturan',
        module: 'legal-cases',
        roles: LEGAL_MENU_ROLES,
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      },
    ],
  },
  {
    label: 'Web Builder',
    module: 'web-builder',
    roles: WEB_MENU_ROLES,
    items: [
      { href: '/dashboard/collections/pages', icon: 'globe', label: 'Halaman' },
      { href: '/dashboard/collections/posts', icon: 'file-text', label: 'Artikel' },
      { href: '/dashboard/collections/events', icon: 'calendar-days', label: 'Acara' },
      { href: '/dashboard/collections/members', icon: 'users', label: 'Anggota' },
      { href: '/dashboard/collections/branches', icon: 'git-branch', label: 'Cabang' },
      { href: '/dashboard/collections/media', icon: 'image', label: 'Media' },
      { href: '/dashboard/collections/redirects', icon: 'corner-up-right', label: 'Redirect' },
      { href: '/dashboard/collections/guests', icon: 'user-round', label: 'Tamu Undangan' },
    ],
  },
  {
    label: 'Legal Management',
    module: 'legal-cases',
    roles: LEGAL_MENU_ROLES,
    items: [
      { href: '/dashboard/collections/matters', icon: 'briefcase', label: 'Perkara' },
      { href: '/dashboard/collections/contacts', icon: 'users', label: 'Kontak' },
      { href: '/dashboard/collections/dockets', icon: 'calendar-clock', label: 'Agenda Sidang' },
      {
        href: '/dashboard/collections/legal-documents',
        icon: 'folder-open',
        label: 'Dokumen',
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      },
      {
        href: '/dashboard/collections/tasks',
        icon: 'list-checks',
        label: 'Tugas',
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      },
      {
        href: '/dashboard/collections/activities',
        icon: 'clock',
        label: 'Catatan Waktu',
        hiddenRoles: LEGAL_ADMIN_HIDDEN_ROLES,
      },
      {
        href: '/dashboard/collections/invoices',
        icon: 'receipt',
        label: 'Tagihan',
        hiddenRoles: FINANCE_HIDDEN_ROLES,
        indent: true,
      },
      {
        href: '/dashboard/collections/expenses',
        icon: 'wallet',
        label: 'Biaya',
        hiddenRoles: FINANCE_HIDDEN_ROLES,
        indent: true,
      },
      {
        href: '/dashboard/collections/retainer-transactions',
        icon: 'landmark',
        label: 'Honorarium',
        hiddenRoles: FINANCE_HIDDEN_ROLES,
        indent: true,
      },
    ],
  },
  {
    label: 'E-Commerce Katalog',
    module: 'ecommerce-catalog',
    roles: CATALOG_MENU_ROLES,
    items: [
      { href: '/dashboard/collections/products', icon: 'package', label: 'Produk' },
      { href: '/dashboard/collections/product-categories', icon: 'tags', label: 'Kategori Produk' },
      { href: '/dashboard/collections/catalog-inquiries', icon: 'inbox', label: 'Pertanyaan Masuk' },
    ],
  },
  {
    label: 'Platform',
    superadminOnly: true,
    items: [
      {
        href: '/dashboard/collections/tenants',
        icon: 'settings',
        label: 'Identitas Tenant',
      },
      {
        href: '/dashboard/collections/templates',
        icon: 'layout-template',
        label: 'Template Situs',
      },
      {
        href: '/dashboard/collections/themes',
        icon: 'palette',
        label: 'Tema',
      },
      {
        href: '/dashboard/site-settings',
        icon: 'settings',
        label: 'Pengaturan Situs',
      },
      {
        href: '/dashboard/platform/impersonation',
        icon: 'user-cog',
        label: 'Impersonasi Tenant',
      },
    ],
  },
  {
    label: 'Pengaturan',
    items: [
      {
        href: '/dashboard/collections/users',
        icon: 'user-cog',
        label: 'Pengguna',
        tenantManagerOnly: true,
      },
    ],
  },
]

function roleAllowed(
  user: unknown,
  item: NavItem | NavGroup,
  module?: ServiceModule,
  tenantID?: string | null,
  branchID?: string | null,
): boolean {
  if (item.superadminOnly && !isSuperAdmin(user)) return false
  if (
    item.tenantManagerOnly &&
    !isSuperAdmin(user) &&
    !isTenantManager(user, tenantID, branchID)
  ) {
    return false
  }

  if (item.roles) {
    const allowed = module
      ? hasServiceRoleForTenant(user, module, item.roles, tenantID, branchID)
      : item.roles.includes(String((user as { role?: unknown } | null)?.role ?? ''))
    if (!allowed) return false
  }

  const currentRole = module
    ? getUserServiceRole(user, module, tenantID, branchID)
    : (user as { role?: unknown } | null)?.role
  if (currentRole && item.hiddenRoles?.includes(String(currentRole))) return false

  return true
}

/**
 * Menu dasbor mengikuti modul aktif ruang kerja dan peran per kategori layanan.
 * Pengelola platform mendapat menu kendali terlepas dari ruang kerja, tetapi menu
 * layanan tetap mengikuti modul yang ia aktifkan pada ruang kerja aktif.
 */
export function getVisibleNavGroups(
  enabledModules: readonly unknown[] | string | null | undefined,
  userOrRole?: unknown,
  tenantID?: string | null,
  branchID?: string | null,
): NavGroup[] {
  const modules = Array.isArray(enabledModules)
    ? enabledModules.map(String)
    : typeof enabledModules === 'string'
      ? [enabledModules]
      : []
  const user =
    typeof userOrRole === 'string'
      ? { role: userOrRole }
      : (userOrRole ?? {}) as Record<string, unknown>
  const moduleEnabled = (module: string) => modules.includes(module)

  return NAV_GROUPS.flatMap((group) => {
    const groupModule = (group.module as ServiceModule | undefined) ?? undefined
    if (group.module && !moduleEnabled(group.module)) return []
    if (!roleAllowed(user, group, groupModule, tenantID, branchID)) return []

    const items = group.items.filter((item) => {
      const itemModule = (item.module as ServiceModule | undefined) ?? groupModule
      if (item.module && !moduleEnabled(item.module)) return false
      return roleAllowed(user, item, itemModule, tenantID, branchID)
    })
    return items.length > 0 ? [{ ...group, items }] : []
  })
}

export function pageTitleFromPath(pathname: string, groups: NavGroup[] = NAV_GROUPS): string {
  if (pathname === '/dashboard') return 'Ikhtisar'
  for (const group of groups) {
    const match = group.items.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    if (match) return match.label
  }
  return 'Ruang Kerja'
}

export function isNavActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard'
  return pathname === href || pathname.startsWith(`${href}/`)
}
