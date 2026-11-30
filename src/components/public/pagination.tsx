import Link from 'next/link'

import { buttonVariants } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { translate } from '@/i18n/messages'

export default function Pagination({
  locale,
  page,
  totalPages,
  hrefForPage,
}: {
  locale: string
  page: number
  totalPages: number
  hrefForPage: (page: number) => string
}) {
  if (totalPages <= 1) return null

  return (
    <nav
      aria-label={translate(locale, 'common.pagination')}
      className="flex items-center justify-between gap-3 border-t border-border pt-5"
    >
      <Link
        aria-disabled={page <= 1}
        className={cn(
          buttonVariants({ variant: 'outline', size: 'sm' }),
          page <= 1 && 'pointer-events-none opacity-50',
        )}
        href={hrefForPage(page - 1)}
      >
        {translate(locale, 'common.previous')}
      </Link>
      <span className="text-sm text-muted-foreground">
        {page} / {totalPages}
      </span>
      <Link
        aria-disabled={page >= totalPages}
        className={cn(
          buttonVariants({ variant: 'outline', size: 'sm' }),
          page >= totalPages && 'pointer-events-none opacity-50',
        )}
        href={hrefForPage(page + 1)}
      >
        {translate(locale, 'common.next')}
      </Link>
    </nav>
  )
}
