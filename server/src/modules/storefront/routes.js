import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../db/prisma.js'
import { ApiError } from '../../lib/apiError.js'
import { serializeProduct } from '../../lib/serializers.js'
import { validate } from '../../lib/validation.js'
import { publicShop } from '../../middleware/tenant.js'
import { getPickupDays, serializePublicShop } from './service.js'

const router = Router()
router.use(publicShop())

const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  category: z.string().trim().max(80).optional(),
  q: z.string().trim().max(100).optional(),
  featured: z.enum(['true', 'false']).optional(),
  bestseller: z.enum(['true', 'false']).optional(),
})

const pickupQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(21).default(10),
})

const productInclude = {
  category: true,
  images: { orderBy: { position: 'asc' } },
  options: {
    orderBy: { position: 'asc' },
    include: { values: { orderBy: { position: 'asc' } } },
  },
}

router.get('/shop', async (req, res) => {
  res.json({ data: { shop: serializePublicShop(req.shop) } })
})

router.get('/categories', async (req, res) => {
  const categories = await prisma.category.findMany({
    where: { shopId: req.shop.id, isActive: true },
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, slug: true, description: true },
  })
  res.json({ data: { categories } })
})

router.get('/products', validate(productQuerySchema, 'query'), async (req, res) => {
  const { page, limit, category, q, featured, bestseller } = req.validatedQuery
  const where = {
    shopId: req.shop.id,
    status: 'ACTIVE',
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { description: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
    ...(category ? { category: { slug: category } } : {}),
    ...(featured === 'true' ? { isFeatured: true } : {}),
    ...(bestseller === 'true' ? { isBestseller: true } : {}),
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: productInclude,
      orderBy: [{ isBestseller: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.product.count({ where }),
  ])

  res.json({
    data: { products: products.map(serializeProduct) },
    meta: { page, limit, total, pages: Math.ceil(total / limit) },
  })
})

router.get('/products/:slug', async (req, res) => {
  const product = await prisma.product.findFirst({
    where: { shopId: req.shop.id, slug: req.params.slug, status: 'ACTIVE' },
    include: productInclude,
  })
  if (!product) throw ApiError.notFound('PRODUCT_NOT_FOUND', 'That cake is not available.')
  res.json({ data: { product: serializeProduct(product) } })
})

router.get('/pickup-days', validate(pickupQuerySchema, 'query'), async (req, res) => {
  const days = await getPickupDays(req.shop, req.validatedQuery.days)
  res.json({ data: { days } })
})

export default router
