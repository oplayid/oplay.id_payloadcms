import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  SERVICES,
  SERVICE_BY_ID,
  SERVICE_MODULE_BY_COLLECTION,
} from '@/platform/services'

const ROOT = process.cwd()

const FORBIDDEN_IMPORTS: Record<string, readonly string[]> = {
  legal: ['@/collections/ecommerce/', '@/collections/webBuilder/', '../ecommerce/', '../webBuilder/'],
  ecommerce: ['@/collections/legal/', '@/collections/webBuilder/', '../legal/', '../webBuilder/'],
  webBuilder: ['@/collections/legal/', '@/collections/ecommerce/', '../legal/', '../ecommerce/'],
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

function sourceFiles(dir: string): string[] {
  return walk(path.join(ROOT, 'src/collections', dir)).filter((file) => file.endsWith('.ts'))
}

describe('batas antar core', () => {
  it.each(Object.entries(FORBIDDEN_IMPORTS))(
    '%s tidak mengimpor koleksi layanan lain',
    (service, forbidden) => {
      for (const file of sourceFiles(service)) {
        const source = readFileSync(file, 'utf8')
        for (const prefix of forbidden) {
          expect(source.includes(`'${prefix}`), `${path.relative(ROOT, file)} → ${prefix}`).toBe(
            false,
          )
        }
      }
    },
  )

  it('memetakan setiap slug yang digate ke modul pemiliknya', () => {
    for (const service of SERVICES) {
      for (const slug of service.moduleGatedCollectionSlugs) {
        expect(SERVICE_MODULE_BY_COLLECTION[slug]).toBe(service.moduleKey)
      }
    }
  })

  it('menjaga identitas layanan tetap stabil', () => {
    expect(SERVICES.map((service) => service.id)).toEqual([
      'web-builder',
      'legal-cases',
      'ecommerce-catalog',
    ])
    expect(SERVICE_BY_ID['legal-cases'].labelKey).toBe('admin.services.legal')
  })

  it('milik bridge publik unik dan jelas arahnya', () => {
    const bridges = SERVICES.flatMap((service) => service.publicBridgeIds)
    expect(new Set(bridges).size).toBe(bridges.length)
    expect(bridges).toContain('legal-impact-stats')
    expect(bridges).toContain('public-catalog-products')
  })
})
