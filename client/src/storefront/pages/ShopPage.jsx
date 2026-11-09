import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, SearchX, SlidersHorizontal, X } from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Button } from '../../design-system/components/buttons/Button'
import { Select } from '../../design-system/components/forms/Select'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { BottomSheet } from '../../design-system/components/overlays/BottomSheet'
import { ProductCard } from '../components/ProductCard'
import { ShopFilters } from '../components/ShopFilters'
import { useCatalog } from '../lib/CatalogContext'
import { photo, photos } from '../data/images'
import { formatINR } from '../../design-system/utilities/money'

const FALLBACK_MIN_PRICE = 40000
const FALLBACK_MAX_PRICE = 160000
const DEFAULT_SORT = 'featured'
const DEFAULT_LEAD = 'all'
const DEFAULT_CATEGORY = 'all'
const DEFAULT_FLAVOUR = 'all'

const sortOptions = [
  { id: 'featured', label: 'Featured' },
  { id: 'price-asc', label: 'Price: low to high' },
  { id: 'price-desc', label: 'Price: high to low' },
  { id: 'rating', label: 'Top rated' },
  { id: 'newest', label: 'New arrivals' },
]

export function ShopPage() {
  useDocumentMeta(
    'Shop the collection — The Cake Atelier',
    'Browse handcrafted cakes, cupcakes and celebration bakes. Filter by category, flavour, price and eggless options.',
  )

  const [params, setParams] = useSearchParams()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const { products, categories, loading, error, reload } = useCatalog()

  const priceBounds = useMemo(() => {
    if (products.length === 0) {
      return { min: FALLBACK_MIN_PRICE, max: FALLBACK_MAX_PRICE }
    }
    const prices = products.map((product) => product.basePrice)
    return {
      min: Math.max(0, Math.floor(Math.min(...prices) / 10000) * 10000),
      max: Math.max(FALLBACK_MAX_PRICE, Math.ceil(Math.max(...prices) / 10000) * 10000),
    }
  }, [products])
  const minPriceLimit = priceBounds.min
  const maxPriceLimit = priceBounds.max

  const rawCategory = params.get('category') || DEFAULT_CATEGORY
  const category = categories.some((entry) => entry.id === rawCategory) ? rawCategory : DEFAULT_CATEGORY
  const query = params.get('q') || ''
  const flavour = params.get('flavour') || DEFAULT_FLAVOUR
  const egglessOnly = params.get('eggless') === '1'
  const lead = params.get('lead') || DEFAULT_LEAD
  const sort = params.get('sort') || DEFAULT_SORT
  const rawMax = Number(params.get('max'))
  const maxPrice = rawMax
    ? Math.min(maxPriceLimit, Math.max(minPriceLimit, rawMax * 100))
    : maxPriceLimit

  function updateParam(key, value, defaultValue) {
    const next = new URLSearchParams(params)
    if (!value || value === defaultValue) next.delete(key)
    else next.set(key, String(value))
    setParams(next, { replace: true })
  }

  function clearFilters() {
    setParams(new URLSearchParams(), { replace: true })
  }

  const activeFilters = useMemo(() => {
    const chips = []
    if (category !== DEFAULT_CATEGORY) {
      chips.push({
        key: 'category',
        label: categories.find((entry) => entry.id === category)?.label ?? category,
        remove: () => updateParam('category', DEFAULT_CATEGORY, DEFAULT_CATEGORY),
      })
    }
    if (flavour !== DEFAULT_FLAVOUR) {
      chips.push({
        key: 'flavour',
        label: flavour,
        remove: () => updateParam('flavour', DEFAULT_FLAVOUR, DEFAULT_FLAVOUR),
      })
    }
    if (egglessOnly) {
      chips.push({ key: 'eggless', label: 'Eggless', remove: () => updateParam('eggless', '', '') })
    }
    if (lead !== DEFAULT_LEAD) {
      chips.push({
        key: 'lead',
        label: lead === '48' ? 'Ready in 48h' : 'Pre-order',
        remove: () => updateParam('lead', DEFAULT_LEAD, DEFAULT_LEAD),
      })
    }
    if (maxPrice < maxPriceLimit) {
      chips.push({
        key: 'max',
        label: `Up to ${formatINR(maxPrice)}`,
        remove: () => updateParam('max', '', ''),
      })
    }
    if (query) {
      chips.push({ key: 'q', label: `“${query}”`, remove: () => updateParam('q', '', '') })
    }
    return chips
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, categories, flavour, egglessOnly, lead, maxPrice, maxPriceLimit, query, params])

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase()
    const list = products.filter((product) => {
      if (category !== DEFAULT_CATEGORY && !product.categories.includes(category)) return false
      if (flavour !== DEFAULT_FLAVOUR && product.flavourProfile !== flavour) return false
      if (egglessOnly && !product.eggOptions.some((option) => option.id === 'eggless')) return false
      if (product.basePrice > maxPrice) return false
      if (lead === '48' && product.prepTimeHours > 48) return false
      if (lead === '72' && product.prepTimeHours < 72) return false
      if (term) {
        const haystack = [
          product.name,
          product.tagline,
          product.description,
          ...product.categories,
          ...product.flavours.map((entry) => entry.label),
        ]
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(term)) return false
      }
      return true
    })

    return [...list].sort((a, b) => {
      if (sort === 'price-asc') return a.basePrice - b.basePrice
      if (sort === 'price-desc') return b.basePrice - a.basePrice
      if (sort === 'rating') return b.rating - a.rating
      if (sort === 'newest') {
        return Number(b.badges.includes('new')) - Number(a.badges.includes('new')) || b.rating - a.rating
      }
      return Number(b.featured) - Number(a.featured) || b.rating - a.rating
    })
  }, [category, flavour, egglessOnly, maxPrice, lead, products, query, sort])

  const activeCount = activeFilters.length

  const filtersPanel = (
    <ShopFilters
      category={category}
      onCategory={(next) => updateParam('category', next, DEFAULT_CATEGORY)}
      flavour={flavour}
      onFlavour={(next) => updateParam('flavour', next, DEFAULT_FLAVOUR)}
      egglessOnly={egglessOnly}
      onEggless={(next) => updateParam('eggless', next ? '1' : '', '')}
      lead={lead}
      onLead={(next) => updateParam('lead', next, DEFAULT_LEAD)}
      maxPrice={maxPrice}
      onMaxPrice={(next) =>
        updateParam('max', next === maxPriceLimit ? '' : Math.round(next / 100), '')
      }
      onClear={clearFilters}
      activeCount={activeCount}
      resultCount={filteredProducts.length}
      maxPriceLimit={maxPriceLimit}
      minPriceLimit={minPriceLimit}
      categories={categories}
    />
  )

  return (
    <div>
      <PageHeader
        eyebrow="Shop"
        title="The collection"
        description="Ten cakes and cupcakes, each made in limited batches. Browse by occasion, flavour or the way you like your sponge."
      />

      <Container className="py-8 sm:py-10">
        <div className="relative mb-9 overflow-hidden rounded-md">
          <SmartImage
            src={photo(photos.chocolateCake, 1600)}
            alt="Chocolate cake finished with piped chocolate cream"
            className="h-[13rem] w-full sm:h-[16rem]"
            loading="eager"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              backgroundImage:
                'linear-gradient(90deg, rgba(50,30,32,0.78), rgba(50,30,32,0.22) 60%, transparent)',
            }}
          />
          <div className="absolute inset-0 flex items-end p-6 sm:p-9">
            <div className="max-w-md">
              <Eyebrow tone="light">Made fresh for your date</Eyebrow>
              <p className="mt-2 font-display text-2xl leading-snug text-white sm:text-3xl">
                Every cake is made for one celebration. Choose yours.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-10 lg:grid-cols-[15.5rem_minmax(0,1fr)] lg:gap-12">
          <aside className="hidden lg:block">
            <div className="sticky top-28">{filtersPanel}</div>
          </aside>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3 border-b border-line/60 pb-4">
              <div className="relative min-w-0 flex-1 sm:max-w-xs">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-1/2 size-4 -translate-y-1/2 text-muted"
                  strokeWidth={1.5}
                />
                <label htmlFor="shop-search" className="sr-only">
                  Search this collection
                </label>
                <input
                  id="shop-search"
                  type="search"
                  value={query}
                  onChange={(event) => updateParam('q', event.target.value, '')}
                  placeholder="Search this collection"
                  className="h-10 w-full border-0 border-b border-line bg-transparent pl-6 pr-6 text-[0.82rem] text-ink placeholder:text-muted/50 focus:border-ink focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => updateParam('q', '', '')}
                    aria-label="Clear search"
                    className="absolute right-0 top-1/2 -translate-y-1/2 text-muted hover:text-ink"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="ml-auto flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setFiltersOpen(true)}
                  className="inline-flex h-10 items-center gap-2 rounded-sm border border-line px-3 text-[0.66rem] uppercase tracking-[0.12em] text-ink transition-colors hover:border-ink lg:hidden"
                >
                  <SlidersHorizontal className="size-3.5" />
                  Filters
                  {activeCount > 0 ? (
                    <span className="flex size-4 items-center justify-center rounded-full bg-brand text-[0.5rem] text-white">
                      {activeCount}
                    </span>
                  ) : null}
                </button>

                <label htmlFor="sort" className="sr-only">
                  Sort cakes
                </label>
                <Select
                  id="sort"
                  value={sort}
                  onChange={(event) => updateParam('sort', event.target.value, DEFAULT_SORT)}
                  className="h-10 w-[10.5rem] rounded-sm text-[0.7rem] uppercase tracking-[0.08em]"
                >
                  {sortOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[0.68rem] uppercase tracking-[0.1em] text-muted">
                {filteredProducts.length} {filteredProducts.length === 1 ? 'cake' : 'cakes'}
              </p>
              {activeCount > 0 ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-[0.62rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                >
                  Clear all filters
                </button>
              ) : null}
            </div>

            {activeCount > 0 ? (
              <ul className="mt-3 flex flex-wrap gap-2" aria-label="Active filters">
                {activeFilters.map((chip) => (
                  <li key={chip.key}>
                    <button
                      type="button"
                      onClick={chip.remove}
                      className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1 text-[0.65rem] text-ink transition-colors hover:border-ink"
                    >
                      {chip.label}
                      <X className="size-3 text-muted" />
                      <span className="sr-only">Remove filter</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {loading ? (
              <div className="mt-7 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className="animate-pulse">
                    <div className="aspect-[4/5] rounded-md bg-line/40" />
                    <div className="mt-4 h-4 w-2/3 rounded-sm bg-line/50" />
                    <div className="mt-2 h-3 w-1/2 rounded-sm bg-line/40" />
                  </div>
                ))}
              </div>
            ) : error ? (
              <div className="mt-8 rounded-md border border-line/70 bg-paper/50">
                <EmptyState
                  icon={SearchX}
                  title="The collection is taking a moment."
                  description={error}
                  action={
                    <Button variant="outline" onClick={reload}>
                      Try again
                    </Button>
                  }
                />
              </div>
            ) : filteredProducts.length > 0 ? (
              <div className="mt-7 grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 lg:grid-cols-3">
                {filteredProducts.map((product, index) => (
                  <ProductCard key={product.id} product={product} priority={index < 3} />
                ))}
              </div>
            ) : (
              <div className="mt-8 rounded-md border border-line/70 bg-paper/50">
                <EmptyState
                  icon={SearchX}
                  title="No cakes match those filters."
                  description="Try widening the price range, choosing another flavour, or clearing the filters to see the full collection."
                  action={
                    <Button variant="outline" onClick={clearFilters}>
                      Clear all filters
                    </Button>
                  }
                />
              </div>
            )}
          </div>
        </div>
      </Container>

      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter & sort"
        footer={
          <Button onClick={() => setFiltersOpen(false)} className="w-full">
            Show {filteredProducts.length} {filteredProducts.length === 1 ? 'cake' : 'cakes'}
          </Button>
        }
      >
        {filtersPanel}
      </BottomSheet>
    </div>
  )
}
