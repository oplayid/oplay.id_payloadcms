import 'server-only'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload, type PayloadRequest, type Where } from 'payload'

import { getUserTenantIDs } from '@/access'
import {
  canSwitchBranch,
  getServiceAccessibleBranchIDs,
  getUserAccessibleBranchIDs,
  getUserServiceGrant,
  getUserServiceGrants,
  type ServiceModule,
} from '@/access/legal/roles'
import {
  DASHBOARD_LOCALE_COOKIE,
  normalizeDashboardLocale,
  type DashboardLocale,
} from '@/lib/dashboardLocale'
import {
  dateOnlyToPayloadISOString,
  isDateTimeFieldName,
  resolveTenantTimezone,
  zonedInputToISOString,
} from '@/lib/datetime'
import { translate } from '@/i18n/messages'
import { fieldLabel } from '@/lib/legal/dashboard'
import { syncUserAccessRows } from '@/lib/platform/membershipMirror'
import { resolveTenantByHost } from '@/lib/webbuilder/resolveTenantByHost'
import { THEME_TEMPLATE, validateThemeData } from '@/lib/webbuilder/themeSchema'

export type ActionResult =
  | { ok: true; id?: string; message?: string }
  | { ok: false; error: string }

export type DashboardFieldType =
  | 'text'
  | 'textMany'
  | 'textarea'
  | 'number'
  | 'date'
  | 'select'
  | 'selectMany'
  | 'checkbox'
  | 'email'
  | 'password'
  | 'relationship'
  | 'json'
  | 'richText'
  | 'code'
  | 'upload'
  | 'uploadFile'
  | 'point'
  | 'advanced'
  | 'array'
  | 'blocks'

export type DashboardBlockSchema = {
  type: string
  label: string
  fields: DashboardFieldView[]
}

export type DashboardFieldView = {
  name: string
  label: string
  type: DashboardFieldType
  required: boolean
  readOnly: boolean
  options?: string[]
  relationTo?: string
  hasMany?: boolean
  min?: number
  max?: number
  defaultValue?: unknown
  description?: string
  /** Template JSON yang bisa dipakai pengguna untuk mengisi field kompleks. */
  jsonTemplate?: string
  system: boolean
  blockSchemas?: DashboardBlockSchema[]
  /** Skema satu baris untuk field `array` dari Payload. */
  itemFields?: DashboardFieldView[]
}

export type DashboardTenantContext = {
  /** Null hanya untuk superadmin/root atau pengguna tanpa tenant. */
  tenantID: string | null
  /** Cabang aktif. Null = domain utama / seluruh cabang yang diizinkan. */
  branchID: string | null
  /** Host tenant dikenal, tetapi user tidak menjadi anggotanya. */
  blocked: boolean
  /** Locale yang dipakai untuk baca/tulis Local API dashboard. */
  locale: DashboardLocale
  /** Zona waktu tenant (fallback `Asia/Jakarta`) untuk input tanggal/jam. */
  timeZone: string
  req: Partial<PayloadRequest>
}

/**
 * Adapter Mongo menautkan sesi transaksi ke objek `req`. Query baca dashboard
 * memakai `context.req` yang sama, jadi req itu tidak boleh dipakai ulang untuk
 * mutation: sesi transaksinya sudah ditutup. Setiap operasi tulis harus
 * menerima req baru dengan header yang sama.
 */
export function freshDashboardRequest(
  context: DashboardTenantContext,
): Partial<PayloadRequest> {
  return { headers: context.req.headers ? new Headers(context.req.headers) : new Headers() }
}

/**
 * Koleksi yang sengaja di-scope oleh plugin multi-tenant. Dipakai dashboard
 * untuk menambahkan filter tenant pada Local API dan mengisi field `tenant`
 * saat membuat dokumen baru.
 */
export const TENANT_SCOPED_COLLECTIONS = new Set([
  'pages',
  'posts',
  'members',
  'branches',
  'events',
  'guests',
  'media',
  'redirects',
  'contacts',
  'matters',
  'activities',
  'dockets',
  'legal-documents',
  'invoices',
  'tasks',
  'expenses',
  'retainer-transactions',
  'product-categories',
  'products',
  'catalog-inquiries',
])

/** Koleksi yang mendapat field `branch` dan filter cabang di dashboard. */
const BRANCH_SCOPE_BY_COLLECTION: Record<string, ServiceModule> = {
  pages: 'web-builder',
  posts: 'web-builder',
  members: 'web-builder',
  branches: 'web-builder',
  events: 'web-builder',
  guests: 'web-builder',
  media: 'web-builder',
  redirects: 'web-builder',
  contacts: 'legal-cases',
  matters: 'legal-cases',
  activities: 'legal-cases',
  dockets: 'legal-cases',
  'legal-documents': 'legal-cases',
  invoices: 'legal-cases',
  tasks: 'legal-cases',
  expenses: 'legal-cases',
  'retainer-transactions': 'legal-cases',
  'product-categories': 'ecommerce-catalog',
  products: 'ecommerce-catalog',
  'catalog-inquiries': 'ecommerce-catalog',
}

