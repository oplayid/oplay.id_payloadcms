import { cache } from 'react'
import { getPayload, type Where } from 'payload'
import config from '@payload-config'
import type { Tenant } from '@/payload-types'
import { relationID } from '@/lib/platform/ids'
import { buildCanonicalURLs, faviconFromTenant, type LayoutMode } from './pageBuilder'
import { getThemeData } from './getTheme'
import { themeRefValue } from './themeRef'
import { resolveSiteContext, type SiteContext } from './site'
import { getTenantChrome, type SiteChrome } from './siteChrome'
import {
  INVITATION_PREFIX,
  PUBLIC_INVITATION_PREFIX,
  invitationPath,
  normalizeInvitationKey,
  publicInvitationPath,
} from './invitationLink'
import type {
  InvitationBlockContext,
  InvitationEventInfo,
  InvitationGuestInfo,
  InvitationRsvpStatus,
} from './invitationContext'
import { isInvitationRsvpStatus } from './invitationContext'
import { localizePath, type Locale } from './urls'

/**
 * Resolusi undangan tamu: `/undangan/<slug-nama>-<kode>`.
 *
 * Tamu tidak memakai `lib/routableCollections` karena:
 * - URL-nya berbasis kode acak, bukan slug konten publik,
 * - datanya mengandung PII (nama, nomor telepon) sehingga tidak boleh
 *   masuk sitemap atau listing,
 * - halaman yang dirender berasal dari `Pages` pilihan event, bukan dari
 *   dokumen tamu itu sendiri.
 */

export type InvitationMatch = {
  /** Kunci URL yang diminta (linkSlug atau kode pendek). */
  key: string
}

export function matchInvitationSegments(pageSegments: string[]): InvitationMatch | null {
  const segments = pageSegments.filter(Boolean)
  if (segments.length !== 2) return null
  if (segments[0].toLowerCase() !== INVITATION_PREFIX) return null

  const key = normalizeInvitationKey(segments[1])
  if (!key) return null

  return { key }
}

/**
 * Undangan publik tanpa data tamu: `/undangan/umum/<slug-acara>`.
 *
 * Sengaja memakai tiga segmen agar tidak bertabrakan dengan namespace
 * `linkSlug` tamu yang hanya dua segmen.
 */
export function matchPublicInvitationSegments(
  pageSegments: string[],
): { slug: string } | null {
  const segments = pageSegments.filter(Boolean)
  if (segments.length !== 3) return null
  if (segments[0].toLowerCase() !== INVITATION_PREFIX) return null
  if (segments[1].toLowerCase() !== PUBLIC_INVITATION_PREFIX) return null

  const slug = normalizeInvitationKey(segments[2])
  if (!slug || slug.includes('/')) return null

  return { slug }
}

type InvitationPageDoc = {
  id: string
  title?: string | null
  canvasBlocks?: unknown[] | null
  layoutMode?: LayoutMode | null
  themePreset?: unknown
  meta?: Record<string, unknown> | null
}

export type InvitationEventDoc = {
  id: string
  title?: string | null
  slug?: string | null
  dateStart?: string | null
  dateEnd?: string | null
  timezone?: string | null
  venueName?: string | null
  address?: string | null
  mapsURL?: string | null
  hostName?: string | null
  hostContact?: string | null
  dressCode?: string | null
  openingMessage?: string | null
  cover?: unknown
  allowRsvp?: boolean | null
  allowPublicInvitation?: boolean | null
  rsvpDeadline?: string | null
  rundown?: InvitationEventInfo['rundown']
  gifts?: InvitationEventInfo['gifts']
  giftAddress?: string | null
  gallery?: InvitationEventInfo['gallery']
  invitationPage?: InvitationPageDoc | string | null
  branch?: unknown
  _status?: string | null
}

export type InvitationGuestDoc = {
  id: string
  name?: string | null
  salutation?: string | null
  category?: string | null
  pax?: number | null
  personalNote?: string | null
  linkSlug?: string | null
  invitationCode?: string | null
  disabled?: boolean | null
  rsvpStatus?: string | null
  rsvpPax?: number | null
  rsvpMessage?: string | null
  rsvpAt?: string | null
  viewCount?: number | null
  event?: InvitationEventDoc | string | null
  branch?: unknown
}

