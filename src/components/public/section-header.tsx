import { translate, type MessageKey } from '@/i18n/messages'

export default function SectionHeader({
  locale,
  kickerKey,
  titleKey,
  descriptionKey,
}: {
  locale: string
  kickerKey?: MessageKey
  titleKey: MessageKey
  descriptionKey?: MessageKey
}) {
  return (
    <div className="space-y-2">
      {kickerKey ? (
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          {translate(locale, kickerKey)}
        </p>
      ) : null}
      <h1 className="text-3xl font-semibold tracking-tight">{translate(locale, titleKey)}</h1>
      {descriptionKey ? (
        <p className="max-w-2xl text-sm text-muted-foreground">
          {translate(locale, descriptionKey)}
        </p>
      ) : null}
    </div>
  )
}