export function branchModuleForCollection(slug: string): ServiceModule | null {
  return BRANCH_SCOPE_BY_COLLECTION[slug] ?? null
}

const SYSTEM_FIELDS = new Set([
  'id',
  'createdAt',
  'updatedAt',
  '_status',
  'sizes',
  'url',
  'filename',
  'mimeType',
  'filesize',
  'width',
  'height',
  'tenant',
  'salt',
  'hash',
  'resetPasswordToken',
  'resetPasswordExpiration',
  'resetPasswordRequestedAt',
  'loginAttempts',
  'lockUntil',
  'sessions',
  'verified',
  'verify',
])

const COMPLEX_TYPES = new Set([
  'array',
  'blocks',
  'richText',
  'json',
  'upload',
  'point',
  'join',
])

/** Ambil konfigurasi koleksi dari Payload instance (plugin sudah diterapkan). */
export function getCollection(payload: any, slug: string): any {
  return payload?.collections?.[slug]?.config ?? null
}

function labelText(value: unknown, locale?: string | null): string {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    const chosen =
      record[locale === 'en' ? 'en' : 'id'] ?? record.id ?? record.en ?? record['en-US']
    return typeof chosen === 'string' ? chosen : ''
  }
  return typeof value === 'string' ? value : ''
}

function humanize(value: string, locale?: string | null): string {
  return fieldLabel(value, locale) || value
}

function flattenFields(
  fields: any[],
  prefix = '',
  locale?: string | null,
): DashboardFieldView[] {
  const result: DashboardFieldView[] = []

  for (const field of fields ?? []) {
    if (!field || field.hidden || field.admin?.hidden || field.admin?.disabled) continue

    // row / collapsible tidak punya nama data, hanya wadah field.
    if (!field.name && Array.isArray(field.fields)) {
      result.push(...flattenFields(field.fields, prefix, locale))
      continue
    }
    // Payload menyimpan tabs di `field.tabs`, bukan di `field.fields`. Tab
    // bernama menambah prefix data; tab tanpa nama hanya wadah visual.
    if (Array.isArray(field.tabs)) {
      for (const tab of field.tabs) {
        const tabPrefix = tab.name ? `${prefix}${tab.name}.` : prefix
        result.push(...flattenFields(tab.fields ?? [], tabPrefix, locale))
      }
      continue
    }
    if (field.type === 'row' && Array.isArray(field.fields)) {
      result.push(...flattenFields(field.fields, prefix, locale))
      continue
    }

    const name = field.name ? `${prefix}${field.name}` : ''
    if (!name || SYSTEM_FIELDS.has(name)) continue

    if (['group', 'tabs'].includes(field.type) && Array.isArray(field.fields)) {
      result.push(...flattenFields(field.fields, `${name}.`, locale))
      continue
    }

    const label = humanize(labelText(field.label, locale) || name.split('.').pop() || name, locale)
    const description = labelText(field.admin?.description, locale) || undefined
    const readOnly = Boolean(field.admin?.readOnly)
    const defaultValue = field.defaultValue

    if (field.type === 'blocks') {
      const blockSchemas: DashboardBlockSchema[] = (Array.isArray(field.blocks) ? field.blocks : [])
        .filter((block: any) => Boolean(block?.slug))
        .map((block: any) => ({
          type: String(block.slug),
          label:
            labelText(block.labels?.singular, locale) ||
            labelText(block.labels, locale) ||
            labelText(block.label, locale) ||
            String(block.slug),
          fields: flattenFields(block.fields ?? [], '', locale),
        }))

      result.push({
        name,
        label,
        type: 'blocks',
        required: Boolean(field.required),
        readOnly,
        hasMany: true,
        description,
        defaultValue,
        system: false,
        blockSchemas,
      })
      continue
    }

    // Array dirender sebagai baris yang bisa ditambah/diurut, termasuk array
    // di dalam blok. Skema barisnya dipakai ulang oleh coercion dan UI.
    if (field.type === 'array' && Array.isArray(field.fields)) {
      result.push({
        name,
        label,
        type: 'array',
        required: Boolean(field.required),
        readOnly,
        hasMany: true,
        description,
        defaultValue,
        system: false,
        itemFields: flattenFields(field.fields, '', locale),
      })
      continue
    }

    if (field.type === 'code') {
      result.push({
        name,
        label,
        type: 'code',
        required: Boolean(field.required),
        readOnly,
        description,
        defaultValue,
        system: readOnly,
      })
      continue
    }

    if (COMPLEX_TYPES.has(field.type)) {
      const type: DashboardFieldType =
        field.type === 'richText'
          ? 'richText'
          : field.type === 'upload'
            ? 'upload'
            : field.type === 'point'
              ? 'point'
              : 'json'
      result.push({
        name,
        label,
        type,
        required: Boolean(field.required),
        readOnly,
        relationTo: field.relationTo ? String(field.relationTo) : undefined,
        hasMany: Boolean(field.hasMany),
        description,
        defaultValue,
        system: false,
      })
      continue
    }

    if (field.type === 'join' || field.virtual || field.type === 'virtual') continue

    let type: DashboardFieldType = field.type as DashboardFieldType
    if (field.type === 'text' && field.hasMany) type = 'textMany'
    if (field.type === 'select') type = field.hasMany ? 'selectMany' : 'select'
    if (field.type === 'relationship') type = 'relationship'

    if (!['text', 'textMany', 'textarea', 'number', 'date', 'select', 'selectMany', 'checkbox', 'email', 'password', 'relationship'].includes(type)) {
      type = 'advanced'
    }

    result.push({
      name,
      label,
      type,
      required: Boolean(field.required) && !readOnly,
      readOnly,
      options: Array.isArray(field.options)
        ? field.options.map((option: any) =>
            typeof option === 'string' ? option : String(option?.value ?? ''),
          )
        : undefined,
      relationTo: field.relationTo ? String(field.relationTo) : undefined,
      hasMany: Boolean(field.hasMany),
      min: typeof field.min === 'number' ? field.min : undefined,
      max: typeof field.max === 'number' ? field.max : undefined,
      defaultValue,
      description,
      system: readOnly || type === 'advanced',
    })
  }

  return result
}

