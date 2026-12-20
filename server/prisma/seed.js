import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { hashPassword } from '../src/lib/password.js'
import { makeShopSlug } from '../src/lib/identifiers.js'
import { ensureExpenseCategories } from '../src/modules/expenses/service.js'
import {
  applyLoyaltyMovement,
  ensureLoyaltyAccount,
  loyaltyConfig,
} from '../src/modules/customers/loyalty.js'
import { recordRegistrationConsents } from '../src/modules/customers/service.js'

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
    commissionBps: 600,
    features: {
      online_orders: true,
      manual_upi_payments: true,
      pickup_scheduling: true,
      coupons: false,
      custom_cake_requests: false,
      loyalty: false,
      inventory: false,
      reports: false,
      advanced_reports: false,
      custom_domain: false,
      priority_support: false,
    },
    limits: { products: 25, staff: 2, monthly_orders: 150, storage_mb: 250 },
  },
  {
    code: 'growth',
    name: 'Growth',
    description: 'The full ordering flow, coupons and custom cake enquiries for a busy studio.',
    priceMonthlyPaise: 249900,
    priceAnnualPaise: 2499000,
    commissionBps: 500,
    features: {
      online_orders: true,
      manual_upi_payments: true,
      pickup_scheduling: true,
      coupons: true,
      custom_cake_requests: true,
      loyalty: true,
      inventory: true,
      reports: true,
      advanced_reports: false,
      custom_domain: false,
      priority_support: false,
    },
    limits: { products: 100, staff: 6, monthly_orders: 750, storage_mb: 1000 },
  },
  {
    code: 'atelier',
    name: 'Atelier',
    description: 'For a multi-staff patisserie with a high volume of bespoke work.',
    priceMonthlyPaise: 499900,
    priceAnnualPaise: 4999000,
    commissionBps: 300,
    features: {
      online_orders: true,
      manual_upi_payments: true,
      pickup_scheduling: true,
      coupons: true,
      custom_cake_requests: true,
      loyalty: true,
      inventory: true,
      reports: true,
      advanced_reports: true,
      custom_domain: true,
      priority_support: true,
    },
    limits: { products: -1, staff: 20, monthly_orders: -1, storage_mb: 5000 },
  },
]

