/**
 * SUMBER TUNGGAL seluruh teks antarmuka aplikasi.
 *
 * Developer hanya perlu mengubah namespace yang relevan di `src/i18n/catalog/`
 * untuk mengganti tampilan bahasa Indonesia (`id`) maupun Inggris (`en`).
 * Struktur `en` dijamin identik oleh TypeScript lewat tipe `Messages`.
 */
import type { AppLocale } from './locales'

import { common } from './catalog/common'
import { webbuilder } from './catalog/webbuilder'
import { legal } from './catalog/legal'
import { ecommerce } from './catalog/ecommerce'
import { dashboard } from './catalog/dashboard'
import { email } from './catalog/email'
import { errors } from './catalog/errors'
import { admin } from './catalog/admin'
import { roles } from './catalog/roles'
import { portal } from './catalog/portal'

export const id = {
  common: common.id,
  webbuilder: webbuilder.id,
  legal: legal.id,
  ecommerce: ecommerce.id,
  dashboard: dashboard.id,
  email: email.id,
  errors: errors.id,
  admin: admin.id,
  roles: roles.id,
  portal: portal.id,
}

export const en: typeof id = {
  common: common.en,
  webbuilder: webbuilder.en,
  legal: legal.en,
  ecommerce: ecommerce.en,
  dashboard: dashboard.en,
  email: email.en,
  errors: errors.en,
  admin: admin.en,
  roles: roles.en,
  portal: portal.en,
}

export type Messages = typeof id

export const idMessages = id
export const enMessages = en

export const catalog: Record<AppLocale, Messages> = {
  id: idMessages,
  en: enMessages,
}