/** Derive editable fields directly from the live Payload collection config. */
export function deriveFormFields(
  collection: any,
  slug: string,
  options: {
    includePassword?: boolean
    includeStatus?: boolean
    locale?: string | null
  } = {},
): DashboardFieldView[] {
  const locale = options.locale ?? undefined
  const fields = flattenFields(collection?.fields ?? [], '', locale)

  if (slug === 'themes') {
    for (const field of fields) {
      if (field.name === 'themeData') {
        field.jsonTemplate = JSON.stringify(THEME_TEMPLATE, null, 2)
      }
    }
  }

  if (collection?.upload) {
    fields.unshift({
      name: '__file',
      label: translate(locale, 'admin.fields.file.label'),
      type: 'uploadFile',
      required: false,
      readOnly: false,
      description: translate(locale, 'admin.fields.file.description'),
      system: false,
    })
  }

  if (options.includeStatus && collection?.versions?.drafts) {
    fields.push({
      name: '_status',
      label: translate(locale, 'admin.fields.publicationStatus.label'),
      type: 'select',
      required: false,
      readOnly: false,
      options: ['draft', 'published'],
      description: translate(locale, 'admin.fields.publicationStatus.description'),
      system: false,
    })
  }

  if (slug === 'users' && options.includePassword) {
    const synthetic: DashboardFieldView[] = []
    if (!fields.some((field) => field.name === 'password')) {
      synthetic.push({
        name: 'password',
        label: translate(locale, 'admin.fields.password.label'),
        type: 'password',
        required: true,
        readOnly: false,
        description: translate(locale, 'admin.fields.password.description'),
        system: false,
      })
    }
    // Koleksi auth Payload sudah menambahkan `email` secara otomatis. Jangan
    // duplikasi field itu — React akan menolak key ganda dan nilai email yang
    // diketik bisa tertimpa oleh field sintetis.
    if (!fields.some((field) => field.name === 'email')) {
      synthetic.push({
        name: 'email',
        label: translate(locale, 'admin.fields.email.label'),
        type: 'email',
        required: true,
        readOnly: false,
        system: false,
      })
    }
    fields.unshift(...synthetic)
  }

  // Pertahankan satu field per nama data. Field group/row yang termasuk dapat
  // menghasilkan nama yang sama bila skema berkembang; key React harus unik.
  const seen = new Set<string>()
  return fields.filter((field) => {
    if (seen.has(field.name)) return false
    seen.add(field.name)
    return true
  })
}

/** Kumpulkan semua `relationTo`, termasuk field di dalam blok dan array. */
export function collectDashboardRelationNames(fields: DashboardFieldView[]): string[] {
  const names = new Set<string>()
  const visit = (items: DashboardFieldView[]) => {
    for (const field of items) {
      if (field.relationTo) names.add(field.relationTo)
      for (const schema of field.blockSchemas ?? []) visit(schema.fields)
      if (field.itemFields) visit(field.itemFields)
    }
  }
  visit(fields)
  return [...names]
}

