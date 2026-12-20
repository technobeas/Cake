import { Router } from 'express'
import { z } from 'zod'
import { emailSchema, paginationSchema, validate } from '../../lib/validation.js'
import {
  requireAuth,
  requirePlatformAdmin,
  requirePlatformRole,
} from '../../middleware/auth.js'
import {
  createPlatformShop,
  createPlatformTeamMember,
  getPlatformShop,
  listPlatformActivity,
  listPlatformShops,
  listPlatformTeam,
  platformDomain,
  platformSummary,
  setShopCommission,
  SHOP_STATUSES,
  updateShopEntitlements,
  updatePlatformShop,
  updatePlatformTeamMember,
  verifyPlatformDomain,
} from './service.js'
import { PLATFORM_ROLES } from '../../lib/platformAccess.js'
import { entitlementCatalog } from '../../lib/entitlementCatalog.js'
import { getShopEntitlements } from '../../lib/entitlements.js'
import {
  assignShopPlan,
  createPlatformPlan,
  getPlatformPlan,
  listPlatformPlans,
  updatePlatformPlan,
} from './plans.js'
import {
  createCommissionSettlement,
  createSubscriptionInvoice,
  listCommissionEntries,
  listInvoicePayments,
  listSettlements,
  listSubscriptionInvoices,
  platformRevenue,
  recordInvoicePayment,
  reverseCommissionEntry,
  shopBillingDetail,
  verifyInvoicePayment,
  voidSubscriptionInvoice,
} from './billing.js'
import { MAX_COMMISSION_BPS } from '../../lib/billing.js'
import { platformOverview } from './overview.js'
import {
  checkRestore,
  createBackup,
  deleteBackup,
  listBackupLogs,
  listBackups,
  prepareBackupDownload,
  validateBackup,
} from './backups.js'

const router = Router()
router.use(requireAuth)
router.use(requirePlatformAdmin)

const nullableDomain = z
  .union([z.string().trim().max(253), z.null()])
  .optional()

const createShopSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens.')
    .min(3)
    .max(60)
    .optional(),
  subdomain: z.string().trim().max(40).optional(),
  customDomain: z.string().trim().max(253).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.union([emailSchema, z.literal('')]).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  ownerName: z.string().trim().min(2).max(100),
  ownerEmail: emailSchema,
  ownerPhone: z.string().trim().max(30).optional(),
  ownerPassword: z.string().min(8).max(200),
  planCode: z.string().trim().max(40).default('growth'),
  status: z.enum(['TRIAL', 'ACTIVE']).default('TRIAL'),
  trialDays: z.coerce.number().int().min(1).max(90).default(14),
})

const updateShopSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    legalName: z.string().trim().max(160).optional(),
    phone: z.string().trim().max(30).optional(),
    email: z.union([emailSchema, z.literal('')]).optional(),
    logoUrl: z.string().trim().max(500).optional(),
    status: z.enum(SHOP_STATUSES).optional(),
    subdomain: nullableDomain,
    customDomain: nullableDomain,
    customDomainVerified: z.boolean().optional(),
    ownerName: z.string().trim().min(2).max(100).optional(),
    ownerEmail: emailSchema.optional(),
    ownerPhone: z.string().trim().max(30).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Provide at least one field to update.',
  })

const listShopsSchema = paginationSchema.extend({
  q: z.string().trim().max(100).default(''),
  status: z.enum(['', ...SHOP_STATUSES]).default(''),
  domain: z.enum(['', 'CUSTOM', 'NONE']).default(''),
})

const activitySchema = paginationSchema.extend({
  q: z.string().trim().max(100).default(''),
  action: z.string().trim().max(80).default(''),
  shopId: z.string().trim().max(64).optional(),
})

// Annual pricing is optional. `z.null()` has to come before the coercing number,
// otherwise `Number(null)` quietly turns "no annual price" into ₹0.
const optionalPaise = z
  .union([z.null(), z.literal(''), z.coerce.number().int().min(0).max(1_000_000_000)])
  .optional()

const commissionBpsSchema = z.coerce.number().int().min(0).max(MAX_COMMISSION_BPS)

const planFeatureSchema = z
  .record(z.string().trim().min(1).max(80), z.boolean())
  .refine((value) => Object.keys(value).length <= 100, 'Too many feature overrides.')
const planLimitSchema = z
  .record(
    z.string().trim().min(1).max(80),
    z.coerce.number().int().min(-1).max(1_000_000),
  )
  .refine((value) => Object.keys(value).length <= 100, 'Too many limit overrides.')

const planCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and hyphens.')
    .min(2)
    .max(40),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
  priceMonthlyPaise: z.coerce.number().int().min(0).max(100_000_000),
  priceAnnualPaise: optionalPaise,
  commissionBps: commissionBpsSchema.optional(),
  features: planFeatureSchema.default({}),
  limits: planLimitSchema.default({}),
  isActive: z.boolean().default(true),
})

const planUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.union([z.string().trim().max(500), z.literal('')]).optional(),
    priceMonthlyPaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
    priceAnnualPaise: optionalPaise,
    commissionBps: commissionBpsSchema.optional(),
    features: planFeatureSchema.optional(),
    limits: planLimitSchema.optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Provide at least one field to update.',
  })

const assignPlanSchema = z.object({
  planCode: z.string().trim().min(1).max(40),
  status: z.enum(['ACTIVE', 'TRIALING']).default('ACTIVE'),
  trialDays: z.coerce.number().int().min(1).max(90).optional(),
  currentPeriodEnd: z.string().datetime({ offset: true }).optional(),
})

const shopEntitlementsSchema = z
  .object({
    features: planFeatureSchema.optional(),
    limits: planLimitSchema.optional(),
    replace: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Provide feature or limit overrides.',
  })

const dateParam = z.string().trim().min(1).max(40)

const invoiceListSchema = paginationSchema.extend({
  shopId: z.string().trim().max(64).default(''),
  status: z.enum(['', 'OPEN', 'PAID', 'VOID']).default(''),
  q: z.string().trim().max(100).default(''),
  from: z.union([dateParam, z.literal('')]).default(''),
  to: z.union([dateParam, z.literal('')]).default(''),
})

const invoiceCreateSchema = z.object({
  shopId: z.string().trim().min(1).max(64),
  subscriptionId: z.string().trim().max(64).optional(),
  billingCycle: z.enum(['MONTHLY', 'ANNUAL']).default('MONTHLY'),
  periodStart: z.string().datetime({ offset: true }).optional(),
  periodEnd: z.string().datetime({ offset: true }).optional(),
  dueDate: z.string().datetime({ offset: true }).optional(),
  discountPaise: z.coerce.number().int().min(0).max(100_000_000).default(0),
  notes: z.string().trim().max(500).optional(),
})

const invoicePaymentSchema = z.object({
  amountPaise: z.coerce.number().int().min(1).max(100_000_000).optional(),
  method: z.enum(['UPI', 'BANK_TRANSFER', 'CASH']).default('UPI'),
  reference: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
})

const invoiceVerifySchema = z.object({
  approve: z.boolean().default(true),
  note: z.string().trim().max(500).optional(),
})

const invoicePaymentListSchema = paginationSchema.extend({
  shopId: z.string().trim().max(64).default(''),
  status: z.enum(['', 'AWAITING_VERIFICATION', 'VERIFIED', 'REJECTED']).default(''),
})

const commissionListSchema = paginationSchema.extend({
  shopId: z.string().trim().max(64).default(''),
  status: z.enum(['', 'PENDING', 'COLLECTED']).default(''),
  type: z.enum(['', 'CHARGE', 'REVERSAL']).default(''),
  q: z.string().trim().max(100).default(''),
  from: z.union([dateParam, z.literal('')]).default(''),
  to: z.union([dateParam, z.literal('')]).default(''),
})

const revenueSchema = z.object({
  from: z.union([dateParam, z.literal('')]).default(''),
  to: z.union([dateParam, z.literal('')]).default(''),
})

const settlementSchema = z.object({
  shopId: z.string().trim().min(1).max(64),
  periodStart: z.string().datetime({ offset: true }),
  periodEnd: z.string().datetime({ offset: true }),
  method: z.enum(['UPI', 'BANK_TRANSFER', 'CASH']).default('BANK_TRANSFER'),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(500).optional(),
})

const settlementListSchema = paginationSchema.extend({
  shopId: z.string().trim().max(64).default(''),
})

const reverseCommissionSchema = z.object({
  reason: z.string().trim().max(300).optional(),
})

// `z.null()` must come first: coercing a number would turn null into 0 and
// silently drop the shop override instead of falling back to the plan rate.
const shopCommissionSchema = z.object({
  commissionBps: z.union([z.null(), commissionBpsSchema]),
})

const teamRoleSchema = z.enum(PLATFORM_ROLES)

const createTeamSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  phone: z.string().trim().max(30).optional(),
  password: z.string().min(8).max(200),
  platformRole: teamRoleSchema.default('SUPPORT'),
})

const updateTeamSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: z.union([z.string().trim().max(30), z.literal('')]).optional(),
    platformRole: teamRoleSchema.optional(),
    isActive: z.boolean().optional(),
    password: z.string().min(8).max(200).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, {
    message: 'Provide at least one field to update.',
  })

router.get('/plans', async (req, res) => {
  const includeInactive = req.query.includeInactive !== 'false'
  const plans = await listPlatformPlans({ includeInactive })
  res.json({ data: { plans, catalog: entitlementCatalog() } })
})

router.post(
  '/plans',
  requirePlatformRole('manage'),
  validate(planCreateSchema),
  async (req, res) => {
    const plan = await createPlatformPlan(req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: { plan } })
  },
)

router.get('/plans/:planId', async (req, res) => {
  const plan = await getPlatformPlan(req.params.planId)
  res.json({ data: { plan } })
})

router.patch(
  '/plans/:planId',
  requirePlatformRole('manage'),
  validate(planUpdateSchema),
  async (req, res) => {
    const plan = await updatePlatformPlan(req.params.planId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { plan } })
  },
)

router.get('/summary', async (req, res) => {
  const summary = await platformSummary()
  res.json({ data: { summary } })
})

router.get('/shops', validate(listShopsSchema, 'query'), async (req, res) => {
  const result = await listPlatformShops(req.validatedQuery)
  res.json({ data: { shops: result.shops }, meta: result.meta })
})

router.get('/shops/:shopId', async (req, res) => {
  const shop = await getPlatformShop(req.params.shopId)
  res.json({ data: { shop } })
})

router.post(
  '/shops',
  requirePlatformRole('manage'),
  validate(createShopSchema),
  async (req, res) => {
    const shop = await createPlatformShop(req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: { shop } })
  },
)

router.patch(
  '/shops/:shopId',
  requirePlatformRole('manage'),
  validate(updateShopSchema),
  async (req, res) => {
    const shop = await updatePlatformShop(req.params.shopId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { shop } })
  },
)

router.get('/activity', validate(activitySchema, 'query'), async (req, res) => {
  const result = await listPlatformActivity(req.validatedQuery)
  res.json({ data: { activity: result.activity }, meta: result.meta })
})

router.get('/shops/:shopId/entitlements', async (req, res) => {
  const entitlements = await getShopEntitlements(req.params.shopId, { includeUsage: true })
  res.json({ data: { entitlements } })
})

router.patch(
  '/shops/:shopId/entitlements',
  requirePlatformRole('manage'),
  validate(shopEntitlementsSchema),
  async (req, res) => {
    const entitlements = await updateShopEntitlements(req.params.shopId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { entitlements } })
  },
)

router.patch(
  '/shops/:shopId/plan',
  requirePlatformRole('manage'),
  validate(assignPlanSchema),
  async (req, res) => {
    const result = await assignShopPlan(req.params.shopId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    const [shop, entitlements] = await Promise.all([
      getPlatformShop(req.params.shopId),
      getShopEntitlements(req.params.shopId, { includeUsage: true }),
    ])
    res.json({ data: { ...result, shop, entitlements } })
  },
)

router.get('/shops/:shopId/domain', async (req, res) => {
  const domain = await platformDomain(req.params.shopId)
  res.json({ data: { domain } })
})

router.post(
  '/shops/:shopId/domain/verify',
  requirePlatformRole('manage'),
  async (req, res) => {
    const result = await verifyPlatformDomain(req.params.shopId, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { shop: result.shop, domain: result.record } })
  },
)

router.patch(
  '/shops/:shopId/commission',
  requirePlatformRole('manage'),
  validate(shopCommissionSchema),
  async (req, res) => {
    const shop = await setShopCommission(req.params.shopId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { shop } })
  },
)

router.get('/overview', async (req, res) => {
  const overview = await platformOverview()
  res.json({ data: { overview } })
})

router.get('/billing/summary', validate(revenueSchema, 'query'), async (req, res) => {
  const revenue = await platformRevenue(req.validatedQuery)
  res.json({ data: { revenue } })
})

router.get('/billing/invoices', validate(invoiceListSchema, 'query'), async (req, res) => {
  const result = await listSubscriptionInvoices(req.validatedQuery)
  res.json({ data: { invoices: result.invoices }, meta: result.meta })
})

router.post(
  '/billing/invoices',
  requirePlatformRole('manage'),
  validate(invoiceCreateSchema),
  async (req, res) => {
    const invoice = await createSubscriptionInvoice(req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: { invoice } })
  },
)

router.post(
  '/billing/invoices/:invoiceId/void',
  requirePlatformRole('manage'),
  async (req, res) => {
    const invoice = await voidSubscriptionInvoice(req.params.invoiceId, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { invoice } })
  },
)

