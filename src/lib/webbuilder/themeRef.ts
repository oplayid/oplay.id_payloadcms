/**
 * Normalisasi referensi koleksi Themes.
 *
 * Field relationship dapat terbaca sebagai ID (string) atau objek yang sudah
 * di-populate. Helper ini sengaja tidak mengimpor Payload/@payload-config agar
 * bisa dipakai dari server component, client component, dan skrip CLI.
 */

/** Kunci yang bisa dipakai `getThemeData()`: ID atau slug tema. */
export function themeRefValue(ref: unknown): string | null {
  if (typeof ref === 'string') {
    const value = ref.trim()
    return value || null
  }

  if (ref && typeof ref === 'object') {
    const record = ref as { id?: unknown; slug?: unknown }
    if (typeof record.id === 'string' && record.id) return record.id
    if (typeof record.slug === 'string' && record.slug) return record.slug
  }

  return null
}

/** ID dokumen Themes untuk ditulis ke field relationship. */
export function themeRefID(ref: unknown): string | null {
  if (typeof ref === 'string') {
    const value = ref.trim()
    return value || null
  }

  if (ref && typeof ref === 'object') {
    const record = ref as { id?: unknown }
    if (typeof record.id === 'string' && record.id) return record.id
  }

  return null
}