/** Baca nilai bersarang (contoh `branding.brandName`) dari dokumen. */
export function getNestedValue(source: unknown, path: string): unknown {
  if (!source || typeof source !== 'object') return undefined
  let current: any = source
  for (const part of path.split('.')) {
    if (current === null || current === undefined) return undefined
    current = current[part]
  }
  return current
}

function setNestedValue(target: Record<string, any>, path: string, value: unknown): void {
  const parts = path.split('.')
  let cursor = target
  parts.forEach((part, index) => {
    if (index === parts.length - 1) {
      cursor[part] = value
      return
    }
    if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) {
      cursor[part] = {}
    }
    cursor = cursor[part]
  })
}

function deleteNestedValue(target: Record<string, any>, path: string): void {
  const parts = path.split('.')
  let cursor: any = target
  for (const part of parts.slice(0, -1)) {
    if (!cursor || typeof cursor !== 'object') return
    cursor = cursor[part]
  }
  if (cursor && typeof cursor === 'object') delete cursor[parts[parts.length - 1]]
}

function parseJSONValue(name: string, raw: unknown): unknown {
  // Kosong berarti "jangan ubah", bukan "hapus". buildDashboardData akan
  // melewati undefined, sehingga nilai lama tetap tersimpan.
  if (raw === null || raw === undefined || raw === '') return undefined
  if (typeof raw !== 'string') return raw
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error(`${name} harus berupa JSON yang valid.`)
  }
}

/** Konversi nilai form menjadi tipe data Payload. Melempar error yang ramah user. */
export function coerceFieldValue(
  field: DashboardFieldView,
  raw: unknown,
  fieldName = field.name,
  timeZone?: string,
): unknown {
  if (fieldName === '__file') return undefined

  switch (field.type) {
    case 'checkbox':
      return raw === true || raw === 'true' || raw === 'on' || raw === 1 || raw === '1'
    case 'number': {
      if (raw === '' || raw === null || raw === undefined) return undefined
      const parsed = Number(raw)
      if (!Number.isFinite(parsed)) {
        throw new Error(`Kolom ${field.label} harus berupa angka.`)
      }
      return parsed
    }
    case 'textMany': {
      if (Array.isArray(raw)) return raw.map((entry) => String(entry).trim()).filter(Boolean)
      if (typeof raw !== 'string' || !raw.trim()) return []
      return raw
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    }
    case 'selectMany':
      return Array.isArray(raw) ? raw.map(String) : []
    case 'blocks': {
      const parsed = typeof raw === 'string' ? parseJSONValue(field.label, raw) : raw
      if (parsed === undefined) return undefined
      if (!Array.isArray(parsed)) {
        throw new Error(`Kolom ${field.label} harus berupa daftar blok.`)
      }

      return parsed.map((entry: unknown, index: number) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new Error(`Blok ke-${index + 1} pada kolom ${field.label} tidak valid.`)
        }
        const original = entry as Record<string, any>
        const blockType = String(original.blockType ?? original.type ?? '')
        const schema = field.blockSchemas?.find((item) => item.type === blockType)
        if (!blockType || !schema) {
          throw new Error(`Jenis blok pada blok ke-${index + 1} tidak dikenal.`)
        }

        // Pertahankan field bawaan/field tersembunyi dari dokumen lama, lalu
        // tulis ulang hanya field yang memang dieditor di dashboard.
        const clean: Record<string, any> = { ...original }
        delete clean.__key
        delete clean.__open
        clean.blockType = blockType

        for (const nested of schema.fields) {
          if (nested.system || nested.readOnly || nested.name === '__file') continue
          const nestedValue = getNestedValue(original, nested.name)
          if (nestedValue === undefined) continue
          const coerced = coerceFieldValue(nested, nestedValue, nested.name, timeZone)
          if (coerced === undefined) {
            deleteNestedValue(clean, nested.name)
            continue
          }
          if (nested.required && isEmpty(coerced)) {
            throw new Error(`Blok ${schema.label}: kolom ${nested.label} wajib diisi.`)
          }
          setNestedValue(clean, nested.name, coerced)
        }

        return clean
      })
    }
    case 'array': {
      const parsed = typeof raw === 'string' ? parseJSONValue(field.label, raw) : raw
      if (parsed === undefined) return undefined
      if (!Array.isArray(parsed)) {
        throw new Error(`Kolom ${field.label} harus berupa daftar data.`)
      }

      const itemFields = field.itemFields ?? []
      return parsed.map((entry: unknown, index: number) => {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          throw new Error(`Data ke-${index + 1} pada kolom ${field.label} tidak valid.`)
        }
        const original = entry as Record<string, any>
        const clean: Record<string, any> = { ...original }
        delete clean.__key
        delete clean.__open

        for (const nested of itemFields) {
          if (nested.system || nested.readOnly || nested.name === '__file') continue
          const nestedValue = getNestedValue(original, nested.name)
          if (nestedValue === undefined) continue
          const coerced = coerceFieldValue(nested, nestedValue, nested.name, timeZone)
          if (coerced === undefined) {
            deleteNestedValue(clean, nested.name)
            continue
          }
          if (nested.required && isEmpty(coerced)) {
            throw new Error(`Data ke-${index + 1}: kolom ${nested.label} wajib diisi.`)
          }
          setNestedValue(clean, nested.name, coerced)
        }

        return clean
      })
    }
    case 'relationship':
    case 'upload':
      if (field.hasMany) return Array.isArray(raw) ? raw.map(String).filter(Boolean) : []
      return raw === '' || raw === null || raw === undefined ? null : String(raw)
    case 'code':
      // Field `code` berisi CSS/JS/HTML mentah, bukan JSON.
      return raw === '' || raw === null || raw === undefined ? undefined : String(raw)
    case 'point': {
      if (raw === '' || raw === null || raw === undefined) return undefined
      const parsed = typeof raw === 'string' ? parseJSONValue(field.label, raw) : raw
      if (!Array.isArray(parsed) || parsed.length !== 2) {
        throw new Error(`Kolom ${field.label} harus berupa dua angka.`)
      }
      const coordinates = parsed.map((entry) => Number(entry))
      if (coordinates.some((entry) => !Number.isFinite(entry))) {
        throw new Error(`Kolom ${field.label} harus berupa dua angka.`)
      }
      return coordinates
    }
    case 'json': {
      const parsed = parseJSONValue(field.label, raw)
      if (parsed === undefined) return undefined
      if (field.name === 'themeData') {
        const error = validateThemeData(parsed)
        if (error) throw new Error(`Kolom ${field.label}: ${error}`)
      }
      return parsed
    }
    case 'richText': {
      const parsed = parseJSONValue(field.label, raw)
      if (parsed === undefined) return undefined
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        !('root' in (parsed as Record<string, unknown>)) ||
        typeof (parsed as Record<string, unknown>).root !== 'object'
      ) {
        throw new Error(`Kolom ${field.label} harus berupa JSON Lexical yang valid.`)
      }
      return parsed
    }
    case 'date': {
      if (raw === '' || raw === null || raw === undefined) return null
      if (typeof raw !== 'string') return raw

      const text = raw.trim()
      if (!text) return null

      // Nilai `datetime-local` dari form adalah waktu dinding pada zona tenant.
      if (isDateTimeFieldName(field.name)) {
        return zonedInputToISOString(text, timeZone) ?? text
      }

      // Tanggal tanpa jam disimpan sebagai 12:00Z (kanonik Payload dayOnly)
      // agar tanggal tidak bergeser di zona mana pun.
      return dateOnlyToPayloadISOString(text) ?? text
    }
    default:
      return raw === '' ? null : raw
  }
}

