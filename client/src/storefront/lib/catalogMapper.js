import { getProductBySlug } from '../data/products'

function servesFromLabel(label) {
  const match = String(label ?? '').match(/([\d.]+)\s*kg/i)
  if (!match) return label?.toLowerCase().includes('box') ? '6–12' : '—'
  const kg = Number(match[1])
  if (kg <= 0.5) return '4–6'
  if (kg <= 1) return '8–10'
  if (kg <= 1.5) return '12–15'
  return '18–22'
}

function optionValues(option) {
  return Array.isArray(option?.values) ? option.values : []
}

function mappedValues(option, fallbackValues = [], noteKey = 'note') {
  return optionValues(option).map((value, index) => {
    const fallback =
      fallbackValues.find((entry) => entry.label === value.label) ??
      fallbackValues.find((entry) => entry.id === value.slug) ??
      fallbackValues[index]

    return {
      id: value.id,
      optionId: option.id,
      label: value.label,
      serves: fallback?.serves ?? servesFromLabel(value.label),
      note: fallback?.[noteKey] ?? fallback?.description ?? '',
      delta: value.priceDeltaPaise ?? 0,
    }
  })
}

function inferBadges(apiProduct, fallback) {
  const badges = new Set(fallback?.badges ?? [])
  if (apiProduct.flags?.bestseller) badges.add('bestseller')
  if (apiProduct.flags?.newArrival) badges.add('new')
  if (apiProduct.flags?.trending) badges.add('signature')
  return [...badges]
}

export function mapApiProduct(apiProduct) {
  const fallback = getProductBySlug(apiProduct.slug)
  const options = Array.isArray(apiProduct.options) ? apiProduct.options : []
  const bySlug = new Map(options.map((option) => [option.slug, option]))
  const sizeOption = bySlug.get('size')
  const eggOption = bySlug.get('egg')
  const flavourOption = bySlug.get('flavour') ?? bySlug.get('flavor')
  const addOnOptions = options.filter((option) => option.type === 'MULTI')

  const sizes = sizeOption
    ? mappedValues(sizeOption, fallback?.sizes ?? [])
    : [{ id: 'standard', optionId: null, label: 'Standard', serves: '—', delta: 0 }]

  const eggOptions = eggOption
    ? mappedValues(eggOption, fallback?.eggOptions ?? [])
    : [{ id: 'standard', optionId: null, label: 'Signature recipe', note: '', delta: 0 }]

  const flavours = flavourOption
    ? mappedValues(flavourOption, fallback?.flavours ?? [])
    : [{ id: 'signature', optionId: null, label: 'Signature flavour', delta: 0 }]

  const addOns = addOnOptions.flatMap((option) =>
    mappedValues(option, fallback?.addOns ?? [], 'description'),
  )

  const images =
    apiProduct.images?.length > 0
      ? apiProduct.images.map((image) => ({ src: image.url, alt: image.alt || apiProduct.name }))
      : (fallback?.images ?? [])

  const categories =
    fallback?.categories?.length > 0
      ? fallback.categories
      : [apiProduct.category?.slug].filter(Boolean)

  return {
    id: apiProduct.id,
    slug: apiProduct.slug,
    name: apiProduct.name,
    tagline: fallback?.tagline ?? apiProduct.description?.split('.')[0] ?? '',
    description: apiProduct.description ?? fallback?.description ?? '',
    categories,
    categoryLabel: apiProduct.category?.name ?? fallback?.categoryLabel ?? 'Cakes',
    flavourProfile: fallback?.flavourProfile ?? 'signature',
    basePrice: apiProduct.basePricePaise,
    images,
    sizes,
    eggOptions,
    flavours,
    addOns,
    badges: inferBadges(apiProduct, fallback),
    rating: fallback?.rating ?? 4.8,
    reviewCount: fallback?.reviewCount ?? 0,
    prepTimeHours: fallback?.prepTimeHours ?? (apiProduct.preparationDays ?? 3) * 24,
    allergens: fallback?.allergens ?? ['Wheat', 'Dairy', 'Egg', 'May contain traces of nuts'],
    care:
      fallback?.care ??
      'Keep refrigerated. Bring to room temperature for 20 minutes before serving.',
    pairsWith: fallback?.pairsWith ?? [],
    featured: Boolean(apiProduct.flags?.featured),
    availability: fallback?.availability ?? 'available',
    availabilityNote: fallback?.availabilityNote,
    collection: fallback?.collection,
    servesMin: apiProduct.servesMin,
    servesMax: apiProduct.servesMax,
  }
}

export function mapApiCategories(categories) {
  return [
    { id: 'all', label: 'All cakes' },
    ...categories.map((category) => ({ id: category.slug, label: category.name })),
  ]
}
