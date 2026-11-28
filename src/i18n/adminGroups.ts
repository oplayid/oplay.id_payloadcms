import { enMessages } from './messages/en'
import { idMessages } from './messages/id'

type AdminGroupKey = keyof typeof idMessages.admin.groups

/**
 * Label grup koleksi Payload memakai `Record<string, string>` bawaan Payload.
 * Kunci locale memakai kode yang sama dengan `payload.config.ts` (`id`/`en`).
 */
export function adminGroupLabel(key: AdminGroupKey): Record<string, string> {
  return {
    id: idMessages.admin.groups[key],
    en: enMessages.admin.groups[key],
  }
}
