import type { ServiceId, ServiceManifest } from './types'
import { ecommerceService } from './ecommerce'
import { legalService } from './legal'
import { webBuilderService } from './webBuilder'

export type { ServiceId, ServiceManifest } from './types'
export { ecommerceService, legalService, webBuilderService }

/** Urutan ini menentukan urutan koleksi di Payload dan dashboard. */
export const SERVICES: readonly ServiceManifest[] = [
  webBuilderService,
  legalService,
  ecommerceService,
]

export const SERVICE_BY_ID = Object.fromEntries(
  SERVICES.map((service) => [service.id, service]),
) as Record<ServiceId, ServiceManifest>

/** Semua koleksi milik layanan, digabung sesuai urutan SERVICES. */
export const SERVICE_COLLECTIONS = SERVICES.flatMap((service) => [...service.collections])

/**
 * Peta slug → modul, satu-satunya sumber untuk module gate di Payload.
 * Koleksi shared/control plane sengaja tidak masuk peta ini.
 */
export const SERVICE_MODULE_BY_COLLECTION: Record<string, ServiceManifest['moduleKey']> =
  Object.fromEntries(
    SERVICES.flatMap((service) =>
      service.moduleGatedCollectionSlugs.map((slug) => [slug, service.moduleKey]),
    ),
  )

export function assertServiceRegistry(): void {
  const ids = SERVICES.map((service) => service.id)
  if (new Set(ids).size !== ids.length) {
    throw new Error('Service registry memiliki ID ganda.')
  }

  const slugs = SERVICES.flatMap((service) => service.collections.map((collection) => collection.slug))
  if (slugs.some((slug) => !slug)) {
    throw new Error('Setiap koleksi layanan wajib memiliki slug.')
  }
  if (new Set(slugs).size !== slugs.length) {
    throw new Error('Service registry memiliki slug koleksi ganda.')
  }

  for (const service of SERVICES) {
    const owned = new Set(service.collections.map((collection) => String(collection.slug)))
    for (const slug of service.moduleGatedCollectionSlugs) {
      if (!owned.has(slug)) {
        throw new Error(
          `Layanan ${service.id} menggate slug "${slug}" yang bukan koleksinya sendiri.`,
        )
      }
    }
  }

  const bridges = SERVICES.flatMap((service) => service.publicBridgeIds)
  if (new Set(bridges).size !== bridges.length) {
    throw new Error('ID jembatan publik layanan harus unik.')
  }
}

assertServiceRegistry()
