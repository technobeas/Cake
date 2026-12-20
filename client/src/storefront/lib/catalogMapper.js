import { getProductBySlug } from '../data/products'
import { photo, photos } from '../data/images'
import { assetUrl } from './api'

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
      description: fallback?.description ?? fallback?.[noteKey] ?? '',
      delta: value.priceDeltaPaise ?? 0,
      isDefault: Boolean(value.isDefault),
      isAvailable: value.isAvailable !== false,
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

  function fallbackValuesFor(slug) {
    if (slug === 'size') return fallback?.sizes ?? []
    if (slug === 'egg') return fallback?.eggOptions ?? []
    if (slug === 'flavour' || slug === 'flavor') return fallback?.flavours ?? []
    return fallback?.addOns ?? []
  }

  // Keep every admin-defined variation, not only the classic size/egg/flavour
  // groups. Custom variations such as Filling, Shape or Colour use the same
  // generic shape so the product page can render and price them.
  const variationOptions = options.map((option) => {
    const values = mappedValues(
      option,
      fallbackValuesFor(option.slug),
      option.type === 'MULTI' ? 'description' : 'note',
    )
    return {
      id: option.id,
      slug:
        option.slug ||
        String(option.name ?? 'option')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-'),
      name: option.name,
      type: option.type === 'MULTI' ? 'MULTI' : 'SINGLE',
      isRequired: option.isRequired !== false,
      minSelections:
        option.minSelections != null
          ? Number(option.minSelections)
          : option.isRequired
            ? 1
            : 0,
      maxSelections:
        option.type === 'MULTI'
          ? Math.max(1, Number(option.maxSelections) || values.length || 1)
          : 1,
      values,
    }
  })

  const sizeGroup = variationOptions.find((option) => option.slug === 'size')
  const eggGroup = variationOptions.find((option) => option.slug === 'egg')
  const flavourGroup = variationOptions.find(
    (option) => option.slug === 'flavour' || option.slug === 'flavor',
  )

  const sizes = sizeGroup?.values?.length
    ? sizeGroup.values
    : sizeOption
      ? mappedValues(sizeOption, fallback?.sizes ?? [])
      : [{ id: 'standard', optionId: null, label: 'Standard', serves: '—', delta: 0 }]

  const eggOptions = eggGroup?.values?.length
    ? eggGroup.values
    : eggOption
      ? mappedValues(eggOption, fallback?.eggOptions ?? [])
      : [{ id: 'standard', optionId: null, label: 'Signature recipe', note: '', delta: 0 }]

  const flavours = flavourGroup?.values?.length
    ? flavourGroup.values
    : flavourOption
      ? mappedValues(flavourOption, fallback?.flavours ?? [])
      : [{ id: 'signature', optionId: null, label: 'Signature flavour', delta: 0 }]

  const addOns = addOnOptions.flatMap((option) =>
    mappedValues(option, fallback?.addOns ?? [], 'description'),
  )

  const productOptionList =
    variationOptions.length > 0
      ? variationOptions
      : [
          sizes.length
            ? {
                id: 'size',
                slug: 'size',
                name: 'Size',
                type: 'SINGLE',
                isRequired: true,
                minSelections: 1,
                maxSelections: 1,
                values: sizes,
              }
            : null,
          eggOptions.length
            ? {
                id: 'egg',
                slug: 'egg',
                name: 'Egg preference',
                type: 'SINGLE',
                isRequired: true,
                minSelections: 1,
                maxSelections: 1,
                values: eggOptions,
              }
            : null,
          flavours.length
            ? {
                id: 'flavour',
                slug: 'flavour',
                name: 'Flavour',
                type: 'SINGLE',
                isRequired: true,
                minSelections: 1,
                maxSelections: 1,
                values: flavours,
              }
            : null,
          addOns.length
            ? {
                id: 'add-ons',
                slug: 'add-ons',
                name: 'Add-ons',
                type: 'MULTI',
                isRequired: false,
                minSelections: 0,
                maxSelections: addOns.length,
                values: addOns,
              }
            : null,
        ].filter(Boolean)

  const images =
    apiProduct.images?.length > 0
      ? apiProduct.images.map((image) => ({
          src: assetUrl(image.url),
          alt: image.alt || apiProduct.name,
        }))
      : fallback?.images?.length
        ? fallback.images
        : [{ src: photo(photos.chocolateDripWhite, 1200), alt: apiProduct.name }]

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
    options: productOptionList,
    badges: inferBadges(apiProduct, fallback),
    rating: fallback?.rating ?? 4.8,
    reviewCount: fallback?.reviewCount ?? 0,
    prepTimeHours:
      Number(apiProduct.preparationHours) >= 0 && apiProduct.preparationHours != null
        ? Number(apiProduct.preparationHours)
        : (apiProduct.preparationDays ?? 3) * 24,
    allergens: fallback?.allergens ?? ['Wheat', 'Dairy', 'Egg', 'May contain traces of nuts'],
    care:
      fallback?.care ??
      'Keep refrigerated. Bring to room temperature for 20 minutes before serving.',
    pairsWith: Array.isArray(apiProduct.pairsWith)
      ? apiProduct.pairsWith
      : (fallback?.pairsWith ?? []),
    featured: Boolean(apiProduct.flags?.featured),
    availability: fallback?.availability ?? 'available',
    availabilityInfo: apiProduct.availability ?? null,
    soldOut: apiProduct.availability?.isAvailable === false,
    sellable: apiProduct.availability?.isSellable !== false,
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
