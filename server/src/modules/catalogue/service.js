import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { isoToDate } from '../../lib/dates.js'
import { makeShopSlug } from '../../lib/identifiers.js'
import { productPreparationHours } from '../../lib/preparation.js'
import { serializeProduct } from '../../lib/serializers.js'

export { isProductAvailable, priceRangePaise, productAvailability } from '../../lib/productAvailability.js'

export const PRODUCT_FLAGS = ['featured', 'trending', 'bestseller', 'newArrival']
export const MAX_PRODUCT_IMAGES = 3
const MAX_SLUG_ATTEMPTS = 60

export const productInclude = {
  category: true,
  images: { orderBy: { position: 'asc' } },
  options: {
    orderBy: { position: 'asc' },
    include: { values: { orderBy: { position: 'asc' } } },
  },
  pairings: {
    orderBy: { position: 'asc' },
    include: {
      pairedProduct: { select: { id: true, name: true, slug: true, status: true } },
    },
  },
}

export function serializeCatalogueProduct(product) {
  return {
    ...serializeProduct(product),
    pairings: (product.pairings ?? [])
      .filter((pairing) => pairing.pairedProduct)
      .map((pairing) => ({
        id: pairing.pairedProduct.id,
        name: pairing.pairedProduct.name,
        slug: pairing.pairedProduct.slug,
        status: pairing.pairedProduct.status,
      })),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  }
}

export function serializeCategory(category, productCount = 0) {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description ?? null,
    position: category.position,
    isActive: category.isActive,
    productCount,
  }
}

async function uniqueSlug({ model, shopId, base, excludeId = null, client = prisma }) {
  const root = makeShopSlug(base) || 'cake'
  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    const slug = attempt === 1 ? root : `${root}-${attempt}`
    const clash = await client[model].findFirst({
      where: {
        shopId,
        slug,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    })
    if (!clash) return slug
  }
  throw ApiError.conflict('SLUG_UNAVAILABLE', 'That name is already in use. Try a different one.')
}

async function assertCategory(shopId, categoryId, client = prisma) {
  if (!categoryId) return null
  const category = await client.category.findFirst({
    where: { id: categoryId, shopId },
    select: { id: true },
  })
  if (!category) {
    throw ApiError.badRequest('CATEGORY_NOT_FOUND', 'Choose a category from this bakery.')
  }
  return category
}

const MAX_PAIRED_PRODUCTS = 12

async function validatePairedProducts(shopId, productId, ids = [], client = prisma) {
  const unique = [...new Set((ids ?? []).filter((id) => id && id !== productId))].slice(
    0,
    MAX_PAIRED_PRODUCTS,
  )
  if (unique.length === 0) return []
  const found = await client.product.findMany({
    where: { shopId, id: { in: unique } },
    select: { id: true },
  })
  const foundIds = new Set(found.map((entry) => entry.id))
  if (foundIds.size !== unique.length) {
    throw ApiError.badRequest(
      'PAIRED_PRODUCT_NOT_FOUND',
      'Choose little extras from this bakery.',
    )
  }
  return unique.filter((id) => foundIds.has(id))
}

function normalizeTags(tags = []) {
  return [...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))].slice(0, 12)
}

function normalizeImages(images = []) {
  return images
    .map((image, index) => ({
      url: String(image.url ?? '').trim(),
      alt: image.alt?.trim() || null,
      position: index,
    }))
    .filter((image) => image.url)
    .slice(0, MAX_PRODUCT_IMAGES)
}

function normalizeValues(values = []) {
  const seen = new Set()
  let defaultSeen = false
  return values
    .map((value, index) => {
      const label = String(value.label ?? '').trim()
      if (!label) return null
      const slug = makeShopSlug(value.slug || label) || `value-${index + 1}`
      if (seen.has(slug)) return null
      seen.add(slug)
      const isDefault = Boolean(value.isDefault) && !defaultSeen
      if (isDefault && value.isDefault) defaultSeen = true
      return {
        ...(value.id ? { id: value.id } : {}),
        label: label.slice(0, 40),
        slug,
        priceDeltaPaise: Math.round(Number(value.priceDeltaPaise) || 0),
        isDefault,
        isAvailable: value.isAvailable !== false,
        position: index,
      }
    })
    .filter(Boolean)
}