const shops = [
  {
    slug: 'the-cake-atelier',
    name: 'The Cake Atelier',
    status: 'ACTIVE',
    description:
      'Small-batch cakes, finished by hand in a Koregaon Park studio for the celebrations that deserve a proper cake.',
    phone: '+91 98765 43210',
    whatsapp: '+91 98765 43210',
    email: 'hello@thecakeatelier.com',
    address: 'Studio 4, Lane 7, North Main Road, Koregaon Park, Pune 411001',
    mapsUrl:
      'https://www.google.com/maps/search/?api=1&query=Koregaon+Park+Pune+Maharashtra+411001',
    pickupLocation: 'Koregaon Park studio',
    pickupInstructions:
      'Collect from our Koregaon Park studio within your chosen slot. Cakes are boxed and ready at the counter; ring the studio bell if the door is closed.',
    socialLinks: {
      instagram: 'https://www.instagram.com/thecakeatelier',
      pinterest: 'https://www.pinterest.com/',
    },
    checkoutMode: 'BOTH',
    minimumOrderPaise: 30000,
    workingDays: [0, 2, 3, 4, 5, 6],
    openingMinute: 600,
    closingMinute: 1140,
    cancellationHours: 48,
    cancellationPolicy:
      'Cancellations are accepted up to 48 hours before the pickup slot. Custom cakes are non-refundable once design work has begun.',
    customCakeRequestsEnabled: true,
    timezone: 'Asia/Kolkata',
    currency: 'INR',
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
      loyalty: {
        enabled: true,
        signupPoints: 25,
        dailyLoginPoints: 2,
        pointsPerHundredRupees: 1,
        referralPoints: 100,
        redemptionPointValuePaise: 50,
        minRedeemPoints: 100,
        maxRedeemPointsPerOrder: 1000,
        minOrderPaiseForRedemption: 30000,
      },
    },
    birthdayCustomers: [
      { name: 'Naina Deshpande', phone: '9822011457', email: 'naina@example.com', offsetDays: 2, marketing: true, birthday: true },
      { name: 'Kabir Menon', phone: '9822011458', email: 'kabir@example.com', offsetDays: 5, marketing: true, birthday: true },
      { name: 'Rhea Iyer', phone: '9822011459', email: 'rhea@example.com', offsetDays: 9, marketing: false, birthday: true },
      { name: 'Dev Malhotra', phone: '9822011460', email: 'dev@example.com', offsetDays: 13, marketing: true, birthday: true },
      { name: 'Simran Kaur', phone: '9822011461', email: 'simran@example.com', offsetDays: 20, marketing: true, birthday: false },
      { name: 'Arjun Rao', phone: '9822011462', email: 'arjun@example.com', offsetDays: 27, marketing: true, birthday: true },
    ],
    customer: {
      name: 'Aarohi Sharma',
      email: 'customer@thecakeatelier.test',
      password: 'Atelier@12345',
      phone: '9822011456',
      birthday: new Date('1993-08-18T00:00:00.000Z'),
      referralCode: 'AAROHI7K2P',
      address: {
        label: 'Home',
        line1: 'Flat 4, Rose Court',
        line2: 'Lane 6, Koregaon Park',
        area: 'Koregaon Park',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
        instructions: 'Call on arrival; the gate is on the lane side.',
      },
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
        pairsWith: ['vanilla-bean-cupcakes'],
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
        pairsWith: ['strawberry-buttercream-cupcakes', 'vanilla-bean-cupcakes'],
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
        pairsWith: ['vanilla-bean-cupcakes'],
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
        description: 'Olive oil sponge with blood orange curd, wrapped in a translucent mirror glaze and finished with candied peel. Made in small weekly batches — order four days ahead.',
        basePricePaise: 139900,
        servesMin: 8,
        servesMax: 10,
        preparationDays: 4,
        preparationHours: 96,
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
    deliveryZones: [
      { pincode: '411001', area: 'Koregaon Park, Camp', feePaise: 4000, minOrderPaise: 30000, freeAbovePaise: 150000, etaMinutes: 120, preparationLeadDays: 3 },
      { pincode: '411002', area: 'Deccan, Shivajinagar', feePaise: 5000, minOrderPaise: 40000, freeAbovePaise: 180000, etaMinutes: 120, preparationLeadDays: 3 },
      { pincode: '411004', area: 'Model Colony, FC Road', feePaise: 5000, minOrderPaise: 40000, freeAbovePaise: 180000, etaMinutes: 120, preparationLeadDays: 3 },
      { pincode: '411014', area: 'Viman Nagar, Kharadi', feePaise: 7000, minOrderPaise: 50000, freeAbovePaise: 200000, etaMinutes: 150, preparationLeadDays: 3 },
      { pincode: '411038', area: 'Kothrud, Karve Nagar', feePaise: 7000, minOrderPaise: 50000, freeAbovePaise: 200000, etaMinutes: 150, preparationLeadDays: 3 },
      { pincode: '411045', area: 'Baner, Aundh', feePaise: 8000, minOrderPaise: 60000, freeAbovePaise: 220000, etaMinutes: 180, preparationLeadDays: 4 },
    ],
    coupons: [
      {
        code: 'BIRTHDAY15',
        label: 'Birthday treat',
        description: 'A reusable birthday offer. Each customer gets their own code.',
        type: 'PERCENT',
        value: 15,
        minOrderPaise: 50000,
        maxDiscountPaise: 20000,
        perCustomerLimit: 1,
        birthdayOnly: true,
        birthdayTemplate: true,
      },
      {
        code: 'SWEET10',
        label: 'A little sweetness',
        description: 'Ten percent off a quiet weekday order.',
        type: 'PERCENT',
        value: 10,
        minOrderPaise: 0,
        maxDiscountPaise: 15000,
        perCustomerLimit: 2,
      },
      {
        code: 'ATELIER200',
        label: 'Atelier welcome',
        description: 'A welcome credit on a celebration cake.',
        type: 'FIXED',
        value: 20000,
        minOrderPaise: 150000,
        perCustomerLimit: 1,
      },
    ],
    suppliers: [
      { name: 'Pune Bake Supply', phone: '9822011111', email: 'orders@punebakesupply.com', notes: 'Dry goods and chocolate. Delivers Tuesdays.' },
      { name: 'Dairy Lane', phone: '9822022222', notes: 'Butter, cream and eggs. Morning delivery.' },
    ],
    ingredients: [
      { name: 'Maida', category: 'Dry goods', unit: 'G', onHand: 5, reorderLevel: 2, costPerUnitPaise: 4000 },
      { name: 'Sugar', category: 'Dry goods', unit: 'G', onHand: 8, reorderLevel: 3, costPerUnitPaise: 4500 },
      { name: 'Cocoa powder', category: 'Dry goods', unit: 'G', onHand: 1, reorderLevel: 1.5, costPerUnitPaise: 80000 },
      { name: 'Butter', category: 'Dairy', unit: 'G', onHand: 2, reorderLevel: 1, costPerUnitPaise: 45000 },
      { name: 'Fresh cream', category: 'Dairy', unit: 'ML', onHand: 3, reorderLevel: 2, costPerUnitPaise: 30000 },
      { name: 'Dark chocolate', category: 'Chocolate', unit: 'G', onHand: 4, reorderLevel: 2, costPerUnitPaise: 70000 },
      { name: 'Eggs', category: 'Dairy', unit: 'PIECE', onHand: 24, reorderLevel: 12, costPerUnitPaise: 800 },
      { name: 'Vanilla essence', category: 'Flavouring', unit: 'ML', onHand: 0.25, reorderLevel: 0.1, costPerUnitPaise: 80000 },
      { name: 'Icing sugar', category: 'Dry goods', unit: 'G', onHand: 3, reorderLevel: 1, costPerUnitPaise: 5000 },
      { name: 'Strawberries', category: 'Produce', unit: 'G', onHand: 0.8, reorderLevel: 0.5, costPerUnitPaise: 25000, expiresInDays: 3 },
    ],
    recipes: [
      {
        product: 'chocolate-truffle',
        notes: 'Base recipe for the classic 1 kg truffle.',
        items: [
          { ingredient: 'Maida', quantity: 0.2 },
          { ingredient: 'Sugar', quantity: 0.15 },
          { ingredient: 'Cocoa powder', quantity: 0.1 },
          { ingredient: 'Butter', quantity: 0.15 },
          { ingredient: 'Fresh cream', quantity: 0.2 },
          { ingredient: 'Dark chocolate', quantity: 0.25 },
          { ingredient: 'Eggs', quantity: 2 },
          { ingredient: 'Vanilla essence', quantity: 0.01 },
        ],
      },
      {
        product: 'black-forest',
        notes: 'Base recipe for the cherry and cream black forest.',
        items: [
          { ingredient: 'Maida', quantity: 0.2 },
          { ingredient: 'Sugar', quantity: 0.2 },
          { ingredient: 'Cocoa powder', quantity: 0.08 },
          { ingredient: 'Butter', quantity: 0.15 },
          { ingredient: 'Fresh cream', quantity: 0.3 },
          { ingredient: 'Dark chocolate', quantity: 0.1 },
          { ingredient: 'Eggs', quantity: 3 },
        ],
      },
      {
        product: 'strawberry-dream',
        notes: 'Seasonal berries, so the recipe tracks produce stock.',
        items: [
          { ingredient: 'Maida', quantity: 0.2 },
          { ingredient: 'Sugar', quantity: 0.15 },
          { ingredient: 'Butter', quantity: 0.15 },
          { ingredient: 'Fresh cream', quantity: 0.2 },
          { ingredient: 'Eggs', quantity: 2 },
          { ingredient: 'Strawberries', quantity: 0.4 },
        ],
      },
    ],
    expenses: [
      { category: 'rent', amountPaise: 1800000, vendor: 'Studio landlord', note: 'Monthly studio rent' },
      { category: 'electricity-gas', amountPaise: 450000, vendor: 'MSEDCL', note: 'Oven and refrigeration' },
      { category: 'packaging', amountPaise: 220000, vendor: 'Pune Bake Supply', note: 'Boxes, ribbons and cake boards' },
      { category: 'marketing', amountPaise: 150000, vendor: 'Instagram ads', note: 'Festive campaign boost' },
    ],
  },
  {
    slug: 'sweet-layers',
    name: 'Sweet Layers',
    status: 'ACTIVE',
    phone: '+91 90000 11223',
    email: 'hello@sweetlayers.com',
    description: 'Layer cakes and small-batch bakes from a home studio in Pune.',
    whatsapp: '+91 98765 43211',
    address: '12 Rose Villa, Aundh Road, Pune 411007',
    mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Aundh+Pune',
    pickupLocation: 'Aundh home studio',
    pickupInstructions:
      'Pickup is from the Aundh home studio. Please message on WhatsApp when you arrive and we will bring the cake out.',
    socialLinks: { instagram: 'https://www.instagram.com/sweetlayers' },
    checkoutMode: 'BOTH',
    minimumOrderPaise: 50000,
    workingDays: [0, 2, 3, 4, 5, 6],
    openingMinute: 600,
    closingMinute: 1140,
    cancellationHours: 24,
    cancellationPolicy: 'Cancellations are accepted up to 24 hours before pickup.',
    customCakeRequestsEnabled: true,
    timezone: 'Asia/Kolkata',
    currency: 'INR',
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
    deliveryZones: [
      { pincode: '411001', area: 'Koregaon Park, Camp', feePaise: 5000, minOrderPaise: 40000, freeAbovePaise: 180000, etaMinutes: 90, preparationLeadDays: 2 },
      { pincode: '411004', area: 'Model Colony, FC Road', feePaise: 6000, minOrderPaise: 50000, freeAbovePaise: 200000, etaMinutes: 120, preparationLeadDays: 2 },
      { pincode: '411045', area: 'Baner, Aundh', feePaise: 8000, minOrderPaise: 60000, freeAbovePaise: 220000, etaMinutes: 150, preparationLeadDays: 3 },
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
    preparationHours: product.preparationHours ?? product.preparationDays * 24,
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

async function ensureProductPairings(shopId, products = []) {
  const saved = await prisma.product.findMany({
    where: { shopId },
    select: { id: true, slug: true },
  })
  const bySlug = new Map(saved.map((product) => [product.slug, product.id]))
  for (const product of products) {
    if (!product.pairsWith?.length) continue
    const productId = bySlug.get(product.slug)
    if (!productId) continue
    await prisma.productPairing.deleteMany({ where: { productId } })
    const data = product.pairsWith
      .map((slug, position) => {
        const pairedProductId = bySlug.get(slug)
        if (!pairedProductId || pairedProductId === productId) return null
        return { shopId, productId, pairedProductId, position }
      })
      .filter(Boolean)
    if (data.length) await prisma.productPairing.createMany({ data })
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

async function ensureDemoInvoice({
  shop,
  subscription,
  plan,
  number,
  issuedAt,
  periodStart,
  periodEnd,
  dueDate,
  paid,
  notes,
  actorUserId,
}) {
  const existing = await prisma.subscriptionInvoice.findUnique({ where: { number } })
  if (existing) return existing

  const totalPaise = plan.priceMonthlyPaise

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.subscriptionInvoice.create({
      data: {
        number,
        shopId: shop.id,
        subscriptionId: subscription.id,
        planId: plan.id,
        planCode: plan.code,
        planName: plan.name,
        billingCycle: 'MONTHLY',
        periodStart,
        periodEnd,
        issuedAt,
        dueDate,
        subtotalPaise: totalPaise,
        totalPaise,
        paidPaise: paid ? totalPaise : 0,
        status: paid ? 'PAID' : 'OPEN',
        notes,
        createdByUserId: actorUserId,
      },
    })

    if (paid) {
      await tx.invoicePayment.create({
        data: {
          invoiceId: invoice.id,
          amountPaise: totalPaise,
          method: 'BANK_TRANSFER',
          status: 'VERIFIED',
          reference: `SEED-${number}`,
          note: 'Seeded renewal payment.',
          recordedByUserId: actorUserId,
          verifiedByUserId: actorUserId,
          verifiedAt: issuedAt,
        },
      })
    }

    return invoice
  })
}

async function ensureImportedCommission({ shopId, orderCode, basePaise, rateBps, earnedAt }) {
  const existing = await prisma.commissionEntry.findFirst({
    where: { shopId, orderCode, type: 'CHARGE' },
  })
  if (existing) return existing

  return prisma.commissionEntry.create({
    data: {
      shopId,
      orderId: null,
      orderCode,
      type: 'CHARGE',
      status: 'PENDING',
      basePaise,
      rateBps,
      amountPaise: Math.round((basePaise * rateBps) / 10_000),
      earnedAt,
      note: 'Imported opening commission balance.',
    },
  })
}

function toBase(unit, quantity) {
  return Math.round(Number(quantity || 0) * (unit === 'PIECE' ? 1 : 1000))
}

async function ensureSupplier(shopId, supplier) {
  const existing = await prisma.supplier.findUnique({
    where: { shopId_name: { shopId, name: supplier.name } },
  })
  if (existing) return existing

  return prisma.supplier.create({
    data: {
      shopId,
      name: supplier.name,
      phone: supplier.phone ?? null,
      email: supplier.email ?? null,
      notes: supplier.notes ?? null,
    },
  })
}

async function ensureIngredient(shopId, ingredient, supplierId) {
  const slug = makeShopSlug(ingredient.name)
  const existing = await prisma.ingredient.findUnique({
    where: { shopId_slug: { shopId, slug } },
  })
  if (existing) return existing

  const openingBase = toBase(ingredient.unit, ingredient.onHand)
  const totalCostPaise = Math.round(
    (openingBase * ingredient.costPerUnitPaise) / (ingredient.unit === 'PIECE' ? 1 : 1000),
  )
  const expiresAt = ingredient.expiresInDays
    ? new Date(Date.now() + ingredient.expiresInDays * 24 * 60 * 60 * 1000)
    : null

  const created = await prisma.ingredient.create({
    data: {
      shopId,
      name: ingredient.name,
      slug,
      category: ingredient.category,
      unit: ingredient.unit,
      onHand: openingBase,
      reorderLevel: toBase(ingredient.unit, ingredient.reorderLevel),
      costPerUnitPaise: ingredient.costPerUnitPaise,
    },
  })

  if (openingBase > 0) {
    const batch = await prisma.stockBatch.create({
      data: {
        shopId,
        ingredientId: created.id,
        supplierId: supplierId ?? null,
        quantityReceived: openingBase,
        quantityRemaining: openingBase,
        totalCostPaise,
        expiresAt,
        note: 'Opening stock',
      },
    })

    await prisma.stockMovement.create({
      data: {
        shopId,
        ingredientId: created.id,
        batchId: batch.id,
        supplierId: supplierId ?? null,
        type: 'ADJUSTMENT',
        quantity: openingBase,
        valuePaise: totalCostPaise,
        reason: 'Opening stock',
        expiresAt,
      },
    })
  }

  return created
}

async function ensureRecipe(shopId, recipe) {
  const product = await prisma.product.findUnique({
    where: { shopId_slug: { shopId, slug: recipe.product } },
  })
  if (!product) return

  const existing = await prisma.recipe.findFirst({
    where: { shopId, productId: product.id },
  })
  if (existing) return

  const ingredients = await prisma.ingredient.findMany({ where: { shopId } })
  const bySlug = new Map(ingredients.map((ingredient) => [ingredient.slug, ingredient]))
  const items = []

  for (const item of recipe.items) {
    const ingredient = bySlug.get(makeShopSlug(item.ingredient))
    if (!ingredient) continue
    items.push({
      ingredientId: ingredient.id,
      quantity: toBase(ingredient.unit, item.quantity),
    })
  }

  if (items.length === 0) return

  await prisma.recipe.create({
    data: {
      shopId,
      productId: product.id,
      version: 1,
      isActive: true,
      notes: recipe.notes ?? null,
      items: { create: items },
    },
  })
}

async function ensureExpenses(shopId, expenses = []) {
  if (expenses.length === 0) return
  const categories = await ensureExpenseCategories(shopId, prisma)
  const bySlug = new Map(categories.map((category) => [category.slug, category]))
  const spentOn = new Date(`${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`)

  for (const expense of expenses) {
    const category = bySlug.get(expense.category)
    if (!category) continue
    const existing = await prisma.expense.findFirst({
      where: {
        shopId,
        categoryId: category.id,
        amountPaise: expense.amountPaise,
        spentOn,
      },
    })
    if (existing) continue

    await prisma.expense.create({
      data: {
        shopId,
        categoryId: category.id,
        amountPaise: expense.amountPaise,
        spentOn,
        vendor: expense.vendor ?? null,
        note: expense.note ?? null,
      },
    })
  }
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
      platformRole: 'OWNER',
      isActive: true,
    },
    create: {
      name: 'Platform Admin',
      email: 'admin@cakeatelier.test',
      passwordHash: await hashPassword('Platform@12345'),
      isPlatformAdmin: true,
      platformRole: 'OWNER',
    },
  })

  await prisma.user.upsert({
    where: { email: 'support@cakeatelier.test' },
    update: {
      name: 'Platform Support',
      passwordHash: await hashPassword('Platform@12345'),
      isPlatformAdmin: true,
      platformRole: 'SUPPORT',
      isActive: true,
    },
    create: {
      name: 'Platform Support',
      email: 'support@cakeatelier.test',
      passwordHash: await hashPassword('Platform@12345'),
      isPlatformAdmin: true,
      platformRole: 'SUPPORT',
    },
  })

  for (const spec of shops) {
    const shop = await prisma.shop.upsert({
      where: { slug: spec.slug },
      update: {
        name: spec.name,
        status: spec.status,
        subdomain: spec.slug,
        description: spec.description,
        phone: spec.phone,
        whatsapp: spec.whatsapp,
        email: spec.email,
        address: spec.address,
        mapsUrl: spec.mapsUrl,
        pickupLocation: spec.pickupLocation,
        pickupInstructions: spec.pickupInstructions,
        socialLinks: spec.socialLinks,
        checkoutMode: spec.checkoutMode,
        minimumOrderPaise: spec.minimumOrderPaise,
        workingDays: spec.workingDays,
        openingMinute: spec.openingMinute,
        closingMinute: spec.closingMinute,
        cancellationHours: spec.cancellationHours,
        cancellationPolicy: spec.cancellationPolicy,
        customCakeRequestsEnabled: spec.customCakeRequestsEnabled,
        timezone: spec.timezone,
        currency: spec.currency,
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
        subdomain: spec.slug,
        description: spec.description,
        phone: spec.phone,
        whatsapp: spec.whatsapp,
        email: spec.email,
        address: spec.address,
        mapsUrl: spec.mapsUrl,
        pickupLocation: spec.pickupLocation,
        pickupInstructions: spec.pickupInstructions,
        socialLinks: spec.socialLinks,
        checkoutMode: spec.checkoutMode,
        minimumOrderPaise: spec.minimumOrderPaise,
        workingDays: spec.workingDays,
        openingMinute: spec.openingMinute,
        closingMinute: spec.closingMinute,
        cancellationHours: spec.cancellationHours,
        cancellationPolicy: spec.cancellationPolicy,
        customCakeRequestsEnabled: spec.customCakeRequestsEnabled,
        timezone: spec.timezone,
        currency: spec.currency,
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

    const subscription = await ensureSubscription(
      shop.id,
      planByCode.get(spec.planCode).id,
    )

    const now = Date.now()
    const day = 24 * 60 * 60 * 1000
    const plan = planByCode.get(spec.planCode)
    await ensureDemoInvoice({
      shop,
      subscription,
      plan,
      number: `INV-DEMO-${shop.slug.toUpperCase()}-01`,
      issuedAt: new Date(now - 40 * day),
      periodStart: new Date(now - 70 * day),
      periodEnd: new Date(now - 40 * day),
      dueDate: new Date(now - 33 * day),
      paid: true,
      notes: 'Previous subscription period, settled by bank transfer.',
      actorUserId: platformAdmin.id,
    })
    await ensureDemoInvoice({
      shop,
      subscription,
      plan,
      number: `INV-DEMO-${shop.slug.toUpperCase()}-02`,
      issuedAt: new Date(now - 10 * day),
      periodStart: new Date(now - 40 * day),
      periodEnd: new Date(now - 10 * day),
      dueDate: new Date(now - 3 * day),
      paid: false,
      notes: 'Current subscription period awaiting payment.',
      actorUserId: platformAdmin.id,
    })

    if (shop.slug === 'the-cake-atelier') {
      await ensureImportedCommission({
        shopId: shop.id,
        orderCode: 'IMPORT-ATL-0001',
        basePaise: 240000,
        rateBps: 300,
        earnedAt: new Date(now - 22 * day),
      })
      await ensureImportedCommission({
        shopId: shop.id,
        orderCode: 'IMPORT-ATL-0002',
        basePaise: 185000,
        rateBps: 300,
        earnedAt: new Date(now - 8 * day),
      })
    }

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
    await ensureProductPairings(shop.id, spec.products)

    for (const window of spec.pickupWindows) {
      await prisma.pickupWindow.upsert({
        where: { shopId_label: { shopId: shop.id, label: window.label } },
        update: window,
        create: { ...window, shopId: shop.id },
      })
    }

    for (const zone of spec.deliveryZones ?? []) {
      await prisma.deliveryZone.upsert({
        where: { shopId_pincode: { shopId: shop.id, pincode: zone.pincode } },
        update: zone,
        create: { ...zone, shopId: shop.id },
      })
    }

    for (const coupon of spec.coupons) {
      await prisma.coupon.upsert({
        where: { shopId_code: { shopId: shop.id, code: coupon.code } },
        update: { ...coupon, isActive: true },
        create: { ...coupon, shopId: shop.id },
      })
    }

    const supplierByKey = new Map()
    for (const supplier of spec.suppliers ?? []) {
      const saved = await ensureSupplier(shop.id, supplier)
      supplierByKey.set(saved.name, saved.id)
    }

    for (const ingredient of spec.ingredients ?? []) {
      const supplierId =
        ingredient.unit === 'PIECE' || ingredient.category === 'Dairy'
          ? supplierByKey.get('Dairy Lane')
          : supplierByKey.get('Pune Bake Supply')
      await ensureIngredient(shop.id, ingredient, supplierId)
    }

    for (const recipe of spec.recipes ?? []) {
      await ensureRecipe(shop.id, recipe)
    }

    await ensureExpenses(shop.id, spec.expenses ?? [])

    if (spec.customer) {
      await ensureDemoCustomer(shop, spec.customer)
    }

    if (spec.birthdayCustomers?.length) {
      await ensureBirthdayCustomers(shop, spec.birthdayCustomers)
    }
  }

}

function birthdayFromOffset(offsetDays) {
  const today = new Date()
  today.setUTCDate(today.getUTCDate() + offsetDays)
  return new Date(Date.UTC(1992, today.getUTCMonth(), today.getUTCDate()))
}

async function ensureBirthdayCustomers(shop, customers) {
  for (const spec of customers) {
    const profile = await prisma.customerProfile.upsert({
      where: { shopId_phone: { shopId: shop.id, phone: spec.phone } },
      update: {
        name: spec.name,
        email: spec.email,
        birthday: birthdayFromOffset(spec.offsetDays),
        marketingConsent: Boolean(spec.marketing),
        birthdayConsent: Boolean(spec.birthday),
        deletionRequestedAt: null,
      },
      create: {
        shopId: shop.id,
        name: spec.name,
        phone: spec.phone,
        email: spec.email,
        birthday: birthdayFromOffset(spec.offsetDays),
        marketingConsent: Boolean(spec.marketing),
        birthdayConsent: Boolean(spec.birthday),
      },
    })

    const existingConsents = await prisma.customerConsent.count({
      where: { customerId: profile.id },
    })
    if (existingConsents === 0) {
      await recordRegistrationConsents(prisma, {
        shopId: shop.id,
        customerId: profile.id,
        consents: {
          marketing: Boolean(spec.marketing),
          birthday: Boolean(spec.birthday),
          push: false,
        },
      })
    }
  }
}

async function ensureDemoCustomer(shop, spec) {
  const passwordHash = await hashPassword(spec.password)
  const user = await prisma.user.upsert({
    where: { email: spec.email },
    update: { name: spec.name, passwordHash, isActive: true, phone: spec.phone },
    create: { name: spec.name, email: spec.email, phone: spec.phone, passwordHash },
  })

  const profile = await prisma.customerProfile.upsert({
    where: { shopId_phone: { shopId: shop.id, phone: spec.phone } },
    update: {
      userId: user.id,
      name: spec.name,
      email: spec.email,
      birthday: spec.birthday,
      referralCode: spec.referralCode,
      deletionRequestedAt: null,
    },
    create: {
      shopId: shop.id,
      userId: user.id,
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      birthday: spec.birthday,
      referralCode: spec.referralCode,
    },
  })

  const existingConsents = await prisma.customerConsent.count({ where: { customerId: profile.id } })
  if (existingConsents === 0) {
    await recordRegistrationConsents(prisma, {
      shopId: shop.id,
      customerId: profile.id,
      consents: { marketing: true, birthday: true, push: false },
    })
  }

  const account = await ensureLoyaltyAccount(prisma, shop.id, profile.id)
  if (account.balance === 0 && account.lifetimeEarned === 0) {
    const config = loyaltyConfig(shop)
    await applyLoyaltyMovement(prisma, {
      shop,
      customerId: profile.id,
      points: config.signupPoints,
      reason: 'Welcome to the studio',
      referenceKey: 'signup',
    })
  }

  const existingAddress = await prisma.customerAddress.findFirst({
    where: { customerId: profile.id, label: spec.address.label },
  })
  if (!existingAddress) {
    await prisma.customerAddress.create({
      data: {
        shopId: shop.id,
        customerId: profile.id,
        isDefault: true,
        recipient: spec.name,
        phone: spec.phone,
        ...spec.address,
      },
    })
  }
}

main()
  .catch(() => {
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
