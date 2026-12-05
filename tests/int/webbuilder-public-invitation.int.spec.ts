import { describe, expect, it, vi } from 'vitest'

vi.mock('@payload-config', () => ({ default: {} }))

import {
  ROUTABLE_COLLECTIONS,
  getRoutableConfig,
} from '@/lib/webbuilder/routableCollections'
import {
  PUBLIC_INVITATION_PREFIX,
  publicInvitationPath,
} from '@/lib/webbuilder/invitationLink'
import { matchPublicInvitationSegments } from '@/lib/webbuilder/invitations'
import { RESERVED_SLUGS } from '@/lib/webbuilder/tenantIdentity'

describe('halaman acara publik /acara/<slug>', () => {
  it('mendaftarkan events sebagai konten routable', () => {
    const events = getRoutableConfig('events')
    expect(events).not.toBeNull()
    expect(events?.prefixes[0]).toBe('acara')
    expect(events?.slugField).toBe('slug')
    expect(events?.titleField).toBe('title')
    // Deskripsi fallback memakai pesan pembuka acara, bukan field artikel.
    expect(events?.descriptionField).toBe('openingMessage')
  })

  it('tidak memakai prefix yang sama dengan koleksi routable lain', () => {
    const prefixes = ROUTABLE_COLLECTIONS.flatMap((config) => config.prefixes)
    expect(new Set(prefixes).size).toBe(prefixes.length)
  })

  it('mencadangkan slug "acara" agar tidak dipakai tenant', () => {
    expect(RESERVED_SLUGS.has('acara')).toBe(true)
  })
})

describe('undangan publik tanpa record tamu', () => {
  it('mengenali /undangan/umum/<slug>', () => {
    expect(matchPublicInvitationSegments(['undangan', 'umum', 'nikah-budi'])).toEqual({
      slug: 'nikah-budi',
    })
  })

  it('menormalkan huruf besar/kecil', () => {
    expect(matchPublicInvitationSegments(['UNDANGAN', 'UMUM', 'Nikah-Budi'])).toEqual({
      slug: 'nikah-budi',
    })
  })

  it('menolak pola yang bukan undangan publik', () => {
    // Link tamu biasa (dua segmen) bukan undangan publik.
    expect(matchPublicInvitationSegments(['undangan', 'budi-santoso-8f3k2a'])).toBeNull()
    expect(matchPublicInvitationSegments(['undangan'])).toBeNull()
    expect(matchPublicInvitationSegments(['undangan', 'umum'])).toBeNull()
    expect(matchPublicInvitationSegments(['undangan', 'umum', 'a', 'b'])).toBeNull()
    expect(matchPublicInvitationSegments(['artikel', 'umum', 'nikah-budi'])).toBeNull()
  })

  it('membangun path canonical tiga segmen', () => {
    expect(PUBLIC_INVITATION_PREFIX).toBe('umum')
    expect(publicInvitationPath('nikah-budi')).toBe('/undangan/umum/nikah-budi')
  })
})