export type InvitationRecord = {
  guestDoc: InvitationGuestDoc
  eventDoc: InvitationEventDoc
  pageDoc: InvitationPageDoc | null
  tenant: Tenant
  tenantID: string
  site: SiteContext
}

function toRsvpStatus(value: unknown): InvitationRsvpStatus {
  return isInvitationRsvpStatus(value) ? value : 'pending'
}

export function toGuestInfo(doc: InvitationGuestDoc): InvitationGuestInfo {
  return {
    name: String(doc.name || ''),
    salutation: doc.salutation || null,
    category: doc.category || null,
    pax: Math.max(1, Number(doc.pax || 1)),
    personalNote: doc.personalNote || null,
    rsvpStatus: toRsvpStatus(doc.rsvpStatus),
    rsvpPax: typeof doc.rsvpPax === 'number' ? doc.rsvpPax : null,
    rsvpMessage: doc.rsvpMessage || null,
  }
}

export function toEventInfo(doc: InvitationEventDoc): InvitationEventInfo {
  return {
    id: doc.id,
    title: String(doc.title || ''),
    dateStart: doc.dateStart || null,
    dateEnd: doc.dateEnd || null,
    timezone: doc.timezone || 'Asia/Jakarta',
    venueName: doc.venueName || null,
    address: doc.address || null,
    mapsURL: doc.mapsURL || null,
    hostName: doc.hostName || null,
    hostContact: doc.hostContact || null,
    dressCode: doc.dressCode || null,
    openingMessage: doc.openingMessage || null,
    cover: doc.cover || null,
    allowRsvp: doc.allowRsvp !== false,
    rsvpDeadline: doc.rsvpDeadline || null,
    rundown: Array.isArray(doc.rundown) ? doc.rundown : [],
    gifts: Array.isArray(doc.gifts) ? doc.gifts : [],
    giftAddress: doc.giftAddress || null,
    gallery: Array.isArray(doc.gallery) ? doc.gallery : [],
  }
}

function pickTenantThemePreset(tenant: Tenant): string | null {
  return themeRefValue((tenant as { themePreset?: unknown }).themePreset)
}

function pickPageThemePreset(page: InvitationPageDoc | null): string | null {
  return page ? themeRefValue(page.themePreset) : null
}

async function queryGuest(
  tenantID: string,
  key: string,
): Promise<InvitationGuestDoc | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'guests',
    where: {
      and: [
        { tenant: { equals: tenantID } },
        { or: [{ linkSlug: { equals: key } }, { invitationCode: { equals: key } }] },
      ],
    } as Where,
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })

  return (docs[0] as InvitationGuestDoc | undefined) || null
}

async function queryEvent(
  eventRef: InvitationEventDoc | string | null | undefined,
): Promise<InvitationEventDoc | null> {
  const id = typeof eventRef === 'object' ? eventRef?.id : eventRef
  if (!id) return null

  const payload = await getPayload({ config })
  try {
    // Selambatnya ambil ulang agar `cover` ikut ter-populate (guest di-query
    // depth 1 membuat relasi event hanya berisi id).
    return (await payload.findByID({
      collection: 'events',
      id,
      depth: 1,
      overrideAccess: true,
    })) as InvitationEventDoc
  } catch {
    return null
  }
}

/**
 * Acara untuk undangan publik. Wajib published DAN pemilik acara sudah
 * mencentang `allowPublicInvitation`, supaya data acara tidak tiba-tiba
 * terekspos hanya karena punya slug.
 */
async function queryPublicEvent(
  tenantID: string,
  slug: string,
  locale: Locale,
): Promise<InvitationEventDoc | null> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'events',
    locale,
    where: {
      and: [
        { tenant: { equals: tenantID } },
        { slug: { equals: slug } },
        { _status: { equals: 'published' } },
        { allowPublicInvitation: { equals: true } },
      ],
    } as Where,
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })

  return (docs[0] as InvitationEventDoc | undefined) || null
}

async function queryInvitationPage(
  pageRef: InvitationPageDoc | string | null | undefined,
  locale: Locale,
  isPreview: boolean,
): Promise<InvitationPageDoc | null> {
  const id = typeof pageRef === 'object' ? pageRef?.id : pageRef
  if (!id) return null

  const payload = await getPayload({ config })
  try {
    return (await payload.findByID({
      collection: 'pages',
      id,
      locale,
      depth: 2,
      draft: isPreview,
      overrideAccess: true,
    })) as InvitationPageDoc
  } catch {
    return null
  }
}

