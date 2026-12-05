import React from 'react'
import type { RoutableContentData } from '@/lib/webbuilder/routableContent'
import { buildThemeVariables } from '@/lib/webbuilder/themeStyle'
import { mediaAlt, mediaSrcSet, mediaUrl, type MediaLike } from '@/lib/webbuilder/mediaUrl'
import { getServerURL, siteHref } from '@/lib/webbuilder/urls'
import {
  formatEventDateRange,
  formatEventTimeRange,
} from '@/lib/webbuilder/formatDate'
import { publicInvitationPath } from '@/lib/webbuilder/invitationLink'
import { translate } from '@/i18n/messages'

function safeJsonLd(value: Record<string, unknown>): string {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

/** Google Maps: utamakan tautan manual, jika tidak cari dari tempat + alamat. */
function resolveMapsURL(venueName: string | null, address: string | null, explicit: string | null) {
  const manual = String(explicit || '').trim()
  if (manual) return manual

  const query = [venueName, address]
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .join(', ')

  if (!query) return ''
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

type RundownItem = { time?: string | null; title?: string | null; description?: string | null }
type GalleryItem = { image?: MediaLike; caption?: string | null }

/**
 * Halaman acara publik `/acara/<slug>`.
 *
 * Sengaja tidak menampilkan rekening/hadiah maupun nomor kontak penyelenggara:
 * halaman ini bisa diakses siapa saja tanpa tautan pribadi.
 */
export default function EventDetail({ data }: { data: RoutableContentData }) {
  const doc = data.doc
  const locale = data.locale

  const title = String(doc.title || data.title || '')
  const cover = doc.cover as MediaLike
  const coverUrl = mediaUrl(cover, 'hero')
  const timezone = typeof doc.timezone === 'string' ? doc.timezone : 'Asia/Jakarta'
  const venueName = typeof doc.venueName === 'string' ? doc.venueName : null
  const address = typeof doc.address === 'string' ? doc.address : null
  const hostName = typeof doc.hostName === 'string' ? doc.hostName : null
  const dressCode = typeof doc.dressCode === 'string' ? doc.dressCode : null
  const openingMessage = typeof doc.openingMessage === 'string' ? doc.openingMessage : null
  const slug = typeof doc.slug === 'string' ? doc.slug : ''

  const dateLabel = formatEventDateRange(
    doc.dateStart as string | undefined,
    doc.dateEnd as string | undefined,
    timezone,
    locale,
  )
  const timeLabel = formatEventTimeRange(
    doc.dateStart as string | undefined,
    doc.dateEnd as string | undefined,
    timezone,
    locale,
  )
  const mapsURL = resolveMapsURL(venueName, address, doc.mapsURL as string | null)

  const rundown = Array.isArray(doc.rundown) ? (doc.rundown as RundownItem[]) : []
  const gallery = Array.isArray(doc.gallery) ? (doc.gallery as GalleryItem[]) : []

  const invitationHref =
    slug && doc.allowPublicInvitation === true
      ? siteHref(publicInvitationPath(slug), data.basePath, locale)
      : null

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: title,
    description: openingMessage || data.meta.description || undefined,
    startDate: (doc.dateStart as string | undefined) || undefined,
    endDate: (doc.dateEnd as string | undefined) || undefined,
    eventStatus: 'https://schema.org/EventScheduled',
    image: coverUrl ? [new URL(coverUrl, getServerURL()).toString()] : undefined,
    location: venueName || address
      ? {
          '@type': 'Place',
          name: venueName || undefined,
          address: address || undefined,
        }
      : undefined,
    organizer: hostName ? { '@type': 'Organization', name: hostName } : undefined,
    mainEntityOfPage: data.canonicalURL,
    inLanguage: locale,
  }

  return (
    <main
      style={buildThemeVariables(data.theme)}
      className="w-full min-h-screen bg-(--theme-bg) text-(--theme-text) pt-16 md:pt-28 pb-20 transition-colors duration-300"
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
      />

      <article className="mx-auto w-full max-w-3xl px-4 md:px-6">
        {coverUrl ? (
          <div className="mb-8 overflow-hidden" style={{ borderRadius: 'var(--theme-radius-box)' }}>
            <img
              src={coverUrl}
              srcSet={mediaSrcSet(cover, ['card', 'hero'])}
              sizes="(max-width: 768px) 100vw, 768px"
              alt={mediaAlt(cover, title)}
              className="w-full object-cover"
              loading="eager"
            />
          </div>
        ) : null}

        <p className="text-xs font-medium uppercase tracking-[0.3em] text-(--theme-muted)">
          {translate(locale, 'webbuilder.event.eyebrow')}
        </p>
        <h1
          className="mt-3 font-semibold"
          style={{ fontFamily: 'var(--theme-font-heading)' }}
        >
          {title}
        </h1>

        {openingMessage ? (
          <p className="mt-4 whitespace-pre-line text-base leading-relaxed text-(--theme-muted)">
            {openingMessage}
          </p>
        ) : null}

        <dl className="mt-10 grid gap-5 sm:grid-cols-2">
          {dateLabel ? (
            <div>
              <dt className="text-[11px] uppercase tracking-[0.25em] text-(--theme-muted)">
                {translate(locale, 'webbuilder.event.date')}
              </dt>
              <dd className="mt-1 text-base">{dateLabel}</dd>
              {timeLabel ? (
                <dd className="text-sm text-(--theme-muted)">{timeLabel}</dd>
              ) : null}
            </div>
          ) : null}

          {venueName || address ? (
            <div>
              <dt className="text-[11px] uppercase tracking-[0.25em] text-(--theme-muted)">
                {translate(locale, 'webbuilder.event.venue')}
              </dt>
              {venueName ? <dd className="mt-1 text-base">{venueName}</dd> : null}
              {address ? (
                <dd className="whitespace-pre-line text-sm text-(--theme-muted)">{address}</dd>
              ) : null}
              {mapsURL ? (
                <dd className="mt-2">
                  <a
                    href={mapsURL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-medium text-(--theme-primary) hover:underline"
                  >
                    {translate(locale, 'webbuilder.event.openMaps')}
                  </a>
                </dd>
              ) : null}
            </div>
          ) : null}

          {hostName ? (
            <div>
              <dt className="text-[11px] uppercase tracking-[0.25em] text-(--theme-muted)">
                {translate(locale, 'webbuilder.event.host')}
              </dt>
              <dd className="mt-1 text-base">{hostName}</dd>
            </div>
          ) : null}

          {dressCode ? (
            <div>
              <dt className="text-[11px] uppercase tracking-[0.25em] text-(--theme-muted)">
                {translate(locale, 'webbuilder.event.dressCode')}
              </dt>
              <dd className="mt-1 text-base">{dressCode}</dd>
            </div>
          ) : null}
        </dl>

        {rundown.length > 0 ? (
          <section className="mt-12">
            <h2
              className="text-xl font-semibold"
              style={{ fontFamily: 'var(--theme-font-heading)' }}
            >
              {translate(locale, 'webbuilder.event.rundown')}
            </h2>
            <ol className="mt-4 space-y-4">
              {rundown.map((item, index) => (
                <li key={`${item.time || ''}-${item.title || index}`} className="flex gap-4">
                  <span className="w-16 shrink-0 text-sm text-(--theme-muted)">{item.time}</span>
                  <div>
                    <p className="text-base font-medium">{item.title}</p>
                    {item.description ? (
                      <p className="text-sm text-(--theme-muted)">{item.description}</p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {gallery.length > 0 ? (
          <section className="mt-12">
            <h2
              className="text-xl font-semibold"
              style={{ fontFamily: 'var(--theme-font-heading)' }}
            >
              {translate(locale, 'webbuilder.event.gallery')}
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {gallery.map((item, index) => {
                const imageUrl = mediaUrl(item.image, 'card')
                if (!imageUrl) return null
                return (
                  <figure key={index} className="overflow-hidden">
                    <img
                      src={imageUrl}
                      alt={mediaAlt(item.image, item.caption || title)}
                      className="h-40 w-full object-cover"
                      loading="lazy"
                    />
                    {item.caption ? (
                      <figcaption className="mt-1 text-xs text-(--theme-muted)">
                        {item.caption}
                      </figcaption>
                    ) : null}
                  </figure>
                )
              })}
            </div>
          </section>
        ) : null}

        {invitationHref ? (
          <div className="mt-12">
            <a
              href={invitationHref}
              className="inline-flex items-center gap-2 px-6 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
              style={{
                background: 'var(--theme-primary)',
                borderRadius: 'var(--theme-radius-button)',
              }}
            >
              {translate(locale, 'webbuilder.event.openInvitation')}
            </a>
          </div>
        ) : null}
      </article>
    </main>
  )
}