function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true
  if (typeof value === 'string') return value.trim() === ''
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === 'object') return Object.keys(value as Record<string, unknown>).length === 0
  return false
}

/** Bangun payload data Payload dari nilai form, termasuk field bersarang. */
export function buildDashboardData(
  fields: DashboardFieldView[],
  values: Record<string, unknown>,
  timeZone?: string,
): Record<string, unknown> {
  const data: Record<string, unknown> = {}

  for (const field of fields) {
    if (field.system || field.readOnly || field.name === '__file') continue
    if (!(field.name in values)) continue

    const value = coerceFieldValue(field, values[field.name], field.name, timeZone)
    if (value === undefined) {
      if (field.required) throw new Error(`Kolom ${field.label} wajib diisi.`)
      continue
    }
    if (field.required && isEmpty(value)) {
      throw new Error(`Kolom ${field.label} wajib diisi.`)
    }
    setNestedValue(data, field.name, value)
  }

  return data
}

function combineWhere(base: Where | undefined, extra: Where): Where {
  if (!base || (typeof base === 'object' && Object.keys(base).length === 0)) return extra
  return { and: [base, extra] }
}

const BLOCKED_WHERE: Where = { id: { equals: '__oplay_dashboard_blocked__' } }

/**
 * Filter Local API supaya tenant aktif, cabang aktif, dan scope grant layanan
 * dipatuhi bersamaan. `overrideAccess: false` tetap dipakai semua pemanggil.
 */