/**
 * Cari tamu dari host + kunci URL tanpa memuat acara/halaman.
 * Dipakai endpoint statistik kunjungan dan RSVP agar tidak query berlebihan.
 */
export async function findInvitationGuest({
  host,
  segments = [],
  key,
}: {
  host: string | null | undefined
  segments?: string[]
  key: string | null | undefined
}): Promise<{ site: SiteContext; guestDoc: InvitationGuestDoc } | null> {
  const site = await resolveSiteContext({ host, segments })
  if (!site) return null

  const lookupKey = normalizeInvitationKey(key)
  if (!lookupKey) return null

  const guestDoc = await queryGuest(site.tenant.id, lookupKey)
  if (!guestDoc) return null

  return { site, guestDoc }
}

/**
 * Ambil tamu + acara + halaman desain untuk satu kunci URL.
 *
 * Sengaja tidak di-cache lintas request: status RSVP harus selalu segar.
 * Query-nya satu dokumen terindeks, jadi tetap murah.
 */
export async function loadInvitation({
  host,
  segments,
  key,
  isPreview = false,
}: {
  host: string | null | undefined
  segments: string[]
  key?: string | null
  isPreview?: boolean
}): Promise<InvitationRecord | null> {
  const site = await resolveSiteContext({ host, segments })
  if (!site) return null

  const match = matchInvitationSegments(site.pageSegments)
  const lookupKey = normalizeInvitationKey(key || match?.key)
  if (!lookupKey) return null

  const guestDoc = await queryGuest(site.tenant.id, lookupKey)
  if (!guestDoc) return null
  if (guestDoc.disabled && !isPreview) return null

  const eventDoc = await queryEvent(guestDoc.event)
  if (!eventDoc) return null
  if (!isPreview && eventDoc._status && eventDoc._status !== 'published') return null

  const pageDoc = await queryInvitationPage(eventDoc.invitationPage, site.locale, isPreview)

  return {
    guestDoc,
    eventDoc,
    pageDoc,
    tenant: site.tenant as Tenant,
    tenantID: site.tenant.id,
    site,
  }
}

export type InvitationContentData = {
  guest: InvitationGuestInfo
  event: InvitationEventInfo
  /** Konteks yang diteruskan ke setiap blok undangan. */
  context: InvitationBlockContext
  /** `null` untuk undangan publik yang tidak terikat data tamu. */
  guestID: string | null
  eventID: string
  /** True bila dirender tanpa record tamu (`/undangan/umum/<slug>`). */
  isGeneric: boolean
  tenant: Tenant
  tenantID: string
  /** ID cabang acara/tamu, dipakai untuk membatasi preview bercakupan cabang. */
  branchID?: string | null
  site: SiteContext
  theme: Record<string, any>
  favicon: string
  title: string
  meta: {
    title?: string | null
    description?: string | null
    image?: unknown
    keywords?: string | null
  }
  canonicalURL: string
  alternateURLs: Record<string, string>
  isPreview: boolean
  basePath: string
  locale: Locale
  layoutMode: LayoutMode
  chrome: SiteChrome
  contentPath: string
  /** True bila request memakai kode pendek; arahkan ke linkSlug canonical. */
  needsCanonicalRedirect: boolean
  /** Blok dari halaman desain event (Pages). */
  canvasBlocks: any[]
}

type InvitationSource = {
  guestDoc: InvitationGuestDoc | null
  eventDoc: InvitationEventDoc
  pageDoc: InvitationPageDoc | null
  tenant: Tenant
  tenantID: string
  site: SiteContext
}

type InvitationBuildOptions = {
  host: string
  requestedKey: string
  isPreview: boolean
  /**
   * Bila diisi, undangan dirender sebagai undangan publik tanpa record tamu.
   * `displayName` berasal dari `?to=` dan hanya dipakai untuk sapaan.
   */
  generic?: { displayName?: string | null } | null
}

/** Tamu sintetis untuk undangan publik: tanpa PII, tanpa target RSVP. */
function genericGuestInfo(displayName: string | null | undefined): InvitationGuestInfo {
  return {
    name: String(displayName || '').trim(),
    salutation: null,
    category: null,
    pax: 1,
    personalNote: null,
    rsvpStatus: 'pending',
    rsvpPax: null,
    rsvpMessage: null,
  }
}

