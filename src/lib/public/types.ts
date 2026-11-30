import type { MessageKey } from '@/i18n/messages'

/**
 * Bentuk data presentasi yang dipakai komponen publik bersama.
 * Komponen tidak pernah menerima dokumen Payload mentah.
 */
export type PublicCardVM = {
  id: string
  title: string
  description?: string | null
  href?: string
  image?: string
  imageAlt?: string
  status?: string
  statusTone?: 'neutral' | 'success' | 'warning' | 'danger'
  meta?: string[]
  priceLabel?: string
  originalPriceLabel?: string
  details?: string[]
  actionHref?: string
  actionLabelKey?: MessageKey
}

export type PublicSectionVM<T extends PublicCardVM = PublicCardVM> = {
  id: string
  titleKey: MessageKey
  descriptionKey?: MessageKey
  items: T[]
  total?: number
}
