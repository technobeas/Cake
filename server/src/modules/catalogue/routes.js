import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { assertLimit, getShopEntitlements } from '../../lib/entitlements.js'
import { dateOnlySchema, idSchema, validate } from '../../lib/validation.js'
import { removeProductImage, saveProductImage } from '../../lib/uploads.js'
import { uploadLimiter } from '../../middleware/rateLimit.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'
import {
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  getProduct,
  listCategories,
  listProducts,
  updateCategory,
  updateProduct,
} from './service.js'

const router = Router()
router.use(requireAuth)

const nullableDate = z
  .union([dateOnlySchema, z.literal(''), z.null()])
  .optional()
  .transform((value) => (value ? value : null))

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens.')
  .max(80)
  .optional()

const productListSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(['ALL', 'DRAFT', 'ACTIVE', 'ARCHIVED']).default('ALL'),
  categoryId: z.string().trim().max(64).optional(),
  flag: z.enum(['featured', 'trending', 'bestseller', 'newArrival', 'soldOut']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
})

const imageSchema = z.object({
  url: z.string().trim().min(1).max(500),
  alt: z.string().trim().max(120).optional(),
})

const valueSchema = z.object({
  id: z.string().trim().max(64).optional(),
  label: z.string().trim().min(1).max(40),
  slug: z.string().trim().max(60).optional(),
  priceDeltaPaise: z.coerce.number().int().min(-1_000_000).max(1_000_000).default(0),
  isDefault: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
})

const optionSchema = z.object({
  id: z.string().trim().max(64).optional(),
  name: z.string().trim().min(1).max(40),
  slug: z.string().trim().max(60).optional(),
  type: z.enum(['SINGLE', 'MULTI']).default('SINGLE'),
  isRequired: z.boolean().default(true),
  minSelections: z.coerce.number().int().min(0).max(40).optional(),
  maxSelections: z.coerce.number().int().min(1).max(40).optional(),
  values: z.array(valueSchema).min(1).max(40),
})

const productSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: slugSchema,
  description: z.string().trim().max(2000).optional(),
  categoryId: z
    .union([idSchema, z.literal(''), z.null()])
    .optional()
    .transform((value) => (value ? value : null)),
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']).default('DRAFT'),
  basePricePaise: z.coerce.number().int().min(0).max(10_000_000),
  servesMin: z.coerce.number().int().min(1).max(500).nullable().optional(),
  servesMax: z.coerce.number().int().min(1).max(500).nullable().optional(),
  preparationHours: z.coerce.number().int().min(0).max(2160).optional(),
  preparationDays: z.coerce.number().int().min(0).max(90).optional(),
  isFeatured: z.boolean().default(false),
  isTrending: z.boolean().default(false),
  isBestseller: z.boolean().default(false),
  isNewArrival: z.boolean().default(false),
  isAvailable: z.boolean().default(true),
  availableFrom: nullableDate,
  availableUntil: nullableDate,
  tags: z.array(z.string().trim().min(1).max(30)).max(12).default([]),
  images: z.array(imageSchema).max(3).default([]),
  options: z.array(optionSchema).max(8).default([]),
  pairedProductIds: z.array(idSchema).max(12).default([]),
})

const statusSchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'ARCHIVED']),
})

const categorySchema = z.object({
  name: z.string().trim().min(2).max(60),
  slug: slugSchema,
  description: z.string().trim().max(400).optional(),
  position: z.coerce.number().int().min(0).max(999).optional(),
  isActive: z.boolean().default(true),
})

const categoryUpdateSchema = categorySchema.partial()

const imageUploadSchema = z.object({
  dataUrl: z.string().trim().min(100).max(700_000),
})

async function audit(req, action, entity, entityId, metadata) {
  await prisma.auditLog.create({
    data: {
      actorUserId: req.user.id,
      shopId: req.shop.id,
      action,
      entity,
      entityId,
      metadata,
      ip: req.ip,
    },
  })
}

router.get('/products', shopMember('products.view'), validate(productListSchema, 'query'), async (req, res) => {
  const result = await listProducts(req.shop.id, req.validatedQuery)
  res.json({ data: { products: result.products }, meta: result.meta, summary: result.summary })
})