async function buildInvitationData(
  record: InvitationSource,
  { host, requestedKey, isPreview, generic }: InvitationBuildOptions,
): Promise<InvitationContentData> {
  const { guestDoc, eventDoc, pageDoc, tenant, site } = record
  const isGeneric = Boolean(generic)

  const guest = isGeneric
    ? genericGuestInfo(generic?.displayName)
    : toGuestInfo(guestDoc as InvitationGuestDoc)
  const event = toEventInfo(eventDoc)

  const themePreset = pickPageThemePreset(pageDoc) || pickTenantThemePreset(tenant)
  const theme = await getThemeData(themePreset)
  const chrome = await getTenantChrome(tenant.id)

  const canonicalSlug = guestDoc?.linkSlug || requestedKey
  const contentPath = isGeneric
    ? publicInvitationPath(String(eventDoc.slug || ''))
    : `/${INVITATION_PREFIX}/${canonicalSlug}`
  const needsCanonicalRedirect = isGeneric
    ? false
    : Boolean(guestDoc?.linkSlug && requestedKey !== guestDoc.linkSlug)

  const { canonicalURL, alternateURLs } = buildCanonicalURLs({
    site,
    pagePath: contentPath,
    requestHost: host,
  })

  const eventTitle = event.title || 'Undangan'
  const meta = (pageDoc?.meta || {}) as {
    title?: string | null
    description?: string | null
    image?: unknown
    keywords?: string | null
  }

  const title = meta.title || `Undangan ${eventTitle}`
  const recipient = guest.name ? ` untuk ${guest.name}` : ''
  const description =
    meta.description ||
    (event.venueName
      ? `${eventTitle} di ${event.venueName}. Undangan${recipient}.`
      : `Undangan ${eventTitle}${recipient}.`)

  const context: InvitationBlockContext = {
    key: isGeneric ? '' : canonicalSlug,
    guest,
    event,
    basePath: site.basePath,
    locale: site.locale,
    ...(isGeneric ? { isGeneric: true } : {}),
  }

  return {
    guest,
    event,
    context,
    guestID: isGeneric ? null : (guestDoc?.id ?? null),
    eventID: eventDoc.id,
    isGeneric,
    tenant,
    tenantID: tenant.id,
    branchID: relationID(eventDoc.branch) ?? relationID(guestDoc?.branch),
    site,
    theme,
    favicon: faviconFromTenant(tenant),
    title,
    meta: {
      title: guest.name ? `${title} — ${guest.name}` : title,
      description,
      image: meta.image || event.cover || null,
      keywords: meta.keywords || null,
    },
    canonicalURL,
    alternateURLs,
    isPreview,
    basePath: site.basePath,
    locale: site.locale,
    layoutMode: pageDoc?.layoutMode || 'canvas',
    chrome,
    contentPath,
    needsCanonicalRedirect,
    canvasBlocks: Array.isArray(pageDoc?.canvasBlocks) ? (pageDoc?.canvasBlocks as any[]) : [],
  }
}

/**
 * Resolusi untuk route halaman (`[[...segments]]`).
 *
 * Di-cache per request (React `cache`) agar `generateMetadata` dan render
 * tidak melakukan query dua kali.
 */
export const getInvitationForRequest = cache(
  async (
    host: string,
    segments: string[],
    isPreview: boolean,
  ): Promise<InvitationContentData | null> => {
    const site = await resolveSiteContext({ host, segments })
    if (!site) return null

    const match = matchInvitationSegments(site.pageSegments)
    if (!match) return null

    const record = await loadInvitation({
      host,
      segments,
      key: match.key,
      isPreview,
    })
    if (!record) return null

    return buildInvitationData(record, {
      host,
      requestedKey: match.key,
      isPreview,
    })
  },
)

/**
 * Undangan publik `/undangan/umum/<slug-acara>`.
 *
 * Tidak memuat PII: tamu sintetis tanpa nomor telepon/email, tanpa target RSVP,
 * dan tidak mencatat statistik kunjungan. `?to=` hanya mengubah sapaan.
 */
