import { Link } from 'react-router-dom'
import { ShoppingBag, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Drawer } from '../../design-system/components/overlays/Drawer'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Button } from '../../design-system/components/buttons/Button'
import { QuantitySelector } from '../../design-system/components/forms/QuantitySelector'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { formatINR } from '../../design-system/utilities/money'
import { brand } from '../data/brand'
import { calculateAdvance, cartSubtotal, itemConfigSummary } from '../lib/pricing'
import { useCartStore } from '../store/cart'

export function CartDrawer() {
  const items = useCartStore((state) => state.items)
  const isOpen = useCartStore((state) => state.isOpen)
  const closeCart = useCartStore((state) => state.closeCart)
  const updateQuantity = useCartStore((state) => state.updateQuantity)
  const removeItem = useCartStore((state) => state.removeItem)

  const subtotal = cartSubtotal(items)
  const advance = calculateAdvance(subtotal)

  function handleRemove(item) {
    removeItem(item.key)
    toast('Removed from your bag', { description: item.name })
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
            <p className="mt-1.5 text-[0.72rem] leading-relaxed text-muted">
              {brand.checkout.taxNote} A 30% advance of {formatINR(advance)} is payable at checkout.
            </p>
            <Button to="/checkout" onClick={closeCart} className="mt-4 w-full" trailingIcon={null}>
              Proceed to checkout
            </Button>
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
        <ul className="divide-y divide-line/55 px-5 sm:px-6">
          {items.map((item) => (
            <li key={item.key} className="flex gap-4 py-5">
              <Link to={`/shop/${item.slug}`} onClick={closeCart} className="shrink-0">
                <SmartImage
                  src={item.image}
                  alt={item.name}
                  className="h-24 w-20 rounded-sm"
                />
              </Link>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/shop/${item.slug}`}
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
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemove(item)}
                    aria-label={`Remove ${item.name} from bag`}
                    className="shrink-0 rounded-full p-1 text-muted/60 transition-colors hover:bg-sand hover:text-danger"
                  >
                    <Trash2 className="size-4" strokeWidth={1.5} />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <QuantitySelector
                    value={item.quantity}
                    min={1}
                    max={10}
                    size="sm"
                    label={`Quantity for ${item.name}`}
                    onChange={(quantity) => updateQuantity(item.key, quantity)}
                  />
                  <span className="text-[0.82rem] font-medium tabular-nums text-ink">
                    {formatINR(item.unitPrice * item.quantity)}
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Drawer>
  )
}