router.get('/products/options', shopMember('products.view'), async (req, res) => {
  const products = await prisma.product.findMany({
    where: { shopId: req.shop.id },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      basePricePaise: true,
      category: { select: { name: true } },
    },
    orderBy: [{ name: 'asc' }],
  })
  res.json({ data: { products } })
})

router.get('/products/:id', shopMember('products.view'), async (req, res) => {
  res.json({ data: { product: await getProduct(req.shop.id, req.params.id) } })
})

router.post(
  '/products',
  shopMember('products.create'),
  validate(productSchema),
  async (req, res) => {
    const entitlements = await getShopEntitlements(req.shop.id)
    const used = await prisma.product.count({ where: { shopId: req.shop.id } })
    assertLimit(
      entitlements,
      'products',
      used,
      `Your plan allows ${entitlements.limits?.products} cakes. Archive old cakes or upgrade to add more.`,
    )
    const product = await createProduct(req.shop.id, req.body)
    await audit(req, 'product.created', 'product', product.id, {
      name: product.name,
      slug: product.slug,
      status: product.status,
    })
    res.status(201).json({ data: { product } })
  },
)

router.patch(
  '/products/:id',
  shopMember('products.update'),
  validate(productSchema),
  async (req, res) => {
    const previous = await prisma.productImage.findMany({
      where: { productId: req.params.id, product: { shopId: req.shop.id } },
      select: { url: true },
    })
    const product = await updateProduct(req.shop.id, req.params.id, req.body)
    const nextUrls = new Set((req.body.images ?? []).map((image) => image.url))
    await Promise.all(
      previous.filter((image) => !nextUrls.has(image.url)).map((image) => removeProductImage(image.url)),
    )
    await audit(req, 'product.updated', 'product', product.id, {
      name: product.name,
      slug: product.slug,
      status: product.status,
      images: product.images.length,
      options: product.options.length,
    })
    res.json({ data: { product } })
  },
)

router.patch(
  '/products/:id/status',
  shopMember('products.update'),
  validate(statusSchema),
  async (req, res) => {
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, shopId: req.shop.id },
      select: { id: true, status: true },
    })
    if (!existing) throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake does not exist.')
    const product = await prisma.product.update({
      where: { id: existing.id },
      data: { status: req.body.status },
    })
    await audit(req, 'product.status_changed', 'product', product.id, {
      from: existing.status,
      to: req.body.status,
    })
    res.json({ data: { product: await getProduct(req.shop.id, product.id) } })
  },
)

router.delete('/products/:id', shopMember('products.delete'), async (req, res) => {
  const images = await prisma.productImage.findMany({
    where: { productId: req.params.id, product: { shopId: req.shop.id } },
    select: { url: true },
  })
  const product = await deleteProduct(req.shop.id, req.params.id)
  await Promise.all(images.map((image) => removeProductImage(image.url)))
  await audit(req, 'product.deleted', 'product', product.id, { name: product.name })
  res.status(204).end()
})

router.post(
  '/products/images',
  uploadLimiter,
  shopMember('products.update'),
  validate(imageUploadSchema),
  async (req, res) => {
    const url = await saveProductImage(req.body.dataUrl)
    res.status(201).json({ data: { url } })
  },
)

router.get('/categories', shopMember('products.view'), async (req, res) => {
  const categories = await listCategories(req.shop.id)
  res.json({ data: { categories } })
})

router.post(
  '/categories',
  shopMember('products.create'),
  validate(categorySchema),
  async (req, res) => {
    const category = await createCategory(req.shop.id, req.body)
    await audit(req, 'category.created', 'category', category.id, { name: category.name })
    res.status(201).json({ data: { category } })
  },
)

router.patch(
  '/categories/:id',
  shopMember('products.update'),
  validate(categoryUpdateSchema),
  async (req, res) => {
    const category = await updateCategory(req.shop.id, req.params.id, req.body)
    await audit(req, 'category.updated', 'category', category.id, { name: category.name })
    res.json({ data: { category } })
  },
)

router.delete('/categories/:id', shopMember('products.delete'), async (req, res) => {
  const result = await deleteCategory(req.shop.id, req.params.id)
  await audit(req, 'category.deleted', 'category', req.params.id, result)
  res.status(204).end()
})

export default router