export function scopeWhere(
  slug: string,
  where: Where | undefined,
  context: DashboardTenantContext,
  user: unknown,
): Where | undefined {
  // Host dikenal tapi user bukan anggotanya: jangan pernah jatuh ke tenant
  // pertama. Kembalikan filter mustahil agar tidak ada dokumen yang bocor.
  if (context.blocked) return BLOCKED_WHERE

  let result = where
  const service = branchModuleForCollection(slug)

  if (service && context.tenantID) {
    const grants = getUserServiceGrants(user, service, context.tenantID)
    if (grants.length === 0) return BLOCKED_WHERE

    const applicable = grants.filter((grant) => {
      if (!context.branchID || grant.scope === 'tenant') return true
      return grant.branchID === context.branchID
    })
    if (applicable.length === 0) return BLOCKED_WHERE

    // Akses cabang dihitung per modul: grant tenant-wide di layanan lain tidak
    // boleh mewariskan akses ke dokumen modul yang hanya bercabang.
    const accessible = getServiceAccessibleBranchIDs(user, service, context.tenantID)
    const branchIDs =
      accessible === null
        ? context.branchID
          ? [context.branchID]
          : []
        : context.branchID
          ? accessible.includes(context.branchID)
            ? [context.branchID]
            : []
          : accessible

    if (accessible !== null && branchIDs.length === 0) return BLOCKED_WHERE

    if (branchIDs.length > 0) {
      result = combineWhere(
        result,
        slug === 'branches'
          ? branchIDs.length === 1
            ? { id: { equals: branchIDs[0] } }
            : { id: { in: branchIDs } }
          : branchIDs.length === 1
            ? { branch: { equals: branchIDs[0] } }
            : { branch: { in: branchIDs } },
      )
    }
  }

  if (!TENANT_SCOPED_COLLECTIONS.has(slug)) return result
  if (!context.tenantID) return result
  return combineWhere(result, { tenant: { equals: context.tenantID } })
}

export async function getDashboardTenantContext(
  user: unknown,
): Promise<DashboardTenantContext> {
  const incoming = await headers()
  const requestHeaders = new Headers(incoming)
  const resolved = await resolveTenantByHost(incoming.get('host'))

  const allowed = getUserTenantIDs(user as never)
  const hostTenantID = resolved?.tenant?.id ? String(resolved.tenant.id) : null

  const cookieEntries = (requestHeaders.get('cookie') ?? '')
    .split(';')
    .map((entry) => entry.trim())
    .filter(Boolean)
  const localeEntry = cookieEntries.find((entry) =>
    entry.startsWith(`${DASHBOARD_LOCALE_COOKIE}=`),
  )
  const locale = normalizeDashboardLocale(localeEntry?.split('=')[1])

  const branchEntry = cookieEntries.find((entry) => entry.startsWith('payload-branch='))
  const requestedBranch =
    requestHeaders.get('payload-branch') ?? branchEntry?.slice('payload-branch='.length) ?? null
  let normalizedBranch: string | null = null
  if (requestedBranch) {
    try {
      normalizedBranch = decodeURIComponent(requestedBranch).trim() || null
    } catch {
      normalizedBranch = requestedBranch.trim() || null
    }
  }

  // Host tenant dikenal dan user bukan anggotanya => blokir. Termasuk
  // superadmin: operator platform bukan owner implisit di semua tenant.
  // Sesi impersonasi menyuntik keanggotaan ke `user.tenants`, sehingga
  // wewenang support tetap berjalan tanpa menulis data ke database.
  const blocked = Boolean(
    hostTenantID &&
      resolved?.match !== 'root-platform' &&
      !allowed.includes(hostTenantID),
  )
  const tenantID = blocked
    ? null
    : hostTenantID && allowed.includes(hostTenantID)
      ? hostTenantID
      : (allowed[0] ?? null)

  const accessibleBranches = tenantID
    ? getUserAccessibleBranchIDs(user, tenantID)
    : []
  // Peran layanan bercabang tanpa switcher melihat gabungan cabangnya bila ada
  // lebih dari satu grant. Manager (owner/branch_manager/superadmin) memakai
  // cabang pilihan yang masih harus berada di dalam jangkauannya.
  const branchID = tenantID && accessibleBranches === null
    ? normalizedBranch
    : accessibleBranches && accessibleBranches.length === 1
      ? accessibleBranches[0]
      : accessibleBranches && accessibleBranches.length > 1 && canSwitchBranch(user, tenantID)
        ? normalizedBranch && accessibleBranches.includes(normalizedBranch)
          ? normalizedBranch
          : accessibleBranches[0]
        : null

  const cookies = cookieEntries.filter(
    (entry) =>
      !entry.startsWith('payload-tenant=') &&
      !entry.startsWith('payload-branch=') &&
      !entry.startsWith(`${DASHBOARD_LOCALE_COOKIE}=`),
  )

  if (tenantID) {
    cookies.push(`payload-tenant=${tenantID}`)
    requestHeaders.set('payload-tenant', tenantID)
  } else {
    requestHeaders.delete('payload-tenant')
  }

  if (branchID) {
    cookies.push(`payload-branch=${encodeURIComponent(branchID)}`)
    requestHeaders.set('payload-branch', branchID)
  } else {
    requestHeaders.delete('payload-branch')
  }
  requestHeaders.set('cookie', cookies.join('; '))

  return {
    tenantID,
    branchID,
    blocked,
    locale,
    timeZone: resolveTenantTimezone(resolved?.tenant),
    req: { headers: requestHeaders },
  }
}

