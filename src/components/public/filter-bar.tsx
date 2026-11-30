import { translate, type MessageKey } from '@/i18n/messages'

export type FilterOption = { value: string; label: string }

/** Form filter generik memakai GET, tetap bekerja tanpa JavaScript. */
export default function FilterBar({
  locale,
  action,
  searchValue,
  categoryValue,
  categories,
  searchPlaceholderKey,
  categoryLabelKey,
  submitLabelKey,
  resetHref,
  resetLabelKey,
}: {
  locale: string
  action: string
  searchValue: string
  categoryValue: string
  categories: FilterOption[]
  searchPlaceholderKey: MessageKey
  categoryLabelKey: MessageKey
  submitLabelKey: MessageKey
  resetHref: string
  resetLabelKey: MessageKey
}) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-3" method="get">
      <label className="flex min-w-56 flex-1 flex-col gap-1">
        <span className="sr-only">{translate(locale, searchPlaceholderKey)}</span>
        <input
          aria-label={translate(locale, searchPlaceholderKey)}
          className="app-focus-ring h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none"
          name="q"
          placeholder={translate(locale, searchPlaceholderKey)}
          type="search"
          value={searchValue}
        />
      </label>
      <label className="flex min-w-48 flex-col gap-1">
        <span className="text-xs text-muted-foreground">
          {translate(locale, categoryLabelKey)}
        </span>
        <select
          aria-label={translate(locale, categoryLabelKey)}
          className="app-focus-ring h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none"
          name="category"
          value={categoryValue}
        >
          {categories.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      <button
        className="app-focus-ring h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        type="submit"
      >
        {translate(locale, submitLabelKey)}
      </button>
      <a
        className="app-focus-ring h-10 inline-flex items-center rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground"
        href={resetHref}
      >
        {translate(locale, resetLabelKey)}
      </a>
    </form>
  )
}
