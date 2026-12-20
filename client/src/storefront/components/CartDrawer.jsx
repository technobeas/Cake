import { useMemo } from 'react'
import { Link } from '../lib/router'
import { AlertTriangle, Heart, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Drawer } from '../../design-system/components/overlays/Drawer'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Button } from '../../design-system/components/buttons/Button'
import { QuantitySelector } from '../../design-system/components/forms/QuantitySelector'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { formatINR } from '../../design-system/utilities/money'
import { productPath } from '../../lib/tenant'
import { brand } from '../data/brand'
import { useCatalog } from '../lib/CatalogContext'
import {
  buildCartItem,
  calculateAdvance,
  cartSubtotal,
  getDefaultSelection,
  itemConfigSummary,
} from '../lib/pricing'
import { useCartStore } from '../store/cart'
import { useWishlistStore } from '../store/wishlist'
import { cn } from '../../design-system/utilities/cn'

export function CartDrawer() {
  const items = useCartStore((state) => state.items)
  const isOpen = useCartStore((state) => state.isOpen)
  const closeCart = useCartStore((state) => state.closeCart)
  const updateQuantity = useCartStore((state) => state.updateQuantity)
  const removeItem = useCartStore((state) => state.removeItem)
  const addItem = useCartStore((state) => state.addItem)
  const wishlistIds = useWishlistStore((state) => state.ids)
  const toggleWishlist = useWishlistStore((state) => state.toggle)
  const { products, loading: catalogueLoading, shop } = useCatalog()
  // Until the catalogue has actually arrived, a missing product means “not
  // loaded yet”, not “unavailable”. Only judge availability once we have a shop
  // payload to compare against.
  const catalogueReady = !catalogueLoading && Boolean(shop)

  const bySlug = useMemo(
    () => new Map((products ?? []).map((product) => [product.slug, product])),
    [products],
  )
  const byId = useMemo(
    () => new Map((products ?? []).map((product) => [product.id, product])),
    [products],
  )

  const lines = useMemo(
    () =>
      items.map((item) => {
        const product = bySlug.get(item.slug) ?? byId.get(item.productId) ?? null
        const unavailable =
          catalogueReady && (!product || product.soldOut || product.sellable === false)
        return {
          item,
          product,
          image: product?.images?.[0]?.src || item.image || '',
          unavailable,
          reason: !product
            ? 'No longer in the collection'
            : product.soldOut
              ? 'Sold out right now'
              : 'Not available for this date',
        }
      }),
    [items, bySlug, byId, catalogueReady],
  )

  const unavailableLines = lines.filter((line) => line.unavailable)
  const subtotal = cartSubtotal(items)
  const advance = calculateAdvance(subtotal)

  const suggestions = useMemo(() => {
    const inBag = new Set(items.flatMap((item) => [item.productId, item.slug]))
    const eligible = (product) =>
      product &&
      !inBag.has(product.id) &&
      !inBag.has(product.slug) &&
      !product.soldOut &&
      product.sellable !== false &&
      product.images?.[0]?.src

    const pairedSlugs = items.flatMap(
      (item) => bySlug.get(item.slug)?.pairsWith ?? [],
    )
    const paired = pairedSlugs.map((slug) => bySlug.get(slug)).filter(eligible)

    const cartCategories = new Set(
      items.flatMap((item) => bySlug.get(item.slug)?.categories ?? []),
    )
    const similar = (products ?? []).filter(
      (product) =>
        eligible(product) &&
        product.categories?.some((category) => cartCategories.has(category)),
    )

    const fill = [...(products ?? [])]
      .filter(eligible)
      .sort(
        (a, b) =>
          Number(Boolean(b.badges?.includes('bestseller'))) -
          Number(Boolean(a.badges?.includes('bestseller'))),
      )

    const seen = new Set()
    return [...paired, ...similar, ...fill]
      .filter((product) => {
        if (seen.has(product.id)) return false
        seen.add(product.id)
        return true
      })
      .slice(0, 3)
  }, [items, products, bySlug])

  function handleRemove(item) {
    removeItem(item.key)
    toast('Removed from your bag', { description: item.name })
  }

  function removeUnavailable() {
    unavailableLines.forEach(({ item }) => removeItem(item.key))
    toast.success('Unavailable items removed', {
      description: 'Your bag is ready to check out again.',
    })
  }

  function quickAdd(product) {
    const line = buildCartItem(product, getDefaultSelection(product), 1)
    addItem(line)
    toast.success('Added to your bag', {
      description: `${product.name} · ${formatINR(line.unitPrice)}`,
    })
  }

  return (
    <Drawer
      open={isOpen}
      onClose={closeCart}
      title="Your bag"
      footer={
        items.length > 0 ? (
          <div>
            <div className="flex items-baseline justify-between">
              <span className="text-[0.7rem] uppercase tracking-[0.16em] text-muted">Subtotal</span>
              <span className="font-display text-2xl tabular-nums text-ink">{formatINR(subtotal)}</span>
            </div>

            {unavailableLines.length > 0 ? (
              <div className="mt-3 rounded-sm border border-warning/30 bg-warning/[0.07] px-3 py-2.5">
                <p className="flex items-start gap-2 text-[0.72rem] leading-relaxed text-ink">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
                  {unavailableLines.length === 1
                    ? 'One item is unavailable. Remove it to continue.'
                    : `${unavailableLines.length} items are unavailable. Remove them to continue.`}
                </p>
                <button
                  type="button"
                  onClick={removeUnavailable}
                  className="mt-2 text-[0.66rem] uppercase tracking-[0.12em] text-brand hover:text-ink"
                >
                  Remove unavailable items
                </button>
              </div>
            ) : (
              <>
                <p className="mt-1.5 text-[0.72rem] leading-relaxed text-muted">
                  {brand.checkout.taxNote} A 30% advance of {formatINR(advance)} is payable at checkout.
                </p>
                <Button to="/checkout" onClick={closeCart} className="mt-4 w-full" trailingIcon={null}>
                  Proceed to checkout
                </Button>
              </>
            )}

            <button
              type="button"
              onClick={closeCart}
              className="mt-3 w-full text-center text-[0.68rem] uppercase tracking-[0.16em] text-muted transition-colors hover:text-ink"
            >
              Continue browsing
            </button>
          </div>
        ) : null
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your bag is waiting"
          description="A little sweetness would look lovely here. Explore the collection and find something worth celebrating."
          action={
            <Button to="/shop" onClick={closeCart}>
              Explore the collection
            </Button>
          }
        />
      ) : (
        <>
          <ul className="divide-y divide-line/55 px-5 sm:px-6">
            {lines.map(({ item, product, image, unavailable, reason }) => (
              <li key={item.key} className={cn('flex gap-4 py-5', unavailable && 'opacity-80')}>
                <Link to={productPath(item.slug)} onClick={closeCart} className="shrink-0">
                  <span className="relative block">
                    <SmartImage
                      src={image}
                      alt={item.name}
                      className={cn('h-24 w-20 rounded-sm', unavailable && 'grayscale')}
                    />
                    {unavailable ? (
                      <span className="absolute inset-x-0 bottom-0 bg-danger/90 px-1 py-1 text-center text-[0.5rem] font-medium uppercase tracking-[0.1em] text-white">
                        Unavailable
                      </span>
                    ) : null}
                  </span>
                </Link>

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        to={productPath(item.slug)}
                        onClick={closeCart}
                        className="font-display text-lg leading-tight text-ink transition-colors hover:text-brand"
                      >
                        {item.name}
                      </Link>
                      <p className="mt-1 text-[0.68rem] leading-relaxed text-muted">
                        {itemConfigSummary(item)}
                      </p>
                      {item.message ? (
                        <p className="mt-1 text-[0.68rem] italic text-muted/80">
                          “{item.message}”
                        </p>
                      ) : null}
                      {unavailable ? (
                        <p className="mt-1.5 inline-flex items-center gap-1.5 text-[0.66rem] font-medium text-danger">
                          <AlertTriangle className="size-3" /> {reason}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemove(item)}
                      aria-label={
                        unavailable
                          ? `Remove unavailable item ${item.name} from bag`
                          : `Remove ${item.name} from bag`
                      }
                      className={cn(
                        'shrink-0 rounded-full p-1 transition-colors hover:bg-sand hover:text-danger',
                        unavailable ? 'text-danger' : 'text-muted/60',
                      )}
                    >
                      <Trash2 className="size-4" strokeWidth={1.5} />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    {unavailable ? (
                      <div className="flex flex-wrap items-center gap-3">
                        {product ? (
                          <button
                            type="button"
                            onClick={() => {
                              const saved = toggleWishlist(product.id)
                              toast.success(saved ? 'Saved to your cakes' : 'Removed from saved cakes', {
                                description: product.name,
                              })
                            }}
                            className={cn(
                              'inline-flex items-center gap-1.5 text-[0.64rem] uppercase tracking-[0.12em]',
                              wishlistIds.includes(product.id)
                                ? 'text-brand'
                                : 'text-muted hover:text-brand',
                            )}
                          >
                            <Heart
                              className="size-3"
                              fill={wishlistIds.includes(product.id) ? 'currentColor' : 'none'}
                            />
                            {wishlistIds.includes(product.id) ? 'Saved' : 'Save for later'}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => handleRemove(item)}
                          className="text-[0.64rem] uppercase tracking-[0.12em] text-danger hover:text-ink"
                        >
                          Remove item
                        </button>
                      </div>
                    ) : (
                      <QuantitySelector
                        value={item.quantity}
                        min={1}
                        max={10}
                        size="sm"
                        label={`Quantity for ${item.name}`}
                        onChange={(quantity) => updateQuantity(item.key, quantity)}
                      />
                    )}
                    <span
                      className={cn(
                        'text-[0.82rem] font-medium tabular-nums',
                        unavailable ? 'text-muted line-through' : 'text-ink',
                      )}
                    >
                      {formatINR(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {suggestions.length > 0 ? (
            <section aria-label="Add something small" className="border-t border-line/55 px-5 pb-6 pt-5 sm:px-6">
              <p className="text-[0.6rem] font-medium uppercase tracking-[0.18em] text-brand">
                Add something small
              </p>
              <p className="mt-1 text-[0.7rem] text-muted">
                Little extras that travel well with a celebration.
              </p>
              <ul className="mt-3 space-y-2">
                {suggestions.map((product) => (
                  <li
                    key={product.id}
                    className="flex items-center gap-3 rounded-sm border border-line/60 bg-paper/70 p-2.5"
                  >
                    <Link to={productPath(product.slug)} onClick={closeCart} className="shrink-0">
                      <SmartImage
                        src={product.images[0]?.src}
                        alt={product.name}
                        className="h-12 w-12 rounded-sm"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.76rem] font-medium text-ink">{product.name}</p>
                      <p className="text-[0.66rem] text-muted">{formatINR(product.basePrice)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => quickAdd(product)}
                      aria-label={`Add ${product.name} to bag`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line text-brand transition-colors hover:border-ink hover:bg-ink hover:text-canvas"
                    >
                      <Plus className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </Drawer>
  )
}
