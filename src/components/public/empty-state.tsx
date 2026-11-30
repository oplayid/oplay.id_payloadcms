import { Search } from 'lucide-react'

import { translate, type MessageKey } from '@/i18n/messages'

export default function EmptyState({
  locale,
  titleKey,
  descriptionKey,
}: {
  locale: string
  titleKey: MessageKey
  descriptionKey?: MessageKey
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border px-6 py-14 text-center">
      <Search aria-hidden="true" className="h-7 w-7 text-muted-foreground" />
      <div className="space-y-1">
        <p className="font-medium">{translate(locale, titleKey)}</p>
        {descriptionKey ? (
          <p className="text-sm text-muted-foreground">{translate(locale, descriptionKey)}</p>
        ) : null}
      </div>
    </div>
  )
}
