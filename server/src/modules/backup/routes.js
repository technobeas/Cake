import { Router } from 'express'
import { prisma } from '../../db/prisma.js'
import { requireAuth } from '../../middleware/auth.js'
import { shopMember } from '../../middleware/tenant.js'

const router = Router()
router.use(requireAuth)

async function counts(shopId) {
  const [
    products,
    categories,
    orders,
    customers,
    customRequests,
    coupons,
    ingredients,
    recipes,
    expenses,
    pickupWindows,
    deliveryZones,
  ] = await Promise.all([
    prisma.product.count({ where: { shopId } }),
    prisma.category.count({ where: { shopId } }),
    prisma.order.count({ where: { shopId } }),
    prisma.customerProfile.count({ where: { shopId } }),
    prisma.customCakeRequest.count({ where: { shopId } }),
    prisma.coupon.count({ where: { shopId } }),
    prisma.ingredient.count({ where: { shopId } }),
    prisma.recipe.count({ where: { shopId } }),
    prisma.expense.count({ where: { shopId } }),
    prisma.pickupWindow.count({ where: { shopId } }),
    prisma.deliveryZone.count({ where: { shopId } }),
  ])
  return {
    products,
    categories,
    orders,
    customers,
    customRequests,
    coupons,
    ingredients,
    recipes,
    expenses,
    pickupWindows,
    deliveryZones,
  }
}

router.get('/summary', shopMember('settings.manage'), async (req, res) => {
  res.json({
    data: {
      shop: { id: req.shop.id, slug: req.shop.slug, name: req.shop.name },
      counts: await counts(req.shop.id),
      formats: ['json'],
      note: 'The export contains bakery data only: no passwords, sessions or platform billing records.',
    },
  })
})

router.get('/export', shopMember('settings.manage'), async (req, res) => {
  const shopId = req.shop.id
  const [
    shop,
    products,
    categories,
    orders,
    customers,
    customRequests,
    coupons,
    ingredients,
    suppliers,
    recipes,
    expenses,
    pickupWindows,
    holidays,
    deliveryZones,
    notifications,
  ] = await Promise.all([
    prisma.shop.findUnique({
      where: { id: shopId },
      select: {
        id: true,
        slug: true,
        name: true,
        legalName: true,
        status: true,
        currency: true,
        timezone: true,
        phone: true,
        email: true,
        logoUrl: true,
        bannerUrl: true,
        description: true,
        whatsapp: true,
        address: true,
        mapsUrl: true,
        pickupLocation: true,
        pickupInstructions: true,
        socialLinks: true,
        checkoutMode: true,
        minimumOrderPaise: true,
        workingDays: true,
        openingMinute: true,
        closingMinute: true,
        cancellationHours: true,
        cancellationPolicy: true,
        customCakeRequestsEnabled: true,
        upiId: true,
        upiName: true,
        advancePercent: true,
        minAdvancePaise: true,
        allowFullPayment: true,
        paymentProofRequired: true,
        preparationLeadDays: true,
        maxAdvanceDays: true,
        pickupHoldMinutes: true,
        pickupDailyCapacity: true,
        settings: true,
        createdAt: true,
      },
    }),
    prisma.product.findMany({
      where: { shopId },
      include: { images: true, options: { include: { values: true } }, category: true },
    }),
    prisma.category.findMany({ where: { shopId } }),
    prisma.order.findMany({
      where: { shopId },
      include: { items: true, payments: true, statusHistory: true },
      orderBy: { placedAt: 'asc' },
    }),
    prisma.customerProfile.findMany({
      where: { shopId },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        birthday: true,
        referralCode: true,
        marketingConsent: true,
        birthdayConsent: true,
        pushConsent: true,
        internalNotes: true,
        createdAt: true,
      },
    }),
    prisma.customCakeRequest.findMany({
      where: { shopId },
      include: { images: true, quotations: { include: { items: true } }, events: true },
    }),
    prisma.coupon.findMany({ where: { shopId } }),
    prisma.ingredient.findMany({ where: { shopId } }),
    prisma.supplier.findMany({ where: { shopId } }),
    prisma.recipe.findMany({ where: { shopId }, include: { items: true } }),
    prisma.expense.findMany({ where: { shopId }, include: { category: true } }),
    prisma.pickupWindow.findMany({ where: { shopId } }),
    prisma.shopHoliday.findMany({ where: { shopId } }),
    prisma.deliveryZone.findMany({ where: { shopId } }),
    prisma.notification.findMany({
      where: { shopId, audience: 'ADMIN' },
      orderBy: { createdAt: 'desc' },
      take: 500,
    }),
  ])

  const exportedAt = new Date().toISOString()
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${req.shop.slug}-export-${exportedAt.slice(0, 10)}.json"`,
  )
  res.send(
    JSON.stringify(
      {
        format: 'cake-atelier-bakery-export',
        version: 1,
        exportedAt,
        shop,
        categories,
        products,
        orders,
        customers,
        customRequests,
        coupons,
        inventory: { ingredients, suppliers, recipes },
        expenses,
        scheduling: { pickupWindows, holidays, deliveryZones },
        adminNotifications: notifications,
        counts: await counts(shopId),
      },
      null,
      2,
    ),
  )
})

export default router
