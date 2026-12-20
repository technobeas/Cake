/**
 * One canonical catalogue for plan features and limits. The platform plan
 * editor, API validation and the bakery admin all read from here so a new
 * entitlement only has to be declared once.
 */
export const FEATURES = [
  {
    key: 'online_orders',
    label: 'Online orders',
    description: 'Accept checkout and place orders through the storefront.',
    group: 'Storefront',
  },
  {
    key: 'manual_upi_payments',
    label: 'Manual UPI payments',
    description: 'Collect UPI payments with manual proof verification.',
    group: 'Storefront',
  },
  {
    key: 'pickup_scheduling',
    label: 'Pickup scheduling',
    description: 'Offer pickup dates and capacities on the storefront.',
    group: 'Storefront',
  },
  {
    key: 'coupons',
    label: 'Coupons',
    description: 'Create discount codes and apply them at checkout.',
    group: 'Marketing',
  },
  {
    key: 'custom_cake_requests',
    label: 'Custom cake requests',
    description: 'Take bespoke cake briefs, quotations and conversions.',
    group: 'Studio',
  },
  {
    key: 'loyalty',
    label: 'Loyalty programme',
    description: 'Award points, redeem them and run referrals.',
    group: 'Marketing',
  },
  {
    key: 'inventory',
    label: 'Ingredient inventory',
    description: 'Track ingredients, suppliers, batches and stock movements.',
    group: 'Operations',
  },
  {
    key: 'reports',
    label: 'Reports',
    description: 'Sales, product and customer reporting.',
    group: 'Insights',
  },
  {
    key: 'advanced_reports',
    label: 'Advanced reports',
    description: 'Profitability, cohort and export-ready reporting.',
    group: 'Insights',
  },
  {
    key: 'custom_domain',
    label: 'Custom domain',
    description: 'Serve the storefront from the bakery’s own domain.',
    group: 'Platform',
  },
  {
    key: 'delivery',
    label: 'Local delivery',
    description: 'Offer delivery zones, fees and delivery scheduling.',
    group: 'Operations',
  },
  {
    key: 'kitchen_board',
    label: 'Kitchen board',
    description: 'Production tickets, ingredient checks and kitchen handoff sheets.',
    group: 'Operations',
  },
  {
    key: 'contact_inbox',
    label: 'Contact inbox',
    description: 'Receive and reply to storefront contact messages.',
    group: 'Studio',
  },
  {
    key: 'storefront_content',
    label: 'Storefront content editor',
    description: 'Publish home, story, gallery, contact, FAQ and feedback content.',
    group: 'Storefront',
  },
  {
    key: 'push_notifications',
    label: 'Browser push notifications',
    description: 'Send browser pop-ups for customer and studio notifications.',
    group: 'Marketing',
  },
  {
    key: 'priority_support',
    label: 'Priority support',
    description: 'Jump the support queue for platform help.',
    group: 'Support',
  },
]

export const LIMITS = [
  {
    key: 'products',
    label: 'Catalogue products',
    description: 'Active and archived products that can exist for the bakery.',
    unit: 'products',
    defaultValue: 25,
    max: 100_000,
  },
  {
    key: 'staff',
    label: 'Staff accounts',
    description: 'Team members with access to the studio desk.',
    unit: 'accounts',
    defaultValue: 2,
    max: 500,
  },
  {
    key: 'monthly_orders',
    label: 'Orders per month',
    description: 'New storefront orders accepted in a calendar month.',
    unit: 'orders',
    defaultValue: 150,
    max: 1_000_000,
  },
  {
    key: 'storage_mb',
    label: 'Reference image storage',
    description: 'Disk used by custom cake reference images.',
    unit: 'MB',
    defaultValue: 250,
    max: 1_000_000,
  },
]

export const FEATURE_KEYS = FEATURES.map((feature) => feature.key)
export const LIMIT_KEYS = LIMITS.map((limit) => limit.key)

export function featureDefinition(key) {
  return FEATURES.find((feature) => feature.key === key) ?? null
}

export function limitDefinition(key) {
  return LIMITS.find((limit) => limit.key === key) ?? null
}

export function defaultFeatures() {
  return Object.fromEntries(FEATURE_KEYS.map((key) => [key, false]))
}

export function defaultLimits() {
  return Object.fromEntries(LIMITS.map((limit) => [limit.key, limit.defaultValue]))
}

export function zeroLimits() {
  return Object.fromEntries(LIMIT_KEYS.map((key) => [key, 0]))
}

/**
 * Known keys only, coerced to booleans. Unknown keys are dropped here and
 * rejected before saving, so stored plan JSON stays predictable.
 */
export function resolveFeatures(input) {
  const resolved = defaultFeatures()
  if (!input || typeof input !== 'object') return resolved
  for (const key of FEATURE_KEYS) {
    if (key in input) resolved[key] = Boolean(input[key])
  }
  return resolved
}

export function resolveLimits(input) {
  const resolved = defaultLimits()
  if (!input || typeof input !== 'object') return resolved
  for (const definition of LIMITS) {
    const value = input[definition.key]
    if (value === undefined || value === null || value === '') continue
    const number = Number(value)
    if (!Number.isFinite(number)) continue
    resolved[definition.key] = Math.max(-1, Math.min(definition.max, Math.trunc(number)))
  }
  return resolved
}

/** Only the keys the caller supplied, for partial plan edits. */
export function pickFeatures(input) {
  const picked = {}
  if (!input || typeof input !== 'object') return picked
  for (const key of FEATURE_KEYS) {
    if (key in input) picked[key] = Boolean(input[key])
  }
  return picked
}

export function pickLimits(input) {
  const picked = {}
  if (!input || typeof input !== 'object') return picked
  for (const definition of LIMITS) {
    const value = input[definition.key]
    if (value === undefined || value === null || value === '') continue
    const number = Number(value)
    if (!Number.isFinite(number)) continue
    picked[definition.key] = Math.max(-1, Math.min(definition.max, Math.trunc(number)))
  }
  return picked
}

export function unknownFeatureKeys(input) {
  if (!input || typeof input !== 'object') return []
  return Object.keys(input).filter((key) => !FEATURE_KEYS.includes(key))
}

export function unknownLimitKeys(input) {
  if (!input || typeof input !== 'object') return []
  return Object.keys(input).filter((key) => !LIMIT_KEYS.includes(key))
}

export function entitlementCatalog() {
  return { features: FEATURES, limits: LIMITS }
}
