import Link from 'next/link'

import StatusBadge from '@/components/public/status-badge'
import { translate } from '@/i18n/messages'
import type { PublicCardVM } from '@/lib/public/types'
import { cn } from '@/lib/utils'

export default function ProductCard({
  product,
  locale,
}: {
  product: PublicCardVM
  locale: string
}) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-surface">
      {product.image ? (
        <div className="aspect-[4/3] bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt={product.imageAlt || product.title}
            className="h-full w-full object-cover"
            src={product.image}
          />
        </div>
      ) : null}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">{product.title}</h3>
          {product.meta?.length ? (
            <p className="text-xs text-muted-foreground">{product.meta.join(' · ')}</p>
          ) : null}
        </div>
        <div className="text-sm">
          {product.originalPriceLabel ? (
            <span className="mr-2 text-muted-foreground line-through">
              {product.originalPriceLabel}
            </span>
          ) : null}
          <span className="font-semibold">{product.priceLabel}</span>
        </div>
        {product.status ? (
          <StatusBadge tone={product.statusTone || 'neutral'}>{product.status}</StatusBadge>
        ) : null}
        {product.description ? (
          <p className="line-clamp-2 text-sm text-muted-foreground">{product.description}</p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-1">
          {product.href ? (
            <Link className="text-sm font-medium text-primary hover:underline" href={product.href}>
              {translate(locale, 'common.detailLong')}
            </Link>
          ) : null}
          {product.actionHref && product.actionLabelKey ? (
            <a
              className={cn(
                'inline-flex items-center rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground',
              )}
              href={product.actionHref}
              rel="noopener noreferrer"
              target="_blank"
            >
              {translate(locale, product.actionLabelKey)}
            </a>
          ) : null}
        </div>
      </div>
    </article>
  )
}
