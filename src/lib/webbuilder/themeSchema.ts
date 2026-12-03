/**
 * Schema ringan untuk `themes.themeData`.
 *
 * Tema dipakai oleh renderer publik untuk menghasilkan CSS variable. Karena
 * dashboard mengedit tema sebagai JSON, kita tetap memvalidasi struktur dan
 * menyediakan template agar superadmin tidak perlu menghafal kunci token.
 */

export const THEME_TEMPLATE = {
  themeName: 'Tema Baru',
  colors: {
    bg: '#ffffff',
    surface: '#f8f9fa',
    elevated: '#ffffff',
    border: '#e2e8f0',
    'border-hover': '#cbd5e1',
    text: '#0f172a',
    muted: '#64748b',
    inverse: '#ffffff',
    primary: '#0f172a',
    'primary-hover': '#1e293b',
    'primary-text': '#ffffff',
    accent: '#f59e0b',
    'accent-hover': '#d97706',
    success: '#16a34a',
    warning: '#f59e0b',
    danger: '#dc2626',
    info: '#2563eb',
  },
  fonts: {
    heading: '"Syne", sans-serif',
    sub: '"Inter", sans-serif',
    body: '"Inter", sans-serif',
  },
  effects: {
    'radius-box': '1rem',
    'radius-btn': '0.75rem',
    shadow: '0 10px 30px -10px rgba(0, 0, 0, 0.05)',
  },
} as const

const TOKEN_GROUPS = ['colors', 'fonts', 'effects'] as const

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/** Mengembalikan pesan error ramah user, atau `null` bila tema valid. */
export function validateThemeData(value: unknown): string | null {
  if (!isPlainRecord(value)) {
    return 'Konfigurasi tema harus berupa objek JSON.'
  }

  for (const group of TOKEN_GROUPS) {
    const section = value[group]
    if (!isPlainRecord(section)) {
      return `Konfigurasi tema wajib memiliki objek "${group}".`
    }
    for (const [token, tokenValue] of Object.entries(section)) {
      if (tokenValue !== null && typeof tokenValue !== 'string') {
        return `Token ${group}.${token} harus berupa teks atau null.`
      }
    }
  }

  return null
}