function normalizeOptions(options = []) {
  const usedSlugs = new Set()
  return options
    .map((option, index) => {
      const name = String(option.name ?? '').trim()
      if (!name) return null
      let slug = makeShopSlug(option.slug || name) || `option-${index + 1}`
      let suffix = 2
      while (usedSlugs.has(slug)) {
        slug = `${makeShopSlug(name)}-${suffix}`
        suffix += 1
      }
      usedSlugs.add(slug)

      const type = option.type === 'MULTI' ? 'MULTI' : 'SINGLE'
      const values = normalizeValues(option.values)
      if (values.length === 0) {
        throw ApiError.badRequest(
          'OPTION_VALUES_REQUIRED',
          `Add at least one choice to the “${name}” variation.`,
        )
      }
      const isRequired = option.isRequired !== false
      const maxSelections =
        type === 'SINGLE'
          ? 1
          : Math.min(
              values.length,
              Math.max(1, Number(option.maxSelections) || values.length),
            )
      const requestedMin =
        option.minSelections != null ? Number(option.minSelections) : isRequired ? 1 : 0
      const minSelections =
        type === 'SINGLE'
          ? isRequired
            ? 1
            : 0
          : Math.min(maxSelections, Math.max(0, requestedMin))

      return {
        ...(option.id ? { id: option.id } : {}),
        name: name.slice(0, 40),
        slug,
        type,
        isRequired,
        minSelections,
        maxSelections,
        position: index,
        values,
      }
    })
    .filter(Boolean)
    .slice(0, 8)
}

function productScalars(shopId, body, existing = null) {
  const availableFrom = body.availableFrom ? isoToDate(body.availableFrom) : null
  const availableUntil = body.availableUntil ? isoToDate(body.availableUntil) : null
  if (availableFrom && availableUntil && availableFrom > availableUntil) {
    throw ApiError.badRequest(
      'INVALID_AVAILABILITY_WINDOW',
      'The seasonal start date must be before the end date.',
    )
  }
  if (
    body.servesMin != null &&
    body.servesMax != null &&
    Number(body.servesMax) < Number(body.servesMin)
  ) {
    throw ApiError.badRequest('INVALID_SERVES', 'Serves up to cannot be less than serves from.')
  }

  const preparationHours =
    body.preparationHours != null
      ? Math.max(0, Math.round(Number(body.preparationHours)))
      : body.preparationDays != null
        ? Math.max(0, Math.round(Number(body.preparationDays) * 24))
        : existing
          ? productPreparationHours(existing)
          : 72
  const preparationDays =
    body.preparationDays != null
      ? Math.max(0, Math.round(Number(body.preparationDays)))
      : Math.ceil(preparationHours / 24)

  return {
    shopId,
    categoryId: body.categoryId || null,
    name: body.name,
    description: body.description || null,
    status: body.status,
    basePricePaise: body.basePricePaise,
    servesMin: body.servesMin ?? null,
    servesMax: body.servesMax ?? null,
    preparationDays,
    preparationHours,
    isFeatured: Boolean(body.isFeatured),
    isTrending: Boolean(body.isTrending),
    isBestseller: Boolean(body.isBestseller),
    isNewArrival: Boolean(body.isNewArrival),
    isAvailable: body.isAvailable !== false,
    availableFrom,
    availableUntil,
    tags: normalizeTags(body.tags),
  }
}

export async function listProducts(
  shopId,
  { q, status, categoryId, flag, page = 1, limit = 20 } = {},
) {
  const where = {
    shopId,
    ...(status && status !== 'ALL' ? { status } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(flag === 'featured' ? { isFeatured: true } : {}),
    ...(flag === 'trending' ? { isTrending: true } : {}),
    ...(flag === 'bestseller' ? { isBestseller: true } : {}),
    ...(flag === 'newArrival' ? { isNewArrival: true } : {}),
    ...(flag === 'soldOut' ? { isAvailable: false } : {}),
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
            { tags: { has: q.toLowerCase() } },
          ],
        }
      : {}),
  }

  const [products, total, grouped] = await Promise.all([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy: [{ createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.product.count({ where }),
    prisma.product.groupBy({ by: ['status'], where: { shopId }, _count: { _all: true } }),
  ])

  const statusCounts = { DRAFT: 0, ACTIVE: 0, ARCHIVED: 0 }
  for (const row of grouped) statusCounts[row.status] = row._count._all

  return {
    products: products.map(serializeCatalogueProduct),
    meta: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    summary: {
      ...statusCounts,
      total: statusCounts.DRAFT + statusCounts.ACTIVE + statusCounts.ARCHIVED,
      soldOut: await prisma.product.count({ where: { shopId, isAvailable: false } }),
      seasonal: await prisma.product.count({
        where: {
          shopId,
          OR: [{ availableFrom: { not: null } }, { availableUntil: { not: null } }],
        },
      }),
    },
  }
}

export async function getProduct(shopId, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, shopId },
    include: productInclude,
  })
  if (!product) throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
  return serializeCatalogueProduct(product)
}

