import { getMessages, translate, type MessageKey } from '@/i18n/messages'

type LocalizableMeta = {
  label: string
  singular: string
  description: string
  group?: string
  columns: Array<{ label: string }>
  filter?: { label: string }
}

function resolveMessage(locale: unknown, value: string): string {
  const source = getMessages('id') as unknown as Record<string, unknown>
  const found = value.split('.').reduce<unknown>((current, segment) => {
    if (!current || typeof current !== 'object') return undefined
    return (current as Record<string, unknown>)[segment]
  }, source)

  return typeof found === 'string' ? translate(locale, value as MessageKey) : value
}

/**
 * Metadata menyimpan MessageKey, tetapi komponen klien menerima string yang
 * sudah diterjemahkan. Web Builder masih memakai label lama dan sengaja
 * dibiarkan apa adanya bila bukan kunci katalog.
 */
export function localizeCollectionMeta<T extends LocalizableMeta>(
  meta: T,
  locale: unknown,
): T {
  return {
    ...meta,
    label: resolveMessage(locale, meta.label),
    singular: resolveMessage(locale, meta.singular),
    description: resolveMessage(locale, meta.description),
    ...(meta.group ? { group: resolveMessage(locale, meta.group) } : {}),
    columns: meta.columns.map((column) => ({
      ...column,
      label: resolveMessage(locale, column.label),
    })),
    ...(meta.filter
      ? { filter: { ...meta.filter, label: resolveMessage(locale, meta.filter.label) } }
      : {}),
  } as T
}
