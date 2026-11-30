import Link from 'next/link'

import StatusBadge from '@/components/public/status-badge'
import { translate } from '@/i18n/messages'
import type { PublicCardVM } from '@/lib/public/types'

/** Drawer tanpa JavaScript: query `?product=slug` cukup untuk URL shareable. */
export default function ProductDetailDrawer({
  product,
  locale,
  closeHref,
}: {
  product: PublicCardVM | null
  locale: string
  closeHref: string
}) {
  if (!product) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <Link
        aria-label={translate(locale, 'ecommerce.public.detailClose')}
        className="absolute inset-0 bg-black/50"
        href={closeHref}
      />
      <aside
        aria-label={translate(locale, 'ecommerce.public.detailTitle')}
        className="relative z-10 h-full w-full max-w-md overflow-y-auto border-l border-border bg-background p-6 shadow-xl"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              {translate(locale, 'ecommerce.public.detailTitle')}
            </p>
            <h2 className="mt-1 text-2xl font-semibold">{product.title}</h2>
          </div>
          <Link
            aria-label={translate(locale, 'ecommerce.public.detailClose')}
            className="app-focus-ring rounded-lg border border-border px-3 py-1.5 text-sm"
            href={closeHref}
          >
            {translate(locale, 'common.close')}
          </Link>
        </div>

        {product.image ? (
          <div className="mt-5 aspect-[4/3] overflow-hidden rounded-xl bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt={product.imageAlt || product.title}
              className="h-full w-full object-cover"
              src={product.image}
            />
          </div>
        ) : null}

        <div className="mt-5 space-y-5">
          <div className="text-lg">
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
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {translate(locale, 'ecommerce.public.detailDescription')}
              </p>
              <p className="text-sm leading-relaxed">{product.description}</p>
            </div>
          ) : null}
          {product.details?.length ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {translate(locale, 'ecommerce.public.detailVariants')}
              </p>
              <ul className="space-y-1 text-sm">
                {product.details.map((detail) => (
                  <li className="rounded-lg border border-border px-3 py-2" key={detail}>
                    {detail}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {product.actionHref && product.actionLabelKey ? (
            <a
              className="inline-flex w-full items-center justify-center rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground"
              href={product.actionHref}
              rel="noopener noreferrer"
              target="_blank"
            >
              {translate(locale, product.actionLabelKey)}
            </a>
          ) : null}
        </div>
      </aside>
    </div>
  )
}
