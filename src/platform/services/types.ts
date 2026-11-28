import type { ServiceModule } from '@/access/legal/roles'
import type { MessageKey } from '@/i18n/messages'
import type { CollectionConfig } from 'payload'

/**
 * Identitas layanan. Ketiga nilai ini adalah proper noun dan tidak berubah
 * walau label tampilannya diterjemahkan.
 */
export type ServiceId = ServiceModule

/**
 * Kontrak minimum yang harus dipenuhi setiap core sebelum ikut dirakit di
 * Payload dan dashboard. Menambah fitur pada satu layanan harusnya cukup
 * mengubah manifest layanan itu, bukan composition root.
 */
export type ServiceManifest = {
  id: ServiceId
  moduleKey: ServiceModule
  labelKey: MessageKey
  collections: readonly CollectionConfig[]
  /** Slug yang benar-benar digate oleh `enabledModules`. */
  moduleGatedCollectionSlugs: readonly string[]
  /** Tag cache yang boleh di-invalidate oleh perubahan layanan ini. */
  cacheTags: readonly string[]
  /** Event domain yang dipancarkan layanan ini. */
  emits: readonly string[]
  /** Event domain yang dikonsumsi layanan ini. */
  listens: readonly string[]
  /** Jembatan publik yang diekspos layanan ini ke layanan lain. */
  publicBridgeIds: readonly string[]
}
