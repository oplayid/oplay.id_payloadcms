import type { Metadata } from 'next'

import ProductDetailDrawer from '@/components/ecommerce/public/product-detail-drawer'
import ProductCard from '@/components/ecommerce/public/product-card'
import EmptyState from '@/components/public/empty-state'
import FilterBar from '@/components/public/filter-bar'
import ListSection from '@/components/public/list-section'
import Pagination from '@/components/public/pagination'
import PublicShell from '@/components/public/public-shell'
import { translate } from '@/i18n/messages'
import { toProductCardVM } from '@/lib/ecommerce/publicViews'
import { resolvePublicTenant, tenantHasModule } from '@/lib/public/tenant'
import { getServerAppLocale } from '@/lib/serverLocale'
import {
  brandingMetadata,
  getRequestBranding,
} from '@/lib/webbuilder/tenantBranding'
import {
  getPublicCatalogCategories,
  getPublicCatalogPage,
  getPublicCatalogProductBySlug,
} from '@/platform/bridges'

const LIMIT = 12

type SearchParams = Promise<Record<string, string | string[] | undefined>>

function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] || ''
  return value || ''
}

function buildHref({
  page,
  q,
  category,
}: {
  page: number
  q: string
  category: string
}): string {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (category) params.set('category', category)
  if (page > 1) params.set('page', String(page))
  const query = params.toString()
  return query ? `/ecommerce?${query}` : '/ecommerce'
}

export async function generateMetadata(): Promise<Metadata> {
  const [{ branding }, locale] = await Promise.all([getRequestBranding(), getServerAppLocale()])
  return brandingMetadata({
    branding,
    title: translate(locale, 'ecommerce.public.meta.title'),
    description: translate(locale, 'ecommerce.public.meta.description'),
  })
}

export default async function EcommercePublicPage({ searchParams }: { searchParams: SearchParams }) {
  const [{ branding }, locale, params, tenant] = await Promise.all([
    getRequestBranding(),
    getServerAppLocale(),
    searchParams,
    resolvePublicTenant(),
  ])

  const shell = {
    branding,
    footer: translate(locale, 'ecommerce.public.footer', { brandName: branding.brandName }),
    locale,
    nav: [{ href: '/ecommerce', labelKey: 'ecommerce.public.nav.catalog' as const }],
  }

  if (!tenant || !tenantHasModule(tenant, 'ecommerce-catalog')) {
    const titleKey = tenant
      ? ('ecommerce.public.unavailableTitle' as const)
      : ('ecommerce.public.tenantUnavailableTitle' as const)
    const descriptionKey = tenant
      ? ('ecommerce.public.unavailableDescription' as const)
      : ('ecommerce.public.tenantUnavailableDescription' as const)

    return (
      <PublicShell {...shell}>
        <div className="mx-auto max-w-xl rounded-xl border border-border bg-surface px-6 py-12 text-center">
          <h1 className="text-2xl font-semibold">{translate(locale, titleKey)}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{translate(locale, descriptionKey)}</p>
        </div>
      </PublicShell>
    )
  }

  const q = first(params.q).trim()
  const categorySlug = first(params.category)
  const requestedPage = Number.parseInt(first(params.page) || '1', 10)
  const page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1
  const productSlug = first(params.product)

  const categories = await getPublicCatalogCategories(tenant.id, locale)
  const categoryID = categorySlug
    ? categories.find((category) => category.slug === categorySlug)?.id || ''
    : ''

  const [result, selectedProduct] = await Promise.all([
    getPublicCatalogPage({
      categoryID: categoryID || undefined,
      limit: LIMIT,
      locale,
      page,
      search: q || undefined,
      tenantID: tenant.id,
    }),
    productSlug
      ? getPublicCatalogProductBySlug(tenant.id, productSlug, locale)
      : Promise.resolve(null),
  ])

  const cards = result.docs.map((product) => toProductCardVM(product, locale))
  const selectedCard = selectedProduct ? toProductCardVM(selectedProduct, locale) : null
  const totalPages = Math.max(1, Math.ceil(result.totalDocs / LIMIT))
  const categoryOptions = [
    { value: '', label: translate(locale, 'ecommerce.public.allCategories') },
    ...categories.map((category) => ({ value: category.slug, label: category.name })),
  ]
  const hrefForPage = (nextPage: number) => buildHref({ category: categorySlug, page: nextPage, q })

  return (
    <PublicShell {...shell}>
      <div className="space-y-8">
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              {translate(locale, 'ecommerce.public.hero.kicker')}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight">
              {translate(locale, 'ecommerce.public.hero.title')}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {translate(locale, 'ecommerce.public.hero.description')}
            </p>
          </div>
          <FilterBar
            action="/ecommerce"
            categories={categoryOptions}
            categoryLabelKey="ecommerce.public.categoryLabel"
            categoryValue={categorySlug}
            locale={locale}
            resetHref="/ecommerce"
            resetLabelKey="ecommerce.public.reset"
            searchPlaceholderKey="ecommerce.public.searchPlaceholder"
            searchValue={q}
            submitLabelKey="ecommerce.public.filter"
          />
          <p className="text-xs text-muted-foreground">
            {translate(locale, 'ecommerce.public.resultCount', { count: result.totalDocs })}
          </p>
        </div>

        <ListSection
          descriptionKey="ecommerce.catalog.subtitle"
          empty={
            <EmptyState
              descriptionKey="ecommerce.public.emptyHint"
              locale={locale}
              titleKey="ecommerce.catalog.empty"
            />
          }
          items={cards}
          locale={locale}
          renderItem={(product) => (
            <ProductCard key={product.id} locale={locale} product={product} />
          )}
          titleKey="ecommerce.catalog.title"
        />

        <Pagination hrefForPage={hrefForPage} locale={locale} page={page} totalPages={totalPages} />
      </div>

      <ProductDetailDrawer
        closeHref={hrefForPage(page)}
        locale={locale}
        product={selectedCard}
      />
    </PublicShell>
  )
}