export async function createProduct(shopId, body) {
  return prisma.$transaction(async (tx) => {
    await assertCategory(shopId, body.categoryId, tx)
    const slug = await uniqueSlug({
      model: 'product',
      shopId,
      base: body.slug || body.name,
      client: tx,
    })
    const images = normalizeImages(body.images)
    const options = normalizeOptions(body.options)
    const pairedProductIds = await validatePairedProducts(shopId, null, body.pairedProductIds, tx)
    const product = await tx.product.create({
      data: {
        ...productScalars(shopId, body),
        slug,
        images: images.length ? { create: images } : undefined,
        options: options.length
          ? {
              create: options.map((option) => ({
                name: option.name,
                slug: option.slug,
                type: option.type,
                isRequired: option.isRequired,
                minSelections: option.minSelections,
                maxSelections: option.maxSelections,
                position: option.position,
                values: {
                  create: option.values.map((value) => ({
                    label: value.label,
                    slug: value.slug,
                    priceDeltaPaise: value.priceDeltaPaise,
                    isDefault: value.isDefault,
                    isAvailable: value.isAvailable,
                    position: value.position,
                  })),
                },
              })),
            }
          : undefined,
      },
      include: productInclude,
    })
    if (pairedProductIds.length) {
      await tx.productPairing.createMany({
        data: pairedProductIds.map((pairedProductId, position) => ({
          shopId,
          productId: product.id,
          pairedProductId,
          position,
        })),
      })
      const created = await tx.product.findUnique({
        where: { id: product.id },
        include: productInclude,
      })
      return serializeCatalogueProduct(created)
    }
    return serializeCatalogueProduct(product)
  })
}

export async function updateProduct(shopId, productId, body) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.product.findFirst({
      where: { id: productId, shopId },
      include: { options: { include: { values: true } } },
    })
    if (!existing) throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
    await assertCategory(shopId, body.categoryId, tx)
    const pairedProductIds =
      body.pairedProductIds !== undefined
        ? await validatePairedProducts(shopId, productId, body.pairedProductIds, tx)
        : null

    const scalars = productScalars(shopId, body, existing)
    const data = { ...scalars }

    if (body.slug && body.slug !== existing.slug) {
      data.slug = await uniqueSlug({
        model: 'product',
        shopId,
        base: body.slug,
        excludeId: productId,
        client: tx,
      })
    } else if (body.slug === undefined && body.name !== existing.name) {
      data.slug = await uniqueSlug({
        model: 'product',
        shopId,
        base: body.name,
        excludeId: productId,
        client: tx,
      })
    }

    if (body.images !== undefined) {
      await tx.productImage.deleteMany({ where: { productId } })
      data.images = { create: normalizeImages(body.images) }
    }

    const product = await tx.product.update({
      where: { id: productId },
      data,
      include: productInclude,
    })

    if (body.options !== undefined) {
      const options = normalizeOptions(body.options)
      const existingById = new Map(existing.options.map((option) => [option.id, option]))
      const existingBySlug = new Map(existing.options.map((option) => [option.slug, option]))
      // A client that omits ids should still update the matching variation
      // instead of tripping the (productId, slug) unique key.
      const prepared = options.map((option) => {
        const current = option.id
          ? existingById.get(option.id)
          : existingBySlug.get(option.slug)
        return { option, current }
      })
      const keptIds = new Set(prepared.map((entry) => entry.current?.id).filter(Boolean))

      for (const { option, current } of prepared) {
        if (!current) {
          await tx.productOption.create({
            data: {
              productId,
              name: option.name,
              slug: option.slug,
              type: option.type,
              isRequired: option.isRequired,
              minSelections: option.minSelections,
              maxSelections: option.maxSelections,
              position: option.position,
              values: {
                create: option.values.map((value) => ({
                  label: value.label,
                  slug: value.slug,
                  priceDeltaPaise: value.priceDeltaPaise,
                  isDefault: value.isDefault,
                  isAvailable: value.isAvailable,
                  position: value.position,
                })),
              },
            },
          })
          continue
        }

        await tx.productOption.update({
          where: { id: current.id },
          data: {
            name: option.name,
            slug: option.slug,
            type: option.type,
            isRequired: option.isRequired,
            minSelections: option.minSelections,
            maxSelections: option.maxSelections,
            position: option.position,
          },
        })

        const existingValues = new Map(current.values.map((value) => [value.id, value]))
        const existingValuesBySlug = new Map(current.values.map((value) => [value.slug, value]))
        const matchedValues = option.values.map((value) => ({
          value,
          currentValue: value.id ? existingValues.get(value.id) : existingValuesBySlug.get(value.slug),
        }))
        const keptValueIds = new Set(
          matchedValues.map((entry) => entry.currentValue?.id).filter(Boolean),
        )
        for (const { value, currentValue } of matchedValues) {
          const valueData = {
            label: value.label,
            slug: value.slug,
            priceDeltaPaise: value.priceDeltaPaise,
            isDefault: value.isDefault,
            isAvailable: value.isAvailable,
            position: value.position,
          }
          if (currentValue) {
            await tx.productOptionValue.update({ where: { id: currentValue.id }, data: valueData })
          } else {
            await tx.productOptionValue.create({
              data: { ...valueData, optionId: current.id },
            })
          }
        }
        const removedValues = current.values
          .filter((value) => !keptValueIds.has(value.id))
          .map((value) => value.id)
        if (removedValues.length) {
          await tx.productOptionValue.deleteMany({ where: { id: { in: removedValues } } })
        }
      }

      const removedOptions = existing.options
        .filter((option) => !keptIds.has(option.id))
        .map((option) => option.id)
      if (removedOptions.length) {
        await tx.productOption.deleteMany({ where: { id: { in: removedOptions } } })
      }
    }

    if (pairedProductIds !== null) {
      await tx.productPairing.deleteMany({ where: { productId } })
      if (pairedProductIds.length) {
        await tx.productPairing.createMany({
          data: pairedProductIds.map((pairedProductId, position) => ({
            shopId,
            productId,
            pairedProductId,
            position,
          })),
        })
      }
    }

    const refreshed = await tx.product.findUnique({ where: { id: product.id }, include: productInclude })
    return serializeCatalogueProduct(refreshed)
  })
}