/**
 * Baca satu dokumen dengan filter tenant aktif yang sama seperti daftar.
 * Dipakai sebelum detail/update/delete supaya ID tenant lain tidak bisa
 * diselundupkan lewat server action.
 */
export async function findDashboardDocumentByID({
  payload,
  user,
  context,
  slug,
  id,
  depth = 1,
  draft = false,
}: {
  payload: any
  user: unknown
  context: DashboardTenantContext
  slug: string
  id: string
  depth?: number
  draft?: boolean
}): Promise<Record<string, unknown> | null> {
  if (context.blocked) return null

  const result = await payload.find({
    collection: slug as never,
    depth,
    draft,
    limit: 1,
    locale: context.locale,
    overrideAccess: false,
    req: context.req,
    user,
    where: scopeWhere(slug, { id: { equals: id } }, context, user),
  })

  return (result?.docs?.[0] as Record<string, unknown> | undefined) ?? null
}

export type RelationshipOption = { value: string; label: string }

/** Opsi relationship dengan hak akses dan scope tenant yang sama dengan dashboard. */
export async function getDashboardRelationshipOptions({
  payload,
  user,
  context,
  relationTo,
}: {
  payload: any
  user: unknown
  context: DashboardTenantContext
  relationTo: string
}): Promise<RelationshipOption[]> {
  const collection = getCollection(payload, relationTo)
  const titleField =
    collection?.admin?.useAsTitle ||
    ['name', 'title', 'filename', 'fullName', 'email', 'documentNumber', 'invoiceNumber', 'slug'].find(
      (field) => Boolean(collection?.fields?.some((candidate: any) => candidate?.name === field)),
    ) ||
    'id'

  try {
    const result = await payload.find({
      collection: relationTo,
      depth: 0,
      limit: 200,
      locale: context.locale,
      overrideAccess: false,
      sort: titleField === 'id' ? '-createdAt' : `-${titleField}`,
      user,
      req: context.req,
      where: scopeWhere(relationTo, undefined, context, user),
    })

    return (result?.docs ?? []).map((doc: any) => ({
      value: String(doc?.id ?? ''),
      label: String(doc?.[titleField] ?? doc?.id ?? ''),
    }))
  } catch (error) {
    // Akses ditolak adalah hasil normal untuk peran yang tidak boleh membaca
    // koleksi relasi; opsi tetap kosong tanpa mencatat error produksi.
    const status = (error as { status?: unknown } | null)?.status
    if (status !== 403) {
      console.error(`[dashboard] gagal memuat opsi relasi ${relationTo}:`, error)
    }
    return []
  }
}

function normalizeRelationship(value: unknown): unknown {
  if (value && typeof value === 'object' && 'id' in value) {
    return String((value as { id: unknown }).id)
  }
  return value
}

function changedFields(data: Record<string, unknown>, current: Record<string, unknown> | null): Record<string, unknown> {
  if (!current) return data
  const changes: Record<string, unknown> = {}

  for (const [path, value] of Object.entries(data)) {
    const previous = normalizeRelationship(getNestedValue(current, path))
    const normalized = Array.isArray(value)
      ? value.map(normalizeRelationship)
      : normalizeRelationship(value)

    if (JSON.stringify(normalized) !== JSON.stringify(previous)) {
      changes[path] = value
    }
  }

  return changes
}

