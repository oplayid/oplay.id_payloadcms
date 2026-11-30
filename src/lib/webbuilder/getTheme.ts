import { cache } from 'react'
import { getPayload } from 'payload'
import config from '@payload-config'
import { CACHE_TAGS, cacheQuery } from './contentCache'
import { getPlatformTenant } from './platformTenant'
import { themeRefValue } from './themeRef'

type ThemeData = Record<string, any>

const FALLBACK_THEME: ThemeData = {
  themeName: 'Fallback',
  colors: {
    bg: '#ffffff',
    surface: '#f8f9fa',
    text: '#0f172a',
    primary: '#0f172a',
  },
  fonts: {
    heading: '"Syne", sans-serif',
    body: '"Inter", sans-serif',
  },
  effects: {
    'radius-box': '1rem',
    'radius-btn': '0.75rem',
    shadow: '0 10px 30px -10px rgba(0, 0, 0, 0.05)',
  },
}

async function queryThemeData(preset: string): Promise<ThemeData | null> {
  const payload = await getPayload({ config })
  const result = await payload.find({
    collection: 'themes',
    where: {
      or: [{ slug: { equals: preset } }, { id: { equals: preset } }],
    },
    limit: 1,
  })
  const themeDoc = result.docs[0] as { themeData?: ThemeData | null } | undefined
  return themeDoc?.themeData || null
}

const cachedThemeData = cacheQuery(
  { key: 'theme-data', tags: [CACHE_TAGS.themes], revalidate: 3600 },
  queryThemeData,
)

/**
 * Resolve theme preset: use provided preset, otherwise use platform tenant default.
 */
export const getThemeData = cache(async function getThemeData(
  preset?: unknown,
): Promise<ThemeData> {
  let effectivePreset = themeRefValue(preset)
  if (!effectivePreset) {
    const platform = await getPlatformTenant()
    effectivePreset =
      themeRefValue((platform as { defaultThemePreset?: unknown } | null)?.defaultThemePreset) ||
      themeRefValue(platform?.themePreset)
  }

  if (effectivePreset) {
    try {
      const themeData = await cachedThemeData(effectivePreset)
      if (themeData) return themeData
    } catch (err) {
      console.error(`Gagal mengambil tema "${effectivePreset}" dari Payload CMS:`, err)
    }
  }

  return FALLBACK_THEME
})