export async function deleteProduct(shopId, productId) {
  const product = await prisma.product.findFirst({
    where: { id: productId, shopId },
    select: { id: true, name: true },
  })
  if (!product) throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
  await prisma.product.delete({ where: { id: productId } })
  return product
}

export async function listCategories(shopId, { includeInactive = true } = {}) {
  const categories = await prisma.category.findMany({
    where: { shopId, ...(includeInactive ? {} : { isActive: true }) },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { products: true } } },
  })
  return categories.map((category) => serializeCategory(category, category._count.products))
}

export async function createCategory(shopId, body) {
  return prisma.$transaction(async (tx) => {
    const slug = await uniqueSlug({ model: 'category', shopId, base: body.slug || body.name, client: tx })
    const position =
      body.position ??
      ((await tx.category.aggregate({ where: { shopId }, _max: { position: true } }))._max
        .position ?? 0) + 1
    const category = await tx.category.create({
      data: {
        shopId,
        name: body.name,
        slug,
        description: body.description || null,
        position,
        isActive: body.isActive !== false,
      },
    })
    return serializeCategory(category, 0)
  })
}

export async function updateCategory(shopId, categoryId, body) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.category.findFirst({ where: { id: categoryId, shopId } })
    if (!existing) throw ApiError.notFound('CATEGORY_NOT_FOUND', 'That category does not exist.')
    const data = {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.description !== undefined ? { description: body.description || null } : {}),
      ...(body.position !== undefined ? { position: body.position } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    }
    if (body.slug && body.slug !== existing.slug) {
      data.slug = await uniqueSlug({
        model: 'category',
        shopId,
        base: body.slug,
        excludeId: categoryId,
        client: tx,
      })
    } else if (body.slug === undefined && body.name && body.name !== existing.name) {
      data.slug = await uniqueSlug({
        model: 'category',
        shopId,
        base: body.name,
        excludeId: categoryId,
        client: tx,
      })
    }
    const category = await tx.category.update({
      where: { id: categoryId },
      data,
      include: { _count: { select: { products: true } } },
    })
    return serializeCategory(category, category._count.products)
  })
}

export async function deleteCategory(shopId, categoryId) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, shopId },
    include: { _count: { select: { products: true } } },
  })
  if (!category) throw ApiError.notFound('CATEGORY_NOT_FOUND', 'That category does not exist.')
  await prisma.category.delete({ where: { id: categoryId } })
  return { name: category.name, productsMoved: category._count.products }
}
