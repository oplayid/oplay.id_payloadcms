import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

import { describe, expect, it } from 'vitest'

import { catalog } from '@/i18n/catalog'

const ROOT = process.cwd()

const TARGET_DIRS = [
  'src/access/legal',
  'src/app/(dashboard)/dashboard',
  'src/app/(legal)/portal',
  'src/app/(public-services)',
  'src/app/api/cron',
  'src/collections/ecommerce',
  'src/collections/legal',
  'src/components/ecommerce/public',
  'src/components/public',
  'src/endpoints/legal',
  'src/lib/dashboard',
  'src/lib/ecommerce',
  'src/lib/legal',
  'src/lib/public',
]

const TARGET_FILES = ['src/lib/dashboardCrud.ts']

const FORBIDDEN_API_LOCALES = [
  'src/app/api/cron/docket-reminders/route.ts',
  'src/app/api/cron/reconcile-access/route.ts',
  'src/endpoints/legal/conflictCheck.ts',
  'src/lib/legal/portalAccessTokens.ts',
]

/** Teks UI yang sudah punya kunci di katalog dan tidak boleh ditulis ulang. */
const FORBIDDEN_UI_TEXT = [
  'Koleksi tidak dikenal.',
  'Sesi Anda tidak memiliki akses.',
  'Operasi gagal.',
  'Perkara tidak ditemukan pada workspace aktif.',
  'Belum ada data pada filter ini.',
  'Tidak ada acara pada tanggal ini.',
  'Waktu belum diatur',
  'Memuat ruang kerja',
  'Pilih minimal satu data.',
  'Kata Sandi',
  'Status Publikasi',
  'Belum ada keanggotaan tenant.',
  'Gagal memeriksa sesi impersonasi.',
  'Belum ada sesi impersonasi aktif.',
  'Cabang: ',
  'Pisahkan beberapa nilai dengan koma.',
  'Pencarian pihak',
  'Lihat perkara',
]

function sourceFiles(): string[] {
  const files: string[] = []
  const visit = (path: string) => {
    const absolute = join(ROOT, path)
    const stats = statSync(absolute)
    if (stats.isFile()) {
      if (/\.tsx?$/.test(path)) files.push(path)
      return
    }
    for (const entry of readdirSync(absolute)) visit(join(path, entry))
  }
  for (const dir of TARGET_DIRS) visit(dir)
  files.push(...TARGET_FILES)
  return files
}

function walkAll(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    return statSync(full).isDirectory() ? walkAll(full) : [full]
  })
}

function relativePath(file: string): string {
  return relative(ROOT, file).split(sep).join('/')
}

function lookup(path: string): unknown {
  return path.split('.').reduce<unknown>((value, segment) => {
    if (!value || typeof value !== 'object') return undefined
    return (value as Record<string, unknown>)[segment]
  }, catalog.id as unknown as Record<string, unknown>)
}

describe('katalog pesan Legal dan E-Commerce', () => {
  it('memakai kunci katalog yang valid pada semua teks yang diterjemahkan', () => {
    const missing: string[] = []
    const pattern =
      /(?:translate|localizedLabel|localizedFieldLabel)\(\s*(?:[^,()]+,\s*)?'([a-z][\w]*(?:\.[\w]+)+)'|'([a-z][\w]*(?:\.[\w]+)+)'\s+as\s+MessageKey/g

    for (const file of sourceFiles()) {
      const source = readFileSync(join(ROOT, file), 'utf8')
      for (const match of source.matchAll(pattern)) {
        const key = match[1] ?? match[2]
        if (typeof lookup(key) !== 'string') missing.push(`${file}: ${key}`)
      }
    }

    expect(missing).toEqual([])
  })

  it('tidak mengunci locale ke id pada endpoint, cron, dan email', () => {
    const offenders: string[] = []
    for (const file of FORBIDDEN_API_LOCALES) {
      const source = readFileSync(join(ROOT, file), 'utf8')
      if (/translate\(\s*['"]id['"]/.test(source) || /translate\(\s*['"]en['"]/.test(source)) {
        offenders.push(file)
      }
    }
    expect(offenders).toEqual([])
  })

  it('tidak menyimpan ulang teks UI yang sudah ada di katalog', () => {
    const offenders: string[] = []
    for (const file of sourceFiles()) {
      const source = readFileSync(join(ROOT, file), 'utf8')
      for (const text of FORBIDDEN_UI_TEXT) {
        if (source.includes(text)) offenders.push(`${file}: ${text}`)
      }
    }
    expect(offenders).toEqual([])
  })
})

describe('batas permukaan publik', () => {
  it('Legal tidak memiliki halaman publik', () => {
    const offenders: string[] = []
    for (const dir of ['src/app/(frontend)', 'src/app/(public-services)']) {
      for (const file of walkAll(join(ROOT, dir))) {
        const path = relativePath(file)
        if (/(^|\/)(legal|laporan)(\/|$|\.)/.test(path)) offenders.push(path)
      }
    }
    expect(offenders).toEqual([])
  })

  it('tidak membuat namespace atau helper publik Legal', () => {
    expect((catalog.id.legal as Record<string, unknown>).public).toBeUndefined()
    expect((catalog.en.legal as Record<string, unknown>).public).toBeUndefined()
    expect(existsSync(join(ROOT, 'src/components/legal/public'))).toBe(false)
    expect(existsSync(join(ROOT, 'src/lib/legal/publicViews.ts'))).toBe(false)
  })

  it('komponen publik tidak mengimpor atau memanggil layanan Legal', () => {
    const forbidden = ['@/collections/legal/', '@/lib/legal/', 'legal.public.']
    const offenders: string[] = []
    for (const dir of [
      'src/app/(public-services)',
      'src/components/public',
      'src/components/ecommerce/public',
      'src/lib/public',
      'src/lib/ecommerce',
    ]) {
      for (const file of walkAll(join(ROOT, dir))) {
        if (!/\.tsx?$/.test(file)) continue
        const source = readFileSync(file, 'utf8')
        for (const token of forbidden) {
          if (source.includes(token)) offenders.push(`${relativePath(file)}: ${token}`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  it('detail produk E-Commerce tetap satu halaman via query product', () => {
    const routeDir = join(ROOT, 'src/app/(public-services)/ecommerce')
    const nestedRoutes = readdirSync(routeDir).filter((entry) =>
      statSync(join(routeDir, entry)).isDirectory(),
    )
    expect(nestedRoutes).toEqual([])

    const page = readFileSync(join(routeDir, 'page.tsx'), 'utf8')
    const view = readFileSync(join(ROOT, 'src/lib/ecommerce/publicViews.ts'), 'utf8')
    expect(page).toMatch(/params\.product/)
    expect(`${page}\n${view}`).toMatch(/\?product=/)
  })
})
