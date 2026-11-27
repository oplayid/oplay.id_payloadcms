/**
 * Membersihkan index MongoDB legacy pada koleksi `tenants`.
 *
 * Field `domain` sudah tidak dipakai. Index unik lamanya bisa menghalangi
 * pembuatan tenant baru karena MongoDB menganggap field yang kosong sebagai
 * `null`. Skrip ini menghapus index tersebut bila masih ada; tidak membuat
 * index `domain` baru.
 *
 * Index unik lama pada `customDomains.domain` juga dihapus: keunikan domain
 * divalidasi hook `beforeValidate`, sementara index unik menolak tenant yang
 * tidak punya custom domain. Index non-unik tetap dibuat untuk query resolver.
 *
 * Jalankan sekali:
 *   pnpm fix:tenant-indexes
 *
 * Aman dijalankan berulang (idempotent).
 */
import { getPayload } from 'payload'
import config from '../payload.config'
import { ROOT_TENANT_WHERE } from '../lib/webbuilder/tenantIdentity'

const COLLECTION = 'tenants'
const LEGACY_INDEX_NAME = 'domain_1'
const DOMAIN_INDEX_NAME = 'customDomains.domain_1'

type MongoIndex = {
  name?: string
  unique?: boolean
  key?: Record<string, number>
}

type MongoDb = {
  collection: (name: string) => {
    indexes: () => Promise<MongoIndex[]>
    dropIndex: (name: string) => Promise<unknown>
    createIndex: (key: Record<string, number>, options?: Record<string, unknown>) => Promise<unknown>
  }
}

async function main() {
  const payload = await getPayload({ config })

  const connection = (payload.db as unknown as { connection?: { db?: MongoDb } }).connection
  const db = connection?.db

  if (!db) {
    throw new Error('Koneksi MongoDB tidak tersedia. Pastikan DATABASE_URL valid.')
  }

  const collection = db.collection(COLLECTION)

  let indexes: MongoIndex[] = []
  try {
    indexes = await collection.indexes()
  } catch {
    payload.logger.info(
      `Koleksi "${COLLECTION}" belum ada. Tidak ada index yang perlu dibersihkan.`,
    )
    process.exit(0)
  }

  const domainIndex = indexes.find((index) => index.name === LEGACY_INDEX_NAME)
  if (domainIndex) {
    await collection.dropIndex(LEGACY_INDEX_NAME)
    payload.logger.info(`Index legacy "${LEGACY_INDEX_NAME}" dihapus.`)
  } else {
    payload.logger.info(`Index legacy "${LEGACY_INDEX_NAME}" sudah tidak ada.`)
  }

  const customDomainIndex = indexes.find((index) => index.name === DOMAIN_INDEX_NAME)
  if (customDomainIndex?.unique) {
    await collection.dropIndex(DOMAIN_INDEX_NAME)
    await collection.createIndex({ 'customDomains.domain': 1 }, { background: true })
    payload.logger.info(
      `Index "${DOMAIN_INDEX_NAME}" diubah dari unik menjadi non-unik.`,
    )
  } else {
    payload.logger.info(`Index "${DOMAIN_INDEX_NAME}" sudah tidak unik.`)
  }

  // Tenant platform tetap memakai navbar/footer di dalam blok halaman
  // (perilaku lama), jadi layout default-nya "canvas".
  const platform = await payload.find({
    collection: 'tenants',
    where: ROOT_TENANT_WHERE as never,
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const platformTenant = platform.docs[0] as
    | { id: string; defaultLayoutMode?: string | null }
    | undefined

  if (platformTenant && platformTenant.defaultLayoutMode !== 'canvas') {
    await payload.update({
      collection: 'tenants',
      id: platformTenant.id,
      data: { defaultLayoutMode: 'canvas', isRootPlatform: true } as never,
      depth: 0,
      overrideAccess: true,
      context: { skipTenantValidation: true },
    })
    payload.logger.info('Tenant platform diatur ke layout "canvas".')
  }

  const finalIndexes = await collection.indexes()
  payload.logger.info(
    `Index tenants saat ini: ${finalIndexes
      .map((index) => `${index.name}${index.unique ? ' (unique)' : ''}`)
      .join(', ')}`,
  )
}

try {
  await main()
  process.exit(0)
} catch (error) {
  console.error('Gagal memperbaiki index tenants:', error)
  process.exit(1)
}
