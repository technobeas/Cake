import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/password.js'

const prisma = new PrismaClient()

const photo = (id) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=80`

const classicSizes = [
  { slug: '0.5kg', label: '0.5 kg', delta: 0 },
  { slug: '1kg', label: '1 kg', delta: 20000 },
  { slug: '1.5kg', label: '1.5 kg', delta: 42000 },
  { slug: '2kg', label: '2 kg', delta: 68000 },
]

const celebrationSizes = [
  { slug: '1kg', label: '1 kg', delta: 0 },
  { slug: '1.5kg', label: '1.5 kg', delta: 35000 },
  { slug: '2kg', label: '2 kg', delta: 65000 },
]

const cupcakeSizes = [
  { slug: 'box6', label: 'Box of 6', delta: 0 },
  { slug: 'box12', label: 'Box of 12', delta: 44000 },
]

function optionDef(name, slug, values, options = {}) {
  const {
    type = 'SINGLE',
    isRequired = true,
    minSelections = 1,
    maxSelections = 1,
    position = 0,
  } = options
  return {
    name,
    slug,
    type,
    isRequired,
    minSelections,
    maxSelections,
    position,
    values: {
      create: values.map((value, index) => ({
        label: value.label,
        slug: value.slug,
        priceDeltaPaise: value.delta ?? 0,
        isDefault: value.isDefault ?? index === 0,
        isAvailable: true,
        position: index,
      })),
    },
  }
}

function buildOptions({ sizes, egglessDelta = 8000, eggless = true, flavours, addOns }) {
  const options = [
    optionDef(
      'Size',
      'size',
      sizes.map((size, index) => ({ ...size, isDefault: index === 0 })),
      { position: 0 },
    ),
    optionDef(
      'Egg preference',
      'egg',
      [
        { slug: 'with-egg', label: 'With egg', delta: 0, isDefault: true },
        ...(eggless
          ? [{ slug: 'eggless', label: 'Eggless', delta: egglessDelta }]
          : []),
      ],
      { position: 1 },
    ),
    optionDef(
      'Flavour',
      'flavour',
      flavours.map((flavour, index) => ({ ...flavour, isDefault: index === 0 })),
      { position: 2 },
    ),
  ]

  if (addOns?.length) {
    options.push(
      optionDef(
        'Little extras',
        'add-ons',
        addOns,
        { type: 'MULTI', isRequired: false, minSelections: 0, maxSelections: 3, position: 3 },
      ),
    )
  }

  return options
}

const cakeAddOns = [
  { slug: 'extra-chocolate', label: 'Extra chocolate', delta: 10000 },
  { slug: 'premium-decoration', label: 'Premium decoration', delta: 15000 },
  { slug: 'candles-topper', label: 'Candles & keepsake topper', delta: 4000 },
]

const plans = [
  {
    code: 'starter',
    name: 'Starter',
    description: 'A simple online storefront for a home baker finding their first regulars.',
    priceMonthlyPaise: 99900,
    priceAnnualPaise: 999000,
    features: {
      online_orders: true,
      manual_upi_payments: true,
      pickup_scheduling: true,
      coupons: false,
      custom_cake_requests: false,
      reports: false,
      priority_support: false,
    },
    limits: { products: 25, staff: 2, monthly_orders: 150 },
  },
  {
    code: 'growth',
    name: 'Growth',
    description: 'The full ordering flow, coupons and custom cake enquiries for a busy studio.',
    priceMonthlyPaise: 249900,
    priceAnnualPaise: 2499000,
    features: {
      online_orders: true,
      manual_upi_payments: true,
      pickup_scheduling: true,
      coupons: true,
      custom_cake_requests: true,
      reports: true,
      priority_support: false,
    },
    limits: { products: 100, staff: 6, monthly_orders: 750 },
  },
  {
    code: 'atelier',
    name: 'Atelier',
    description: 'For a multi-staff patisserie with a high volume of bespoke work.',
    priceMonthlyPaise: 499900,
    priceAnnualPaise: 4999000,
    features: {
      online_orders: true,
      manual_upi_payments: true,
      pickup_scheduling: true,
      coupons: true,
      custom_cake_requests: true,
      reports: true,
      priority_support: true,
    },
    limits: { products: -1, staff: 20, monthly_orders: -1 },
  },
]

const shops = [
  {
    slug: 'the-cake-atelier',
    name: 'The Cake Atelier',
    status: 'ACTIVE',
    phone: '+91 98765 43210',
    email: 'hello@thecakeatelier.test',
    upiId: 'thecakeatelier@upi',
    upiName: 'The Cake Atelier',
    advancePercent: 30,
    minAdvancePaise: 30000,
    allowFullPayment: true,
    paymentProofRequired: true,
    preparationLeadDays: 3,
    maxAdvanceDays: 21,
    planCode: 'atelier',
    settings: {
      tagline: 'Small-batch cakes, made slowly in Bandra.',
      instagram: '@thecakeatelier',
      announcement: 'Order 3 days ahead for weekend pickup.',
    },
    staff: [
      { name: 'Meera Kapoor', email: 'owner@thecakeatelier.test', password: 'Atelier@12345', role: 'OWNER' },
      { name: 'Rohan Shah', email: 'manager@thecakeatelier.test', password: 'Manager@12345', role: 'MANAGER' },
      { name: 'Nisha Rao', email: 'baker@thecakeatelier.test', password: 'Baker@12345', role: 'BAKER' },
    ],
    categories: [
      { slug: 'birthday', name: 'Birthday Cakes', description: 'Candles, sprinkles and a little theatre.', position: 1 },
      { slug: 'chocolate', name: 'Chocolate Cakes', description: 'Deep cocoa, ganache and grown-up indulgence.', position: 2 },
      { slug: 'signature', name: 'Signature Creations', description: 'The bakes that made the atelier.', position: 3 },
      { slug: 'celebration', name: 'Celebration Cakes', description: 'For the moments that deserve a proper cake.', position: 4 },
      { slug: 'cupcakes', name: 'Cupcakes', description: 'Small boxes of joy for every table.', position: 5 },
    ],
    products: [
      {
        slug: 'chocolate-truffle',
        name: 'Chocolate Truffle',
        category: 'chocolate',
        description: 'Three layers of dark cocoa sponge, soaked with a whisper of coffee and wrapped in glossy 64% chocolate ganache.',
        basePricePaise: 70000,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1541599468348-e96984315921', '1578985545062-69928b1d9587'],
        flags: { featured: true, bestseller: true, trending: true },
        tags: ['chocolate', 'bestseller', 'birthday'],
        sizes: classicSizes,
        flavours: [
          { slug: 'dark-chocolate', label: 'Dark chocolate', delta: 0 },
          { slug: 'mocha', label: 'Mocha', delta: 6000 },
          { slug: 'hazelnut', label: 'Hazelnut praline', delta: 9000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'berry-cloud',
        name: 'Berry Cloud',
        category: 'signature',
        description: 'Vanilla chiffon layered with whipped mascarpone and macerated berries, finished with seasonal fruit and edible flowers.',
        basePricePaise: 159900,
        servesMin: 8,
        servesMax: 10,
        preparationDays: 3,
        images: ['1535141192574-5d4897c12636', '1535254973040-607b474cb50d'],
        flags: { featured: true, bestseller: false, trending: true },
        tags: ['berries', 'signature', 'celebration'],
        sizes: celebrationSizes,
        egglessDelta: 10000,
        flavours: [
          { slug: 'vanilla', label: 'Vanilla bean', delta: 0 },
          { slug: 'rose-cardamom', label: 'Rose & cardamom', delta: 9000 },
          { slug: 'almond', label: 'Toasted almond', delta: 12000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'raspberry-rose',
        name: 'Raspberry Rose',
        category: 'celebration',
        description: 'Rose-scented cream folded through vanilla sponge with a bright raspberry compote and white chocolate crumb.',
        basePricePaise: 109900,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1565958011703-44f9829ba187', '1535254973040-607b474cb50d'],
        flags: { featured: true, bestseller: false, trending: false },
        tags: ['raspberry', 'rose', 'celebration'],
        sizes: classicSizes,
        flavours: [
          { slug: 'rose', label: 'Rose', delta: 0 },
          { slug: 'vanilla', label: 'Vanilla bean', delta: 0 },
          { slug: 'pistachio', label: 'Pistachio', delta: 12000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'black-forest',
        name: 'Black Forest',
        category: 'chocolate',
        description: 'Cocoa sponge brushed with cherry syrup, layered with morello cherries and lightly whipped cream, finished with chocolate curls.',
        basePricePaise: 89900,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1606890737304-57a1ca8a5b62', '1578985545062-69928b1d9587'],
        flags: { featured: true, bestseller: true, trending: false },
        tags: ['cherry', 'chocolate', 'classic'],
        sizes: classicSizes,
        flavours: [
          { slug: 'cherry', label: 'Morello cherry', delta: 0 },
          { slug: 'extra-chocolate', label: 'Extra dark chocolate', delta: 6000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'tiramisu',
        name: 'Tiramisu',
        category: 'signature',
        description: 'Espresso-soaked savoiardi folded with light mascarpone cream and dusted generously with cocoa.',
        basePricePaise: 114900,
        servesMin: 8,
        servesMax: 10,
        preparationDays: 2,
        images: ['1571115177098-24ec42ed204d', '1541599468348-e96984315921'],
        flags: { featured: false, bestseller: false, trending: false },
        tags: ['coffee', 'signature', 'grown-up'],
        sizes: celebrationSizes,
        eggless: false,
        flavours: [
          { slug: 'espresso', label: 'Single-origin espresso', delta: 0 },
          { slug: 'extra-cocoa', label: 'Extra dark cocoa', delta: 4000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'strawberry-dream',
        name: 'Strawberry Dream',
        category: 'birthday',
        description: 'Vanilla sponge layered with strawberry cream and fresh fruit, finished with a white chocolate drip and hand-piped blossoms.',
        basePricePaise: 109900,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1558301211-0d8c8ddee6ec', '1563729784474-d77dbb933a9e'],
        flags: { featured: false, bestseller: false, newArrival: true },
        tags: ['strawberry', 'birthday', 'new'],
        sizes: classicSizes,
        flavours: [
          { slug: 'strawberry', label: 'Strawberry', delta: 0 },
          { slug: 'vanilla', label: 'Vanilla bean', delta: 0 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'confetti-celebration',
        name: 'Confetti Celebration',
        category: 'birthday',
        description: 'Vanilla funfetti sponge, tangy cream cheese frosting and a confetti finish in the house colours.',
        basePricePaise: 99900,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1464349095431-e9a21285b5f3', '1558301211-0d8c8ddee6ec'],
        flags: { featured: true, bestseller: true, trending: false },
        tags: ['birthday', 'funfetti', 'celebration'],
        sizes: classicSizes,
        flavours: [
          { slug: 'vanilla', label: 'Vanilla bean', delta: 0 },
          { slug: 'strawberry', label: 'Strawberry', delta: 4000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'orange-mirror',
        name: 'Orange Mirror',
        category: 'signature',
        description: 'Olive oil sponge with blood orange curd, wrapped in a translucent mirror glaze and finished with candied peel.',
        basePricePaise: 139900,
        servesMin: 8,
        servesMax: 10,
        preparationDays: 3,
        images: ['1542826438-bd32f43d626f', '1571115177098-24ec42ed204d'],
        flags: { featured: false, bestseller: false, trending: false },
        tags: ['blood orange', 'mirror glaze', 'limited'],
        sizes: celebrationSizes,
        egglessDelta: 9000,
        flavours: [
          { slug: 'blood-orange', label: 'Blood orange', delta: 0 },
          { slug: 'chocolate-orange', label: 'Dark chocolate & orange', delta: 9000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'vanilla-bean-cupcakes',
        name: 'Vanilla Bean Cupcakes',
        category: 'cupcakes',
        description: 'A box of vanilla bean cupcakes crowned with Swiss meringue buttercream and the faintest shimmer.',
        basePricePaise: 54000,
        servesMin: 6,
        servesMax: 6,
        preparationDays: 1,
        images: ['1486427944299-d1955d23e34d', '1587668178277-295251f900ce'],
        flags: { featured: false, bestseller: true, trending: false },
        tags: ['cupcakes', 'vanilla', 'gifting'],
        sizes: cupcakeSizes,
        egglessDelta: 6000,
        flavours: [
          { slug: 'vanilla', label: 'Vanilla bean', delta: 0 },
          { slug: 'chocolate', label: 'Chocolate', delta: 4000 },
          { slug: 'strawberry', label: 'Strawberry', delta: 4000 },
        ],
        addOns: [
          { slug: 'gift-note', label: 'Handwritten gift note', delta: 0 },
          { slug: 'premium-box', label: 'Premium keepsake box', delta: 8000 },
          { slug: 'candles', label: 'Beeswax candles', delta: 3000 },
        ],
      },
      {
        slug: 'strawberry-buttercream-cupcakes',
        name: 'Strawberry Buttercream Cupcakes',
        category: 'cupcakes',
        description: 'Vanilla cupcakes folded with fresh strawberry pieces and topped with a generous swirl of strawberry buttercream.',
        basePricePaise: 48000,
        servesMin: 6,
        servesMax: 6,
        preparationDays: 1,
        images: ['1563729784474-d77dbb933a9e', '1486427944299-d1955d23e34d'],
        flags: { featured: false, bestseller: false, newArrival: true },
        tags: ['cupcakes', 'strawberry', 'new'],
        sizes: cupcakeSizes,
        egglessDelta: 6000,
        flavours: [
          { slug: 'strawberry', label: 'Strawberry', delta: 0 },
          { slug: 'vanilla', label: 'Vanilla bean', delta: 0 },
        ],
        addOns: [
          { slug: 'gift-note', label: 'Handwritten gift note', delta: 0 },
          { slug: 'premium-box', label: 'Premium keepsake box', delta: 8000 },
        ],
      },
    ],
    pickupWindows: [
      { label: '10:00 – 12:00', startMinute: 600, endMinute: 720, capacity: 4, position: 0 },
      { label: '12:00 – 14:00', startMinute: 720, endMinute: 840, capacity: 5, position: 1 },
      { label: '16:00 – 18:00', startMinute: 960, endMinute: 1080, capacity: 3, position: 2 },
    ],
    coupons: [
      { code: 'BIRTHDAY15', label: 'Birthday treat', type: 'PERCENT', value: 15, minOrderPaise: 50000, maxDiscountPaise: 20000 },
      { code: 'SWEET10', label: 'A little sweetness', type: 'PERCENT', value: 10, minOrderPaise: 0, maxDiscountPaise: 15000 },
      { code: 'ATELIER200', label: 'Atelier welcome', type: 'FIXED', value: 20000, minOrderPaise: 150000 },
    ],
  },
  {
    slug: 'sweet-layers',
    name: 'Sweet Layers',
    status: 'ACTIVE',
    phone: '+91 90000 11223',
    email: 'hello@sweetlayers.test',
    upiId: 'sweetlayers@upi',
    upiName: 'Sweet Layers',
    advancePercent: 50,
    minAdvancePaise: 50000,
    allowFullPayment: true,
    paymentProofRequired: true,
    preparationLeadDays: 2,
    maxAdvanceDays: 14,
    planCode: 'growth',
    settings: {
      tagline: 'Layer cakes and small-batch bakes in Pune.',
      instagram: '@sweetlayers',
      announcement: 'Pickup Tuesday to Sunday.',
    },
    staff: [
      { name: 'Aditi Joshi', email: 'owner@sweetlayers.test', password: 'Sweet@12345', role: 'OWNER' },
    ],
    categories: [
      { slug: 'signature', name: 'Signature Bakes', description: 'The cakes we are known for.', position: 1 },
      { slug: 'celebration', name: 'Celebration Cakes', description: 'Layer cakes for a crowd.', position: 2 },
    ],
    products: [
      {
        slug: 'red-velvet',
        name: 'Red Velvet',
        category: 'signature',
        description: 'Cocoa-tinted red velvet sponge with tangy cream cheese frosting and a soft crumb.',
        basePricePaise: 85000,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1535254973040-607b474cb50d', '1558301211-0d8c8ddee6ec'],
        flags: { featured: true, bestseller: true, trending: false },
        tags: ['red velvet', 'cream cheese', 'signature'],
        sizes: classicSizes,
        flavours: [
          { slug: 'classic', label: 'Classic cocoa', delta: 0 },
          { slug: 'extra-cream-cheese', label: 'Extra cream cheese', delta: 5000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'lemon-blueberry',
        name: 'Lemon Blueberry',
        category: 'celebration',
        description: 'Lemon sponge, blueberry compote and a light mascarpone cream. Bright, soft and made for summer.',
        basePricePaise: 95000,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1565958011703-44f9829ba187', '1535141192574-5d4897c12636'],
        flags: { featured: true, bestseller: false, newArrival: true },
        tags: ['lemon', 'blueberry', 'summer'],
        sizes: classicSizes,
        flavours: [
          { slug: 'lemon', label: 'Lemon', delta: 0 },
          { slug: 'lemon-thyme', label: 'Lemon & thyme', delta: 4000 },
        ],
        addOns: cakeAddOns,
      },
      {
        slug: 'chocolate-hazelnut',
        name: 'Chocolate Hazelnut',
        category: 'signature',
        description: 'Dark chocolate sponge, hazelnut praline and a silky chocolate ganache.',
        basePricePaise: 78000,
        servesMin: 4,
        servesMax: 6,
        preparationDays: 2,
        images: ['1578985545062-69928b1d9587', '1606890737304-57a1ca8a5b62'],
        flags: { featured: false, bestseller: true, trending: false },
        tags: ['chocolate', 'hazelnut', 'signature'],
        sizes: classicSizes,
        flavours: [
          { slug: 'hazelnut', label: 'Hazelnut praline', delta: 0 },
          { slug: 'extra-chocolate', label: 'Extra dark chocolate', delta: 6000 },
        ],
        addOns: cakeAddOns,
      },
    ],
    pickupWindows: [
      { label: '11:00 – 13:00', startMinute: 660, endMinute: 780, capacity: 4, position: 0 },
      { label: '16:00 – 18:00', startMinute: 960, endMinute: 1080, capacity: 4, position: 1 },
    ],
    coupons: [
      { code: 'WELCOME10', label: 'Welcome to Sweet Layers', type: 'PERCENT', value: 10, minOrderPaise: 0, maxDiscountPaise: 10000 },
      { code: 'SWEET500', label: 'Layer cake treat', type: 'FIXED', value: 50000, minOrderPaise: 200000 },
    ],
  },
]

async function ensureProduct(shopId, categoryId, product) {
  const base = {
    shopId,
    categoryId,
    name: product.name,
    slug: product.slug,
    description: product.description,
    status: 'ACTIVE',
    basePricePaise: product.basePricePaise,
    servesMin: product.servesMin,
    servesMax: product.servesMax,
    preparationDays: product.preparationDays,
    isFeatured: Boolean(product.flags?.featured),
    isTrending: Boolean(product.flags?.trending),
    isBestseller: Boolean(product.flags?.bestseller),
    isNewArrival: Boolean(product.flags?.newArrival),
    tags: product.tags ?? [],
  }

  const options = buildOptions({
    sizes: product.sizes,
    egglessDelta: product.egglessDelta,
    eggless: product.eggless,
    flavours: product.flavours,
    addOns: product.addOns,
  })

  const existing = await prisma.product.findUnique({
    where: { shopId_slug: { shopId, slug: product.slug } },
    include: { options: true, images: true },
  })

  if (!existing) {
    await prisma.product.create({
      data: {
        ...base,
        images: {
          create: product.images.map((id, index) => ({
            url: photo(id),
            alt: `${product.name} — image ${index + 1}`,
            position: index,
          })),
        },
        options: { create: options },
      },
    })
    return
  }

  await prisma.product.update({ where: { id: existing.id }, data: base })

  if (existing.images.length === 0) {
    await prisma.productImage.createMany({
      data: product.images.map((id, index) => ({
        productId: existing.id,
        url: photo(id),
        alt: `${product.name} — image ${index + 1}`,
        position: index,
      })),
    })
  }

  if (existing.options.length === 0) {
    for (const option of options) {
      await prisma.productOption.create({
        data: { ...option, productId: existing.id },
      })
    }
  }
}

async function ensureSubscription(shopId, planId, trialEndsAt = null) {
  const currentPeriodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
  const existing = await prisma.subscription.findFirst({
    where: { shopId, status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE'] } },
    orderBy: { createdAt: 'desc' },
  })

  if (existing) {
    return prisma.subscription.update({
      where: { id: existing.id },
      data: {
        planId,
        status: trialEndsAt ? 'TRIALING' : 'ACTIVE',
        currentPeriodEnd: trialEndsAt ?? currentPeriodEnd,
        trialEndsAt,
      },
    })
  }

  return prisma.subscription.create({
    data: {
      shopId,
      planId,
      status: trialEndsAt ? 'TRIALING' : 'ACTIVE',
      currentPeriodEnd: trialEndsAt ?? currentPeriodEnd,
      trialEndsAt,
    },
  })
}

async function main() {
  const planByCode = new Map()
  for (const plan of plans) {
    const saved = await prisma.plan.upsert({
      where: { code: plan.code },
      update: plan,
      create: plan,
    })
    planByCode.set(saved.code, saved)
  }

  const platformAdmin = await prisma.user.upsert({
    where: { email: 'admin@cakeatelier.test' },
    update: {
      name: 'Platform Admin',
      passwordHash: await hashPassword('Platform@12345'),
      isPlatformAdmin: true,
      isActive: true,
    },
    create: {
      name: 'Platform Admin',
      email: 'admin@cakeatelier.test',
      passwordHash: await hashPassword('Platform@12345'),
      isPlatformAdmin: true,
    },
  })

  for (const spec of shops) {
    const shop = await prisma.shop.upsert({
      where: { slug: spec.slug },
      update: {
        name: spec.name,
        status: spec.status,
        phone: spec.phone,
        email: spec.email,
        upiId: spec.upiId,
        upiName: spec.upiName,
        advancePercent: spec.advancePercent,
        minAdvancePaise: spec.minAdvancePaise,
        allowFullPayment: spec.allowFullPayment,
        paymentProofRequired: spec.paymentProofRequired,
        preparationLeadDays: spec.preparationLeadDays,
        maxAdvanceDays: spec.maxAdvanceDays,
        settings: spec.settings,
      },
      create: {
        slug: spec.slug,
        name: spec.name,
        status: spec.status,
        phone: spec.phone,
        email: spec.email,
        upiId: spec.upiId,
        upiName: spec.upiName,
        advancePercent: spec.advancePercent,
        minAdvancePaise: spec.minAdvancePaise,
        allowFullPayment: spec.allowFullPayment,
        paymentProofRequired: spec.paymentProofRequired,
        preparationLeadDays: spec.preparationLeadDays,
        maxAdvanceDays: spec.maxAdvanceDays,
        settings: spec.settings,
      },
    })

    for (const staff of spec.staff) {
      const user = await prisma.user.upsert({
        where: { email: staff.email },
        update: {
          name: staff.name,
          passwordHash: await hashPassword(staff.password),
          isActive: true,
        },
        create: {
          name: staff.name,
          email: staff.email,
          passwordHash: await hashPassword(staff.password),
        },
      })

      await prisma.shopUser.upsert({
        where: { shopId_userId: { shopId: shop.id, userId: user.id } },
        update: { role: staff.role, isActive: true },
        create: { shopId: shop.id, userId: user.id, role: staff.role },
      })
    }

    await ensureSubscription(shop.id, planByCode.get(spec.planCode).id)

    const categoryBySlug = new Map()
    for (const category of spec.categories) {
      const saved = await prisma.category.upsert({
        where: { shopId_slug: { shopId: shop.id, slug: category.slug } },
        update: category,
        create: { ...category, shopId: shop.id },
      })
      categoryBySlug.set(saved.slug, saved)
    }

    for (const product of spec.products) {
      await ensureProduct(shop.id, categoryBySlug.get(product.category).id, product)
    }

    for (const window of spec.pickupWindows) {
      await prisma.pickupWindow.upsert({
        where: { shopId_label: { shopId: shop.id, label: window.label } },
        update: window,
        create: { ...window, shopId: shop.id },
      })
    }

    for (const coupon of spec.coupons) {
      await prisma.coupon.upsert({
        where: { shopId_code: { shopId: shop.id, code: coupon.code } },
        update: { ...coupon, isActive: true },
        create: { ...coupon, shopId: shop.id },
      })
    }
  }

  console.log('Seed complete.')
  console.log(`Platform admin: ${platformAdmin.email}`)
  for (const spec of shops) {
    console.log(`${spec.name} (${spec.slug}): ${spec.staff[0].email}`)
  }
  console.log('Demo passwords are documented in server/README.md.')
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
