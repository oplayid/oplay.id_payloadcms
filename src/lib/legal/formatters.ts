import { fieldLabel } from './dashboard'

const EMPTY = '—'

type DateInput = string | number | Date | null | undefined

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value === 'number') {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date
  }

  const text = value.trim()
  if (!text) return null

  // Tanggal tanpa waktu (YYYY-MM-DD) sebaiknya tidak bergeser karena timezone.
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(text)
  const date = new Date(isDateOnly ? `${text}T00:00:00` : text)

  return Number.isNaN(date.getTime()) ? null : date
}

export function formatIDR(value?: number | string | null): string {
  const numericValue = typeof value === 'number' ? value : Number(value ?? 0)
  const amount = Number.isFinite(numericValue) ? numericValue : 0

  return new Intl.NumberFormat('id-ID', {
    currency: 'IDR',
    maximumFractionDigits: 0,
    style: 'currency',
  }).format(amount)
}

export function formatDateID(value?: DateInput): string {
  const date = toDate(value)
  if (!date) return EMPTY

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export function formatDateTimeID(value?: DateInput): string {
  const date = toDate(value)
  if (!date) return EMPTY

  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
    minute: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

const statusLabels: Record<string, string> = {
  // Matters
  conflict_check: 'Pemeriksaan Konflik',
  open: 'Berjalan',
  on_hold: 'Ditunda',
  closed_won: 'Selesai — Menang',
  closed_lost: 'Selesai — Kalah',
  archived: 'Diarsipkan',
  // Invoices
  draft: 'Draf',
  sent: 'Terkirim',
  partially_paid: 'Dibayar Sebagian',
  paid: 'Lunas',
  overdue: 'Jatuh Tempo',
  void: 'Dibatalkan',
  // Activities / expenses
  submitted: 'Diajukan',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  unbilled: 'Belum Ditagih',
  invoiced: 'Sudah Ditagih',
  reimbursed: 'Sudah Diganti',
  // Tasks
  todo: 'Belum Dimulai',
  in_progress: 'Sedang Berjalan',
  review: 'Menunggu Tinjauan',
  done: 'Selesai',
  // Dockets
  hearing: 'Sidang',
  statutory_deadline: 'Tenggat Hukum',
  internal_deadline: 'Tenggat Internal',
  meeting: 'Rapat',
}

export function statusLabel(value?: string | null): string {
  if (value === null || value === undefined || String(value).trim() === '') return EMPTY
  const key = String(value)
  return statusLabels[key] ?? fieldLabel(key)
}

const matterTypeLabels: Record<string, string> = {
  litigation: 'Litigasi',
  non_litigation: 'Non-litigasi',
  pro_bono: 'Pro Bono',
}

export function matterTypeLabel(value?: string | null): string {
  if (value === null || value === undefined || String(value).trim() === '') return EMPTY
  const key = String(value)
  return matterTypeLabels[key] ?? fieldLabel(key)
}

const practiceAreaLabels: Record<string, string> = {
  perdata: 'Perdata',
  pidana: 'Pidana',
  tun: 'TUN',
  korporasi: 'Korporasi',
  haki: 'HAKI',
  ketenagakerjaan: 'Ketenagakerjaan',
  keluarga: 'Keluarga',
}

export function practiceAreaLabel(value?: string | null): string {
  if (value === null || value === undefined || String(value).trim() === '') return EMPTY
  const key = String(value)
  return practiceAreaLabels[key] ?? fieldLabel(key)
}
