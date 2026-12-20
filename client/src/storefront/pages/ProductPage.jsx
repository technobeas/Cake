import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from '../lib/router'
import {
  ArrowRight,
  Heart,
  Info,
  ShoppingBag,
  Truck,
} from 'lucide-react'
import { toast } from 'sonner'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { Container } from '../../design-system/components/layout/Container'
import { Breadcrumbs } from '../../design-system/components/navigation/Breadcrumbs'
import { StarRating } from '../../design-system/components/typography/StarRating'
import { AnimatedPrice } from '../../design-system/components/typography/AnimatedPrice'
import { ProductBadge } from '../../design-system/components/badges/ProductBadge'
import { OptionGroup } from '../../design-system/components/forms/OptionGroup'
import { OptionCard } from '../../design-system/components/forms/OptionCard'
import { QuantitySelector } from '../../design-system/components/forms/QuantitySelector'
import { Field } from '../../design-system/components/forms/Field'
import { Input } from '../../design-system/components/forms/Input'
import { Textarea } from '../../design-system/components/forms/Textarea'
import { Button } from '../../design-system/components/buttons/Button'
import { AccordionItem } from '../../design-system/components/feedback/Accordion'
import { Notice } from '../../design-system/components/feedback/Notice'
import { EmptyState } from '../../design-system/components/feedback/EmptyState'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { ProductGallery } from '../components/ProductGallery'
import { ProductCard } from '../components/ProductCard'
import { brand } from '../data/brand'
import { useCatalog } from '../lib/CatalogContext'
import {
  buildCartItem,
  calculateAdvance,
  calculateUnitPrice,
  getDefaultSelection,
  isValueSelected,
  itemConfigSummary,
  productOptions,
  resolveSelection,
  selectOptionValue,
} from '../lib/pricing'
import { formatINR } from '../../design-system/utilities/money'
import { useCartStore } from '../store/cart'
import { useWishlistStore } from '../store/wishlist'
import { cn } from '../../design-system/utilities/cn'

