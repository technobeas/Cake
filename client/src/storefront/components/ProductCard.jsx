import { Link } from '../lib/router'
import { Eye, Heart, Plus } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { toast } from 'sonner'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { ProductBadge } from '../../design-system/components/badges/ProductBadge'
import { StarRating } from '../../design-system/components/typography/StarRating'
import { formatINR } from '../../design-system/utilities/money'
import { cn } from '../../design-system/utilities/cn'
import { productPath } from '../../lib/tenant'
import { buildCartItem, getDefaultSelection, itemConfigSummary } from '../lib/pricing'
import { useCartStore } from '../store/cart'
import { useUIStore } from '../store/ui'
import { useWishlistStore } from '../store/wishlist'

export function ProductCard({ product, className, priority = false }) {
  const addItem = useCartStore((state) => state.addItem)
  const openCart = useCartStore((state) => state.openCart)
  const openQuickView = useUIStore((state) => state.openQuickView)
  const saved = useWishlistStore((state) => state.ids.includes(product.id))
  const toggleWishlist = useWishlistStore((state) => state.toggle)
  const reduceMotion = useReducedMotion()

  const primaryImage = product.images[0]
  const secondaryImage = product.images[1]

  function quickAdd() {
    const item = buildCartItem(product, getDefaultSelection(product), 1)
    addItem(item)
    openCart()
    toast.success('Your little treat is in the bag.', {
      description: `${product.name}${itemConfigSummary(item) ? ` · ${itemConfigSummary(item)}` : ''} · ${formatINR(item.unitPrice)}`,
    })
  }

  function handleWishlist() {
    const nowSaved = toggleWishlist(product.id)
    toast(nowSaved ? 'Saved to your list' : 'Removed from saved cakes', {
      description: product.name,
    })
  }

  return (
    <article className={cn('group flex flex-col', className)}>
      <div className="relative overflow-hidden rounded-md bg-sand">
        <Link to={productPath(product.slug)} aria-label={`View ${product.name}`} className="block">
          <div className="relative aspect-[4/5]">
            <SmartImage
              src={primaryImage.src}
              alt={primaryImage.alt}
              className="absolute inset-0 h-full w-full"
              imgClassName="transition-transform duration-[700ms] ease-editorial group-hover:scale-[1.035]"
              loading={priority ? 'eager' : 'lazy'}
              fetchPriority={priority ? 'high' : undefined}
            />
            {secondaryImage ? (
              <SmartImage
                src={secondaryImage.src}
                alt=""
                className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                imgClassName="transition-transform duration-[700ms] ease-editorial group-hover:scale-[1.035]"
              />
            ) : null}
          </div>
        </Link>

        <div className="absolute left-3 top-3 flex max-w-[75%] flex-wrap gap-1.5">
          {product.badges.slice(0, 2).map((badge) => (
            <ProductBadge key={badge} type={badge} className="backdrop-blur-sm" />
          ))}
        </div>

        <motion.button
          type="button"
          onClick={handleWishlist}
          whileTap={reduceMotion ? undefined : { scale: 0.82 }}
          aria-label={saved ? `Remove ${product.name} from saved cakes` : `Save ${product.name}`}
          aria-pressed={saved}
          className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-paper/85 text-ink shadow-soft backdrop-blur-sm transition-colors hover:bg-paper"
        >
          <Heart
            className={cn('size-4 transition-colors', saved ? 'fill-brand text-brand' : 'text-ink/70')}
            strokeWidth={1.5}
          />
        </motion.button>

        <div className="absolute inset-x-3 bottom-3 flex translate-y-1 gap-2 opacity-100 transition-[opacity,transform] duration-300 ease-editorial sm:translate-y-2 sm:opacity-0 sm:group-hover:translate-y-0 sm:group-hover:opacity-100">
          <button
            type="button"
            onClick={quickAdd}
            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-sm bg-paper/95 px-3 text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink shadow-soft backdrop-blur transition-colors hover:bg-ink hover:text-canvas"
          >
            <Plus className="size-3.5" strokeWidth={2} />
            Quick add
          </button>
          <button
            type="button"
            onClick={() => openQuickView(product.slug)}
            aria-label={`Quick view ${product.name}`}
            className="flex size-9 items-center justify-center rounded-sm bg-paper/95 text-ink shadow-soft backdrop-blur transition-colors hover:bg-ink hover:text-canvas"
          >
            <Eye className="size-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col pt-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-card font-normal leading-snug text-ink">
            <Link to={productPath(product.slug)} className="transition-colors hover:text-brand">
              {product.name}
            </Link>
          </h3>
          <span className="shrink-0 pt-1 text-[0.72rem] tabular-nums text-ink">
            {formatINR(product.basePrice)}
          </span>
        </div>

        <p className="mt-1 line-clamp-1 text-[0.75rem] leading-relaxed text-muted">{product.tagline}</p>

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <StarRating rating={product.rating} count={product.reviewCount} showValue={false} />
          <span className="text-[0.62rem] uppercase tracking-[0.1em] text-muted/75">
            Serves {product.sizes[0]?.serves}
          </span>
        </div>
      </div>
    </article>
  )
}
