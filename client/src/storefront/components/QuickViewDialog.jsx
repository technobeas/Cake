import { useEffect, useState } from 'react'
import { Link } from '../lib/router'
import { Heart } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog } from '../../design-system/components/overlays/Dialog'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { OptionCard } from '../../design-system/components/forms/OptionCard'
import { OptionGroup } from '../../design-system/components/forms/OptionGroup'
import { QuantitySelector } from '../../design-system/components/forms/QuantitySelector'
import { Button } from '../../design-system/components/buttons/Button'
import { ProductBadge } from '../../design-system/components/badges/ProductBadge'
import { StarRating } from '../../design-system/components/typography/StarRating'
import { AnimatedPrice } from '../../design-system/components/typography/AnimatedPrice'
import { cn } from '../../design-system/utilities/cn'
import { productPath } from '../../lib/tenant'
import { useCatalog } from '../lib/CatalogContext'
import {
  buildCartItem,
  calculateUnitPrice,
  getDefaultSelection,
  isValueSelected,
  itemConfigSummary,
  productOptions,
  selectOptionValue,
} from '../lib/pricing'
import { useCartStore } from '../store/cart'
import { useUIStore } from '../store/ui'
import { useWishlistStore } from '../store/wishlist'

export function QuickViewDialog() {
  const productSlug = useUIStore((state) => state.quickViewId)
  const closeQuickView = useUIStore((state) => state.closeQuickView)
  const { getProductBySlug } = useCatalog()
  const product = productSlug ? getProductBySlug(productSlug) : null

  const [selection, setSelection] = useState(null)
  const [quantity, setQuantity] = useState(1)

  const addItem = useCartStore((state) => state.addItem)
  const openCart = useCartStore((state) => state.openCart)
  const saved = useWishlistStore((state) => (product ? state.ids.includes(product.id) : false))
  const toggleWishlist = useWishlistStore((state) => state.toggle)

  const optionList = product ? productOptions(product) : []
  const optionsSignature = optionList
    .map((option) => `${option.id}:${(option.values ?? []).map((value) => value.id).join(',')}`)
    .join('|')

  useEffect(() => {
    if (product) {
      setSelection(getDefaultSelection(product))
      setQuantity(1)
    }
  }, [product?.id, optionsSignature])

  if (!product || !selection) {
    return <Dialog open={false} onClose={closeQuickView} />
  }

  const unitPrice = calculateUnitPrice(product, selection)

  function addToBag() {
    const item = buildCartItem(product, selection, quantity)
    addItem(item)
    closeQuickView()
    openCart()
    toast.success('Your little treat is in the bag.', {
      description: `${product.name}${itemConfigSummary(item) ? ` · ${itemConfigSummary(item)}` : ''}`,
    })
  }

  return (
    <Dialog
      open={Boolean(productSlug)}
      onClose={closeQuickView}
      title={product.name}
      description={product.tagline}
      size="lg"
      bodyClassName="grid md:grid-cols-[1.02fr_1fr]"
    >
      <div className="relative hidden min-h-[28rem] md:block">
        <SmartImage
          src={product.images[0].src}
          alt={product.images[0].alt}
          className="absolute inset-0 h-full w-full"
        />
        <div className="absolute left-4 top-4 flex flex-wrap gap-1.5">
          {product.badges.map((badge) => (
            <ProductBadge key={badge} type={badge} />
          ))}
        </div>
      </div>

      <div className="p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <StarRating rating={product.rating} count={product.reviewCount} />
          <button
            type="button"
            onClick={() => {
              const nowSaved = toggleWishlist(product.id)
              toast(nowSaved ? 'Saved to your list' : 'Removed from saved cakes')
            }}
            aria-label={saved ? 'Remove from saved cakes' : 'Save this cake'}
            aria-pressed={saved}
            className="flex size-8 items-center justify-center rounded-full border border-line text-ink transition-colors hover:border-brand hover:text-brand"
          >
            <Heart className={cn('size-4', saved && 'fill-brand text-brand')} strokeWidth={1.5} />
          </button>
        </div>

        <p className="mt-3 text-[0.82rem] leading-relaxed text-muted">{product.description}</p>

        <div className="mt-5 space-y-5">
          {optionList.map((option) => {
            const legend =
              option.slug === 'size'
                ? 'Choose your size'
                : option.slug === 'egg'
                  ? 'Cake preference'
                  : option.slug === 'flavour' || option.slug === 'flavor'
                    ? 'Choose flavour'
                    : option.slug === 'add-ons'
                      ? 'Extra special'
                      : option.type === 'MULTI'
                        ? option.name
                        : `Choose ${String(option.name || 'option').toLowerCase()}`
            return (
              <OptionGroup
                key={option.id}
                legend={legend}
                gridClassName={option.type === 'MULTI' ? 'grid-cols-1' : 'grid-cols-2'}
                className="border-t-0 pt-0"
              >
                {(option.values ?? [])
                  .filter((value) => value.isAvailable !== false)
                  .map((value) => (
                    <OptionCard
                      key={value.id}
                      label={value.label}
                      meta={
                        value.serves && value.serves !== '—'
                          ? `Serves ${value.serves}`
                          : undefined
                      }
                      delta={Number(value.delta) || 0}
                      selected={isValueSelected(selection, option, value.id)}
                      onClick={() =>
                        setSelection((current) =>
                          selectOptionValue(product, current, option, value.id),
                        )
                      }
                    />
                  ))}
              </OptionGroup>
            )
          })}
        </div>

        <div className="mt-6 border-t border-line/60 pt-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[0.62rem] uppercase tracking-[0.16em] text-muted">Your total</p>
              <AnimatedPrice value={unitPrice} className="font-display text-3xl text-ink" />
              <p className="mt-0.5 text-[0.68rem] text-muted">
                {product.prepTimeHours}h lead time
                {product.sizes[0]?.serves ? ` · Serves ${product.sizes[0].serves}` : ''}
              </p>
            </div>
            <QuantitySelector
              value={quantity}
              onChange={setQuantity}
              max={10}
              label="Cake quantity"
            />
          </div>

          <Button onClick={addToBag} className="mt-4 w-full">
            Add to bag
          </Button>
          <Link
            to={productPath(product.slug)}
            onClick={closeQuickView}
            className="mt-3 block text-center text-[0.66rem] uppercase tracking-[0.16em] text-muted transition-colors hover:text-brand"
          >
            See full details & flavours
          </Link>
        </div>
      </div>
    </Dialog>
  )
}