export function ProductPage() {
  const { slug } = useParams()
  const { getProductBySlug, getRelatedProducts, loading, error, reload } = useCatalog()
  const product = getProductBySlug(slug)

  useDocumentMeta(
    product ? `${product.name} — The Cake Atelier` : 'Cake not found — The Cake Atelier',
    product?.description,
  )

  const [selection, setSelection] = useState(product ? getDefaultSelection(product) : null)
  const [quantity, setQuantity] = useState(1)

  const addItem = useCartStore((state) => state.addItem)
  const openCart = useCartStore((state) => state.openCart)
  const saved = useWishlistStore((state) => (product ? state.ids.includes(product.id) : false))
  const toggleWishlist = useWishlistStore((state) => state.toggle)

  const optionList = useMemo(() => (product ? productOptions(product) : []), [product])
  const optionsSignature = optionList
    .map((option) => `${option.id}:${(option.values ?? []).map((value) => value.id).join(',')}`)
    .join('|')

  useEffect(() => {
    if (product) {
      setSelection(getDefaultSelection(product))
      setQuantity(1)
    }
  }, [product?.id, optionsSignature])

  const resolved = useMemo(
    () => (product && selection ? resolveSelection(product, selection) : null),
    [product, selection],
  )

  if (loading) {
    return (
      <Container className="py-20">
        <div className="grid animate-pulse gap-9 lg:grid-cols-[1.02fr_1fr] lg:gap-14">
          <div className="aspect-[4/5] rounded-md bg-line/40" />
          <div>
            <div className="h-3 w-24 rounded-sm bg-line/40" />
            <div className="mt-4 h-10 w-2/3 rounded-sm bg-line/50" />
            <div className="mt-3 h-4 w-full rounded-sm bg-line/40" />
            <div className="mt-8 h-36 rounded-md bg-line/30" />
          </div>
        </div>
      </Container>
    )
  }

  if (!product || !selection || !resolved) {
    return (
      <Container className="py-20">
        <EmptyState
          icon={ShoppingBag}
          title={error ? 'The collection is taking a moment.' : 'This cake isn’t on the menu.'}
          description={
            error ||
            'The link may be old, or the cake may be resting between batches. Explore the current collection instead.'
          }
          action={
            <div className="flex flex-wrap justify-center gap-3">
              {error ? (
                <Button variant="outline" onClick={reload}>
                  Try again
                </Button>
              ) : null}
              <Button to="/shop">Browse the collection</Button>
            </div>
          }
        />
      </Container>
    )
  }

  const unitPrice = calculateUnitPrice(product, selection)
  const advance = calculateAdvance(unitPrice * quantity)
  const categoryLabel = product.categoryLabel ?? 'Cakes'
  const theSize = resolved.size ?? resolved.groups[0]?.values[0] ?? null

  const breakdown = [
    { label: 'Base cake', amount: product.basePrice },
    ...resolved.groups.flatMap(({ values }) =>
      values.map((value) => ({ label: value.label, amount: Number(value.delta) || 0 })),
    ),
  ]

  function addToBag() {
    const item = buildCartItem(product, selection, quantity)
    addItem(item)
    openCart()
    toast.success('Your little treat is in the bag.', {
      description: `${product.name}${itemConfigSummary(item) ? ` · ${itemConfigSummary(item)}` : ''} · ${formatINR(item.unitPrice)}`,
    })
  }

  function handleWishlist() {
    const nowSaved = toggleWishlist(product.id)
    toast(nowSaved ? 'Saved to your list' : 'Removed from saved cakes', { description: product.name })
  }

  const related = getRelatedProducts(product)

  return (
    <div className="pb-24 lg:pb-0">
      <Container className="pt-6">
        <Breadcrumbs
          items={[{ label: 'Shop', to: '/shop' }, { label: product.name }]}
          className="py-2"
        />
      </Container>

      <Container className="pb-[clamp(3rem,6vw,5rem)] pt-4">
        <div className="grid gap-9 lg:grid-cols-[1.02fr_1fr] lg:gap-14">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <ProductGallery product={product} />
            <p className="mt-4 flex items-center gap-2 text-[0.68rem] leading-relaxed text-muted">
              <Info className="size-3.5 shrink-0 text-brand" />
              Photographed in our studio. Every cake is finished by hand, so small variations are part of the craft.
            </p>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[0.62rem] uppercase tracking-[0.18em] text-muted">{categoryLabel}</p>
              {product.badges.map((badge) => (
                <ProductBadge key={badge} type={badge} />
              ))}
            </div>

            <h1 className="mt-3 font-display text-[clamp(2.35rem,4.4vw,3.4rem)] font-normal leading-[1.02] text-ink">
              {product.name}
            </h1>
            <p className="mt-2 text-[0.9rem] text-muted">{product.tagline}</p>

            <div className="mt-3 flex flex-wrap items-center gap-4">
              <StarRating rating={product.rating} count={product.reviewCount} />
              <span className="h-4 w-px bg-line" aria-hidden="true" />
              <span className="text-[0.7rem] text-muted">
                {product.prepTimeHours}h notice{theSize?.serves ? ` · Serves ${theSize.serves}` : ''}
              </span>
            </div>

            <p className="mt-5 max-w-lg text-[0.9rem] leading-[1.8] text-muted">{product.description}</p>

            {product.availability === 'preorder' && product.availabilityNote ? (
              <Notice tone="warning" className="mt-5">
                {product.availabilityNote}
              </Notice>
            ) : null}

            <div className="mt-7 space-y-5">
              {optionList.map((option, index) => {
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
                const hint =
                  option.type === 'MULTI'
                    ? `${option.isRequired ? 'Required' : 'Optional'} · Choose up to ${option.maxSelections}`
                    : undefined
                const gridClassName =
                  option.slug === 'size' || option.slug === 'egg'
                    ? 'grid-cols-2'
                    : option.type === 'MULTI'
                      ? 'grid-cols-1'
                      : 'grid-cols-1 sm:grid-cols-2'
                return (
                  <OptionGroup
                    key={option.id}
                    legend={legend}
                    hint={hint}
                    number={String(index + 1).padStart(2, '0')}
                    gridClassName={gridClassName}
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
                          note={value.description || value.note || undefined}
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

            <div className="mt-7 grid gap-4 border-t border-line/60 pt-6 sm:grid-cols-2">
              <Field
                label="Cake message"
                htmlFor="cake-message"
                hint="Hand-piped on the cake. Keep it short and sweet."
                optional
              >
                <Input
                  id="cake-message"
                  value={selection.message}
                  maxLength={30}
                  placeholder="Happy Birthday!"
                  onChange={(event) => setSelection({ ...selection, message: event.target.value })}
                />
                <p className="text-right text-[0.65rem] tabular-nums text-muted/70">
                  {30 - selection.message.length} characters left
                </p>
              </Field>

              <Field label="Special notes" htmlFor="cake-notes" hint="Allergies, packing, pickup notes." optional>
                <Textarea
                  id="cake-notes"
                  rows={3}
                  maxLength={200}
                  value={selection.notes}
                  placeholder="Anything we should know?"
                  onChange={(event) => setSelection({ ...selection, notes: event.target.value })}
                />
              </Field>
            </div>

            <div className="mt-6 rounded-md border border-line/70 bg-sand/35 p-5">
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-[0.64rem] font-medium uppercase tracking-[0.16em] text-muted">
                  Your cake
                </p>
                <p className="text-[0.62rem] text-muted">Taxes included</p>
              </div>

              <dl className="mt-3 space-y-1.5">
                {breakdown.map((entry) => (
                  <div key={entry.label} className="flex items-baseline justify-between gap-4 text-[0.76rem]">
                    <dt className="text-muted">{entry.label}</dt>
                    <dd className="tabular-nums text-ink">
                      {entry.amount === 0 ? 'Included' : `+ ${formatINR(entry.amount)}`}
                    </dd>
                  </div>
                ))}
              </dl>

              <div className="mt-3 flex items-end justify-between gap-4 border-t border-line/60 pt-3">
                <div>
                  <p className="text-[0.62rem] uppercase tracking-[0.16em] text-muted">Total</p>
                  <AnimatedPrice
                    value={unitPrice * quantity}
                    className="font-display text-3xl text-ink"
                  />
                </div>
                <QuantitySelector
                  value={quantity}
                  onChange={setQuantity}
                  min={1}
                  max={10}
                  label={`${product.name} quantity`}
                />
              </div>

              <p className="mt-2 text-[0.68rem] leading-relaxed text-muted">
                Reserve with a {brand.checkout.advancePercent}% advance of {formatINR(advance)}.
                Balance before pickup or delivery.
              </p>
            </div>

            <div className="mt-4 flex gap-2.5">
              <Button onClick={addToBag} className="flex-1" size="lg" trailingIcon={ArrowRight}>
                Add to bag
              </Button>
              <button
                type="button"
                onClick={handleWishlist}
                aria-label={saved ? 'Remove from saved cakes' : 'Save this cake'}
                aria-pressed={saved}
                className={cn(
                  'flex size-[3.25rem] items-center justify-center rounded-sm border transition-colors',
                  saved
                    ? 'border-brand bg-brand/5 text-brand'
                    : 'border-line text-ink hover:border-ink',
                )}
              >
                <Heart className={cn('size-5', saved && 'fill-brand')} strokeWidth={1.5} />
              </button>
            </div>

            <div className="mt-4 grid gap-2 text-[0.72rem] text-muted sm:grid-cols-2">
              <p className="flex items-start gap-2">
                <ShoppingBag className="mt-0.5 size-3.5 shrink-0 text-brand" />
                Pickup from Koregaon Park
              </p>
              <p className="flex items-start gap-2">
                <Truck className="mt-0.5 size-3.5 shrink-0 text-brand" />
                Delivery to selected Pune PIN codes
              </p>
            </div>

            <div className="mt-7">
              <AccordionItem title="Ingredients & allergens">
                <p>{product.allergens.join(' · ')}.</p>
                <p className="mt-2">
                  Our kitchen handles wheat, dairy, eggs, nuts, soy and food colouring. We take care
                  with dietary requests but cannot guarantee an allergen-free environment.
                </p>
              </AccordionItem>
              <AccordionItem title="Cake care">
                <p>{product.care}</p>
              </AccordionItem>
              <AccordionItem title="Pickup & delivery">
                <p>
                  Collect from our Koregaon Park studio during your chosen two-hour slot, or choose
                  delivery to a serviceable PIN code at checkout. Delivery charges, minimum order and
                  the free-delivery threshold are shown once you enter your PIN code.
                </p>
                <p className="mt-2">
                  Cakes are boxed and ready at the counter. Please arrive within your slot; we can
                  hold a cake for a short period, but freshness cannot be guaranteed beyond it.
                  Deliveries arrive within the chosen window, and someone should be available to
                  receive the cake.
                </p>
              </AccordionItem>
              <AccordionItem title="Something more bespoke?">
                <p>
                  If you’re imagining a different size, a themed design or a flavour that isn’t
                  listed, the custom atelier is the place to start.
                </p>
                <Link
                  to="/custom-cakes"
                  className="mt-3 inline-flex items-center gap-1.5 text-[0.68rem] font-medium uppercase tracking-[0.14em] text-brand hover:text-ink"
                >
                  Create a custom cake <ArrowRight className="size-3.5" />
                </Link>
              </AccordionItem>
            </div>
          </div>
        </div>
      </Container>

      {related.length > 0 ? (
        <section className="border-t border-line/60 bg-sand/30 py-[clamp(3rem,6vw,5rem)]">
          <Container>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="eyebrow text-brand">Pairs beautifully with</p>
                <h2 className="mt-2 font-display text-section font-normal text-ink">
                  A little more to love.
                </h2>
              </div>
              <Link
                to="/shop"
                className="hidden text-[0.68rem] uppercase tracking-[0.14em] text-ink hover:text-brand sm:block"
              >
                Shop all
              </Link>
            </div>
            <div className="mt-7 grid grid-cols-2 gap-5 sm:gap-6 lg:grid-cols-3">
              {related.map((relatedProduct, index) => (
                <Reveal key={relatedProduct.id} delay={index * 0.05}>
                  <ProductCard product={relatedProduct} />
                </Reveal>
              ))}
            </div>
          </Container>
        </section>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line/70 bg-paper/95 px-4 py-3 backdrop-blur-md lg:hidden">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.62rem] uppercase tracking-[0.12em] text-muted">
              {product.name}{theSize?.label ? ` · ${theSize.label}` : ''}
            </p>
            <AnimatedPrice
              value={unitPrice * quantity}
              className="font-display text-xl leading-tight text-ink"
            />
          </div>
          <Button onClick={addToBag} className="shrink-0">
            Add to bag
          </Button>
        </div>
      </div>
    </div>
  )
}