export const getPublicInvitationForRequest = cache(
  async (
    host: string,
    segments: string[],
    displayName: string | null | undefined,
  ): Promise<InvitationContentData | null> => {
    const site = await resolveSiteContext({ host, segments })
    if (!site) return null

    const match = matchPublicInvitationSegments(site.pageSegments)
    if (!match) return null

    const eventDoc = await queryPublicEvent(site.tenant.id, match.slug, site.locale)
    if (!eventDoc?.slug) return null

    const pageDoc = await queryInvitationPage(eventDoc.invitationPage, site.locale, false)

    return buildInvitationData(
      {
        guestDoc: null,
        eventDoc,
        pageDoc,
        tenant: site.tenant as Tenant,
        tenantID: site.tenant.id,
        site,
      },
      {
        host,
        requestedKey: match.slug,
        isPreview: false,
        generic: { displayName },
      },
    )
  },
)

/** Nama tamu dinormalisasi agar "Budi  Santoso" == "budi santoso". */
function normalizeGuestName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

async function findGuestsByName(
  tenantID: string,
  name: string,
): Promise<InvitationGuestDoc[]> {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'guests',
    where: {
      and: [
        { tenant: { equals: tenantID } },
        // `like` Payload bersifat case-insensitive, memecah kata, dan
        // meng-escape regex — aman untuk input dari URL.
        { name: { like: name } },
      ],
    } as Where,
    limit: 25,
    depth: 0,
    overrideAccess: true,
  })

  return (docs as InvitationGuestDoc[]) || []
}

/**
 * Cari tamu dari nilai `?to=` lama: kunci kanonik dulu, lalu nama.
 *
 * Nama hanya diterima bila hasilnya tunggal atau cocok persis, supaya tidak
 * pernah mengarahkan penerima ke undangan orang lain.
 */
async function findGuestForLegacyTarget(
  tenantID: string,
  target: string,
): Promise<InvitationGuestDoc | null> {
  const normalized = normalizeInvitationKey(target)
  if (!normalized) return null

  const payload = await getPayload({ config })
  const byKey = await payload.find({
    collection: 'guests',
    where: {
      and: [
        { tenant: { equals: tenantID } },
        {
          or: [
            { linkSlug: { equals: normalized } },
            { invitationCode: { equals: normalized } },
          ],
        },
      ],
    } as Where,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const keyDoc = byKey.docs[0] as InvitationGuestDoc | undefined
  if (keyDoc) return keyDoc.disabled ? null : keyDoc

  const nameTarget = target.trim().replace(/\s+/g, ' ')
  if (!nameTarget) return null

  const attempts = [nameTarget]
  const words = nameTarget.split(' ')
  // "Bapak Budi" -> "Budi": sapaan boleh tidak tersimpan di field name.
  if (words.length > 1) attempts.push(words.slice(1).join(' '))

  const seen = new Map<string, InvitationGuestDoc>()
  for (const attempt of attempts) {
    const docs = await findGuestsByName(tenantID, attempt)
    for (const doc of docs) seen.set(String(doc.id), doc)

    const exact = docs.find(
      (doc) => normalizeGuestName(String(doc.name || '')) === normalizeGuestName(attempt),
    )
    if (exact && !exact.disabled) return exact
  }

  const active = [...seen.values()].filter((doc) => !doc.disabled)
  return active.length === 1 ? active[0] : null
}

/**
 * URL kanonik untuk link lama berbentuk `/undangan?to=<nama|kode>`.
 *
 * Mengembalikan `null` bila bukan pola legacy, tamu tidak ditemukan, atau
 * namanya ambigu — pemanggil lalu membiarkan 404 normal.
 */
export async function getLegacyInvitationHref({
  host,
  segments,
  to,
}: {
  host: string | null | undefined
  segments: string[]
  to: string | null | undefined
}): Promise<string | null> {
  const target = String(to || '').trim()
  if (!target) return null

  const site = await resolveSiteContext({ host, segments })
  if (!site) return null

  const pageSegments = site.pageSegments.filter(Boolean)
  if (pageSegments.length !== 1) return null
  if (pageSegments[0].toLowerCase() !== INVITATION_PREFIX) return null

  const guest = await findGuestForLegacyTarget(site.tenant.id, target)
  if (!guest?.linkSlug) return null

  return localizePath(invitationPath(guest.linkSlug), site.basePath, site.locale)
}
