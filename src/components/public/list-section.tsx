import type { ReactNode } from 'react'

import SectionHeader from '@/components/public/section-header'
import type { MessageKey } from '@/i18n/messages'

/** Daftar generik untuk permukaan publik; tidak tahu jenis datanya. */
export default function ListSection<T extends { id: string }>({
  locale,
  titleKey,
  descriptionKey,
  items,
  renderItem,
  empty,
}: {
  locale: string
  titleKey: MessageKey
  descriptionKey?: MessageKey
  items: T[]
  renderItem: (item: T) => ReactNode
  empty?: ReactNode
}) {
  return (
    <section className="space-y-5">
      <SectionHeader
        descriptionKey={descriptionKey}
        locale={locale}
        titleKey={titleKey}
      />
      {items.length === 0 ? (
        empty
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{items.map(renderItem)}</div>
      )}
    </section>
  )
}
