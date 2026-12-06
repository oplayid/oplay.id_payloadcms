/**
 * Utilitas murni untuk field rich text di dashboard.
 *
 * Data rich text disimpan sebagai Lexical JSON standar Payload (`{ root: ... }`).
 * Helper di sini hanya menormalkan struktur dan tidak pernah membuang node yang
 * tidak dikenali editor dashboard. Dengan begitu konten yang dibuat lewat
 * `/admin` (gambar, relasi, garis pemisah, atau blok kustom) tetap utuh saat
 * artikel diedit lewat `/dashboard`.
 */

export type LexicalState = { root: Record<string, unknown> }

/** Node yang dirender langsung (native) oleh editor dashboard. */
export const NATIVE_NODE_TYPES = new Set([
  'root',
  'paragraph',
  'text',
  'heading',
  'quote',
  'list',
  'listitem',
  'link',
  'autolink',
])

/** Node yang selalu didaftarkan agar dapat dipertahankan dan disisipkan. */
export const PRESERVED_NODE_TYPES = ['upload', 'relationship', 'horizontalrule'] as const

export const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const

export type HeadingTag = (typeof HEADING_TAGS)[number]

export function textNode(text: string): Record<string, unknown> {
  return {
    type: 'text',
    version: 1,
    text,
    format: 0,
    style: '',
    mode: 'normal',
    detail: 0,
  }
}

export function paragraphNode(
  children: Record<string, unknown>[] = [],
): Record<string, unknown> {
  return {
    type: 'paragraph',
    version: 1,
    children,
    direction: null,
    format: '',
    indent: 0,
    textFormat: 0,
  }
}

export function rootNode(
  children: Record<string, unknown>[],
): Record<string, unknown> {
  return {
    type: 'root',
    version: 1,
    children,
    direction: null,
    format: '',
    indent: 0,
  }
}

export function emptyLexicalState(): LexicalState {
  return { root: rootNode([paragraphNode([])]) }
}

export function parseLexicalState(value: unknown): LexicalState {
  let source = value
  if (typeof source === 'string' && source.trim()) {
    try {
      source = JSON.parse(source)
    } catch {
      return emptyLexicalState()
    }
  }
  if (source && typeof source === 'object' && 'root' in (source as Record<string, unknown>)) {
    return source as LexicalState
  }
  return emptyLexicalState()
}

/**
 * Normalisasi struktur tanpa mengubah tipe node. Node asing dibiarkan apa
 * adanya supaya serialisasi ulang tidak menghilangkan data.
 */
function normalizeNode(node: unknown): Record<string, unknown> | null {
  if (!node || typeof node !== 'object') return null
  const record = node as Record<string, unknown>
  const type = typeof record.type === 'string' ? record.type : ''
  const rawChildren = record.children
  const children = Array.isArray(rawChildren)
    ? rawChildren
        .map(normalizeNode)
        .filter((entry): entry is Record<string, unknown> => Boolean(entry))
    : []

  if (type === 'root') {
    return { ...record, children: children.length > 0 ? children : [paragraphNode([])] }
  }
  if (type === 'text') {
    return { ...record, text: typeof record.text === 'string' ? record.text : '' }
  }
  if (type === 'heading' && !HEADING_TAGS.includes(String(record.tag) as HeadingTag)) {
    // Hanya heading rusak (tag di luar h1-h6) yang diturunkan menjadi paragraf.
    return paragraphNode(children)
  }
  if (!Array.isArray(rawChildren)) return { ...record }
  return { ...record, children }
}

export function sanitizeLexicalState(value: unknown): LexicalState {
  const parsed = parseLexicalState(value)
  const root = normalizeNode(parsed.root)
  return { root: root ?? rootNode([paragraphNode([])]) }
}

/** Kumpulan tipe node non-native yang perlu didaftarkan sebagai node passthrough. */
export function collectPreservedNodeTypes(value: unknown): string[] {
  const result = new Set<string>()
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const record = node as Record<string, unknown>
    const type = typeof record.type === 'string' ? record.type : ''
    if (type && type !== 'root' && !NATIVE_NODE_TYPES.has(type)) result.add(type)
    if (Array.isArray(record.children)) record.children.forEach(visit)
  }
  visit(parseLexicalState(value).root)
  return [...result]
}

/** True bila ada node yang bukan bagian dari fitur default maupun passthrough. */
export function hasUnknownNodeTypes(value: unknown): boolean {
  return collectPreservedNodeTypes(value).some(
    (type) => !(PRESERVED_NODE_TYPES as readonly string[]).includes(type),
  )
}