router.post(
  '/billing/invoices/:invoiceId/payments',
  requirePlatformRole('manage'),
  validate(invoicePaymentSchema),
  async (req, res) => {
    const result = await recordInvoicePayment(req.params.invoiceId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: result })
  },
)

router.post(
  '/billing/invoices/:invoiceId/payments/:paymentId/verify',
  requirePlatformRole('manage'),
  validate(invoiceVerifySchema),
  async (req, res) => {
    const result = await verifyInvoicePayment(
      req.params.invoiceId,
      req.params.paymentId,
      req.body,
      { actorUserId: req.user.id, ip: req.ip },
    )
    res.json({ data: result })
  },
)

router.get(
  '/billing/payments',
  validate(invoicePaymentListSchema, 'query'),
  async (req, res) => {
    const result = await listInvoicePayments(req.validatedQuery)
    res.json({ data: { payments: result.payments }, meta: result.meta })
  },
)

router.get('/billing/commissions', validate(commissionListSchema, 'query'), async (req, res) => {
  const result = await listCommissionEntries(req.validatedQuery)
  res.json({ data: { entries: result.entries, summary: result.summary }, meta: result.meta })
})

router.post(
  '/billing/commissions/:entryId/reverse',
  requirePlatformRole('manage'),
  validate(reverseCommissionSchema),
  async (req, res) => {
    const entry = await reverseCommissionEntry(req.params.entryId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { entry } })
  },
)

router.get('/billing/settlements', validate(settlementListSchema, 'query'), async (req, res) => {
  const result = await listSettlements(req.validatedQuery)
  res.json({ data: { settlements: result.settlements }, meta: result.meta })
})

router.post(
  '/billing/settlements',
  requirePlatformRole('manage'),
  validate(settlementSchema),
  async (req, res) => {
    const settlement = await createCommissionSettlement(req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: { settlement } })
  },
)

router.get('/billing/shops/:shopId', async (req, res) => {
  const detail = await shopBillingDetail(req.params.shopId)
  res.json({ data: { billing: detail } })
})

router.get('/team', requirePlatformRole('manage'), async (req, res) => {
  const team = await listPlatformTeam()
  res.json({ data: { team } })
})

router.post(
  '/team',
  requirePlatformRole('owner'),
  validate(createTeamSchema),
  async (req, res) => {
    const member = await createPlatformTeamMember(req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.status(201).json({ data: { member } })
  },
)

router.patch(
  '/team/:userId',
  requirePlatformRole('owner'),
  validate(updateTeamSchema),
  async (req, res) => {
    const member = await updatePlatformTeamMember(req.params.userId, req.body, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.json({ data: { member } })
  },
)

router.get('/backups', validate(paginationSchema, 'query'), async (req, res) => {
  const result = await listBackups(req.validatedQuery)
  res.json({
    data: {
      backups: result.backups,
      schedule: result.schedule,
      archive: result.archive,
    },
    meta: result.meta,
  })
})

router.post('/backups', requirePlatformRole('manage'), async (req, res) => {
  const backup = await createBackup({
    kind: 'MANUAL',
    actorUserId: req.user.id,
    ip: req.ip,
  })
  res.status(201).json({ data: { backup } })
})

router.get('/backups/:backupId/logs', async (req, res) => {
  const result = await listBackupLogs(req.params.backupId)
  res.json({ data: result })
})

router.get(
  '/backups/:backupId/download',
  requirePlatformRole('owner'),
  async (req, res, next) => {
    const { filePath, filename } = await prepareBackupDownload(req.params.backupId, {
      actorUserId: req.user.id,
      ip: req.ip,
    })
    res.download(filePath, filename, (error) => {
      if (error && !res.headersSent) next(error)
    })
  },
)

router.post('/backups/:backupId/validate', async (req, res) => {
  const backup = await validateBackup(req.params.backupId, {
    actorUserId: req.user.id,
    ip: req.ip,
  })
  res.json({ data: { backup } })
})

router.post('/backups/:backupId/restore-check', requirePlatformRole('manage'), async (req, res) => {
  const backup = await checkRestore(req.params.backupId, {
    actorUserId: req.user.id,
    ip: req.ip,
  })
  res.json({ data: { backup } })
})

router.delete('/backups/:backupId', requirePlatformRole('owner'), async (req, res) => {
  const backup = await deleteBackup(req.params.backupId, {
    actorUserId: req.user.id,
    ip: req.ip,
  })
  res.json({ data: { backup } })
})

export default router
