import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from '../lib/router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Search, X } from 'lucide-react'
import { useDialog } from '../../design-system/hooks/useDialog'
import { useLockBodyScroll } from '../../design-system/hooks/useLockBodyScroll'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { formatINR } from '../../design-system/utilities/money'
import { readJSON, writeJSON } from '../../design-system/utilities/storage'
import { productPath } from '../../lib/tenant'
import { popularSearches } from '../data/navigation'
import { useCatalog } from '../lib/CatalogContext'
import { useUIStore } from '../store/ui'

const RECENT_KEY = 'atelier.recentSearches.v1'

function matchProducts(products, query) {
  const term = query.trim().toLowerCase()
  if (!term) return []
  return products
    .filter((product) => {
      const haystack = [
        product.name,
        product.tagline,
        product.description,
        ...product.categories,
        ...product.flavours.map((flavour) => flavour.label),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
    .slice(0, 6)
}

export function SearchOverlay() {
  const open = useUIStore((state) => state.searchOpen)
  const closeSearch = useUIStore((state) => state.closeSearch)
  const navigate = useNavigate()
  const panelRef = useRef(null)
  const reduceMotion = useReducedMotion()
  const { products, categories } = useCatalog()
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState([])

  useDialog({ open, onClose: closeSearch, panelRef })
  useLockBodyScroll(open)

  useEffect(() => {
    if (open) {
      const stored = readJSON(RECENT_KEY, [])
      setRecent(Array.isArray(stored) ? stored.slice(0, 5) : [])
    } else {
      setQuery('')
    }
  }, [open])

  const results = useMemo(() => matchProducts(products, query), [products, query])
  const featured = useMemo(
    () => products.filter((product) => product.featured).slice(0, 3),
    [products],
  )

  function remember(term) {
    const cleaned = term.trim()
    if (!cleaned) return
    const next = [cleaned, ...recent.filter((entry) => entry.toLowerCase() !== cleaned.toLowerCase())].slice(0, 5)
    setRecent(next)
    writeJSON(RECENT_KEY, next)
  }

  function submitSearch(term) {
    const cleaned = term.trim()
    if (!cleaned) return
    remember(cleaned)
    closeSearch()
    navigate(`/shop?q=${encodeURIComponent(cleaned)}`)
  }

  function goToProduct(product) {
    remember(query.trim() || product.name)
    closeSearch()
    navigate(productPath(product.slug))
  }

  function clearRecent() {
    setRecent([])
    writeJSON(RECENT_KEY, [])
  }

  if (typeof document === 'undefined') return null

  return createPortal(
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[75]">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={closeSearch}
          />

          <motion.div
            ref={panelRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Search the atelier"
            initial={reduceMotion ? { opacity: 0 } : { y: '-16%', opacity: 0 }}
            animate={reduceMotion ? { opacity: 1 } : { y: 0, opacity: 1 }}
            exit={reduceMotion ? { opacity: 0 } : { y: '-12%', opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 0.61, 0.36, 1] }}
            className="absolute inset-x-0 top-0 max-h-[94dvh] overflow-y-auto bg-canvas shadow-lift"
          >
            <div className="container-editorial pb-10 pt-5 sm:pt-7">
              <div className="flex items-center justify-between">
                <p className="eyebrow text-brand">Search the atelier</p>
                <button
                  type="button"
                  onClick={closeSearch}
                  aria-label="Close search"
                  className="flex size-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-sand hover:text-ink"
                >
                  <X className="size-5" />
                </button>
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault()
                  submitSearch(query)
                }}
                className="mt-5 flex items-center gap-3 border-b border-ink/25 pb-3"
              >
                <Search aria-hidden="true" className="size-5 shrink-0 text-brand" strokeWidth={1.5} />
                <label htmlFor="atelier-search" className="sr-only">
                  Search cakes
                </label>
                <input
                  id="atelier-search"
                  data-autofocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Chocolate, birthday, eggless…"
                  autoComplete="off"
                  className="w-full border-0 bg-transparent font-display text-2xl text-ink placeholder:text-muted/35 focus:outline-none sm:text-3xl"
                />
                <button
                  type="submit"
                  aria-label="Submit search"
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-ink text-canvas transition-colors hover:bg-brand"
                >
                  <ArrowRight className="size-4" />
                </button>
              </form>

              <div className="mt-7 grid gap-9 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.45fr)] lg:gap-14">
                <div className="space-y-7">
                  {recent.length > 0 ? (
                    <div>
                      <div className="flex items-center justify-between">
                        <p className="eyebrow text-muted">Recent searches</p>
                        <button
                          type="button"
                          onClick={clearRecent}
                          className="text-[0.65rem] uppercase tracking-[0.12em] text-muted underline-offset-4 hover:text-brand hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {recent.map((term) => (
                          <li key={term}>
                            <button
                              type="button"
                              onClick={() => {
                                setQuery(term)
                                submitSearch(term)
                              }}
                              className="rounded-full border border-line bg-transparent px-3 py-1.5 text-[0.72rem] text-ink transition-colors hover:border-ink hover:bg-paper"
                            >
                              {term}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  <div>
                    <p className="eyebrow text-muted">Browse by occasion</p>
                    <ul className="mt-3 space-y-2">
                      {popularSearches.map((item) => (
                        <li key={item.label}>
                          <Link
                            to={item.to}
                            onClick={closeSearch}
                            className="group flex items-center justify-between border-b border-line/45 py-2 text-[0.82rem] text-ink transition-colors hover:text-brand"
                          >
                            {item.label}
                            <ArrowRight className="size-3.5 text-muted/50 transition-transform group-hover:translate-x-0.5" />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="hidden lg:block">
                    <p className="eyebrow text-muted">Cake categories</p>
                    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1.5">
                      {categories
                        .filter((category) => category.id !== 'all')
                        .map((category) => (
                          <Link
                            key={category.id}
                            to={`/shop?category=${category.id}`}
                            onClick={closeSearch}
                            className="text-[0.72rem] text-muted transition-colors hover:text-brand"
                          >
                            {category.label}
                          </Link>
                        ))}
                    </div>
                  </div>
                </div>

                <div className="min-w-0">
                  {query.trim() ? (
                    <>
                      <div className="flex items-baseline justify-between gap-4">
                        <p className="eyebrow text-muted">
                          {results.length} {results.length === 1 ? 'cake' : 'cakes'} for “{query.trim()}”
                        </p>
                        {results.length > 0 ? (
                          <Link
                            to={`/shop?q=${encodeURIComponent(query.trim())}`}
                            onClick={closeSearch}
                            className="text-[0.65rem] uppercase tracking-[0.14em] text-brand hover:text-ink"
                          >
                            View all
                          </Link>
                        ) : null}
                      </div>

                      {results.length > 0 ? (
                        <ul className="mt-3 divide-y divide-line/50">
                          {results.map((product) => (
                            <li key={product.id}>
                              <button
                                type="button"
                                onClick={() => goToProduct(product)}
                                className="group flex w-full items-center gap-4 py-3 text-left"
                              >
                                <SmartImage
                                  src={product.images[0].src}
                                  alt={product.images[0].alt}
                                  className="h-20 w-16 shrink-0 rounded-sm"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block font-display text-lg leading-tight text-ink group-hover:text-brand">
                                    {product.name}
                                  </span>
                                  <span className="mt-0.5 block truncate text-[0.72rem] text-muted">
                                    {product.tagline}
                                  </span>
                                </span>
                                <span className="shrink-0 text-[0.72rem] tabular-nums text-ink">
                                  From {formatINR(product.basePrice)}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="mt-4 rounded-md border border-line/70 bg-paper/60 px-5 py-8 text-center">
                          <p className="font-display text-xl text-ink">No cakes found for “{query.trim()}”.</p>
                          <p className="mt-2 text-[0.78rem] text-muted">
                            Try “chocolate”, “birthday” or “cupcakes” — or explore the full collection.
                          </p>
                          <Link
                            to="/shop"
                            onClick={closeSearch}
                            className="mt-4 inline-block text-[0.68rem] uppercase tracking-[0.16em] text-brand underline-offset-4 hover:underline"
                          >
                            Browse all cakes
                          </Link>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="eyebrow text-muted">Popular right now</p>
                      <div className="mt-3 grid grid-cols-3 gap-3">
                        {featured.map((product) => (
                          <Link
                            key={product.id}
                            to={productPath(product.slug)}
                            onClick={closeSearch}
                            className="group block"
                          >
                            <SmartImage
                              src={product.images[0].src}
                              alt={product.images[0].alt}
                              className="aspect-[4/5] w-full rounded-sm"
                              imgClassName="transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                            <p className="mt-2 truncate font-display text-base text-ink group-hover:text-brand">
                              {product.name}
                            </p>
                            <p className="text-[0.68rem] text-muted">From {formatINR(product.basePrice)}</p>
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>,
    document.body,
  )
}
