import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const read = (relative: string) =>
  readFileSync(path.join(process.cwd(), 'src/components/webBuilder', relative), 'utf8')

const blockTypes = (source: string): string[] =>
  [...source.matchAll(/^    type: '([^']+)',$/gm)].map((match) => match[1])

const mapKeys = (source: string): string[] =>
  [...source.matchAll(/^  ([A-Za-z][A-Za-z0-9]*): [A-Za-z][A-Za-z0-9]*,$/gm)].map(
    (match) => match[1],
  )

describe('registry blok Web Builder', () => {
  const metaTypes = blockTypes(read('componentRegistryMeta.ts')).sort()

  it('memiliki metadata tanpa tipe ganda', () => {
    expect(metaTypes.length).toBeGreaterThan(0)
    expect(new Set(metaTypes).size).toBe(metaTypes.length)
  })

  it.each([
    ['server', 'componentRegistryComponents.server.ts'],
    ['klien', 'componentRegistryComponents.client.ts'],
  ])('peta komponen %s mencakup semua tipe metadata', (_label, file) => {
    expect(mapKeys(read(file)).sort()).toEqual(metaTypes)
  })

  it('registry tidak menduplikasi daftar varian secara manual', () => {
    for (const file of ['componentRegistry.ts', 'componentRegistryClient.ts']) {
      const source = read(file)
      expect(source).toContain('COMPONENT_REGISTRY_META.map')
      expect(source).not.toMatch(/^    type: '/m)
    }
  })
})