export async function saveDashboardDocument({
  payload,
  user,
  context,
  slug,
  id,
  values,
  fields,
  revalidate,
}: {
  payload: any
  user: unknown
  context: DashboardTenantContext
  slug: string
  id: string | null
  values: Record<string, unknown>
  fields: DashboardFieldView[]
  revalidate?: (slug: string) => void | Promise<void>
}): Promise<ActionResult> {
  if (context.blocked) {
    return {
      ok: false,
      error: translate(context.locale, 'errors.dashboard.workspaceUnavailable'),
    }
  }

  let data: Record<string, unknown>
  try {
    data = buildDashboardData(fields, values, context.timeZone)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : translate(context.locale, 'errors.dashboard.unknownCollection'),
    }
  }
  const uploadFile = values.__file

  // `users.tenants[]` adalah proyeksi. Dashboard tetap memakai editor yang sama,
  // tetapi barisnya ditulis ke tenant-memberships/service-grants, lalu proyeksi
  // dibangun ulang dari sumber kebenaran tersebut.
  const userAccessRows = slug === 'users' && Array.isArray(data.tenants) ? data.tenants : undefined
  if (slug === 'users') delete data.tenants

  if (TENANT_SCOPED_COLLECTIONS.has(slug) && !id) {
    if (context.tenantID) data.tenant = context.tenantID
  }

  const branchModule = branchModuleForCollection(slug)
  if (branchModule && !id && slug !== 'branches') {
    const grant = getUserServiceGrant(user, branchModule, context.tenantID, context.branchID)
    const branchForCreate = grant?.scope === 'branch' ? grant.branchID : context.branchID
    if (branchForCreate) data.branch = branchForCreate
  }

  const status = data._status
  const draft = status === 'draft'
  const localOptions = {
    collection: slug as never,
    depth: 0,
    draft,
    locale: context.locale,
    overrideAccess: false,
    req: freshDashboardRequest(context),
    user,
  }

  try {
    let savedID = id

    if (id) {
      const current = await findDashboardDocumentByID({
        payload,
        user,
        context,
        slug,
        id,
        depth: 0,
        draft: true,
      })
      if (!current) {
        return {
          ok: false,
          error: translate(context.locale, 'errors.dashboard.documentNotFound'),
        }
      }

      const changes = changedFields(data, current)
      if (Object.keys(changes).length === 0 && userAccessRows === undefined) {
        return {
          ok: true,
          id,
          message: translate(context.locale, 'dashboard.form.noChanges'),
        }
      }

      if (Object.keys(changes).length > 0) {
        await payload.update({
          ...localOptions,
          id,
          data: changes,
          file: uploadFile instanceof File ? uploadFile : undefined,
        } as any)
      }
    } else {
      const created = await payload.create({
        ...localOptions,
        data,
        file: uploadFile instanceof File ? uploadFile : undefined,
      } as any)
      savedID = String(created?.id ?? '')
    }

    if (userAccessRows && savedID) {
      await syncUserAccessRows({
        userID: savedID,
        entries: userAccessRows,
        req: { ...freshDashboardRequest(context), payload, user } as never,
      })
    }

    await revalidate?.(slug)
    return {
      ok: true,
      id: savedID ?? undefined,
      message: id
        ? translate(context.locale, 'common.updated')
        : translate(context.locale, 'dashboard.form.created'),
    }
  } catch (error) {
    console.error('[dashboard-save-debug]', error)
    if (error instanceof Error) return { ok: false, error: error.message }
    if (error && typeof error === 'object' && 'message' in error) {
      return { ok: false, error: String((error as { message: unknown }).message) }
    }
    return {
      ok: false,
      error: translate(context.locale, 'errors.dashboard.operationFailedRetry'),
    }
  }
}

export async function deleteDashboardDocuments({
  payload,
  user,
  context,
  slug,
  ids,
  revalidate,
}: {
  payload: any
  user: unknown
  context: DashboardTenantContext
  slug: string
  ids: string[]
  revalidate?: (slug: string) => void | Promise<void>
}): Promise<ActionResult> {
  if (context.blocked) {
    return {
      ok: false,
      error: translate(context.locale, 'errors.dashboard.workspaceUnavailable'),
    }
  }
  if (!Array.isArray(ids) || ids.length === 0) {
    return {
      ok: false,
      error: translate(context.locale, 'dashboard.collection.selectAtLeastOne'),
    }
  }

  let deleted = 0
  try {
    for (const rawId of ids) {
      const id = String(rawId)
      const current = await findDashboardDocumentByID({
        payload,
        user,
        context,
        slug,
        id,
        depth: 0,
      })
      if (!current) {
        return {
          ok: false,
          error: translate(context.locale, 'errors.dashboard.documentNotFoundWithID', { id }),
        }
      }

      await payload.delete({
        collection: slug as never,
        id,
        depth: 0,
        locale: context.locale,
        overrideAccess: false,
        req: freshDashboardRequest(context),
        user,
      })
      deleted += 1
    }
    await revalidate?.(slug)
    return {
      ok: true,
      message: translate(context.locale, 'dashboard.collection.deletedCount', { count: deleted }),
    }
  } catch (error) {
    const message =
      error instanceof Error ? error.message : (error as { message?: string })?.message ||
        translate(context.locale, 'errors.dashboard.operationFailed')
    return {
      ok: false,
      error:
        deleted > 0
          ? translate(context.locale, 'dashboard.collection.partialDeleteFailed', {
              count: deleted,
              error: message,
            })
          : message,
    }
  }
}
