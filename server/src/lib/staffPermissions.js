/**
 * The single catalogue of studio permissions and the default grants for each
 * role. Validation, the staff console and every `shopMember()` guard read from
 * here, so a permission can never exist in the UI but not the API (or the other
 * way around).
 */

export const STAFF_ROLES = [
  'OWNER',
  'MANAGER',
  'ORDER_MANAGER',
  'BAKER',
  'INVENTORY_MANAGER',
  'MARKETING',
]

export const ROLE_LABELS = {
  OWNER: 'Owner',
  MANAGER: 'Manager',
  ORDER_MANAGER: 'Order manager',
  BAKER: 'Baker',
  INVENTORY_MANAGER: 'Inventory manager',
  MARKETING: 'Marketing staff',
}

export const ROLE_DESCRIPTIONS = {
  OWNER: 'Full bakery management, including billing, settings and the team.',
  MANAGER: 'Runs the day: orders, customers, delivery and reports.',
  ORDER_MANAGER: 'Confirms orders and verifies payments.',
  BAKER: 'Sees the kitchen board and moves production forward.',
  INVENTORY_MANAGER: 'Ingredients, stock, suppliers and recipes.',
  MARKETING: 'Coupons, customers and birthday campaigns.',
}

export const PERMISSION_GROUPS = [
  {
    key: 'orders',
    label: 'Orders',
    permissions: [
      { key: 'orders.view', label: 'View orders' },
      { key: 'orders.create', label: 'Take orders' },
      { key: 'orders.update_status', label: 'Advance order status' },
    ],
  },
  {
    key: 'payments',
    label: 'Payments',
    permissions: [
      { key: 'payments.view', label: 'View payments' },
      { key: 'payments.verify', label: 'Verify or reject payments' },
    ],
  },
  {
    key: 'kitchen',
    label: 'Kitchen',
    permissions: [
      { key: 'kitchen.view', label: 'View the production board' },
      { key: 'kitchen.update', label: 'Move tickets through production' },
    ],
  },
  {
    key: 'catalog',
    label: 'Catalogue',
    permissions: [
      { key: 'products.view', label: 'View products' },
      { key: 'products.create', label: 'Create products' },
      { key: 'products.update', label: 'Edit products' },
      { key: 'products.delete', label: 'Delete products and categories' },
    ],
  },
  {
    key: 'customers',
    label: 'Customers',
    permissions: [
      { key: 'customers.view', label: 'View customers' },
      { key: 'customers.manage', label: 'Manage customers, notes and consent' },
    ],
  },
  {
    key: 'messages',
    label: 'Studio inbox',
    permissions: [
      { key: 'messages.view', label: 'Read storefront notes' },
      { key: 'messages.manage', label: 'Triage and annotate notes' },
    ],
  },
  {
    key: 'custom_cakes',
    label: 'Custom cakes',
    permissions: [
      { key: 'custom_cakes.view', label: 'View custom cake requests' },
      { key: 'custom_cakes.quote', label: 'Quote and convert requests' },
    ],
  },
  {
    key: 'pickup',
    label: 'Pickup',
    permissions: [
      { key: 'pickup.view', label: 'View pickup windows, capacity and the booking calendar' },
      { key: 'pickup.manage', label: 'Edit windows, dates, blocked days and hold policy' },
    ],
  },
  {
    key: 'delivery',
    label: 'Delivery',
    permissions: [
      { key: 'delivery.view', label: 'View delivery zones and dates' },
      { key: 'delivery.manage', label: 'Edit zones and delivery settings' },
    ],
  },
  {
    key: 'inventory',
    label: 'Inventory',
    permissions: [
      { key: 'inventory.view', label: 'View stock' },
      { key: 'inventory.manage', label: 'Purchases, wastage and adjustments' },
    ],
  },
  {
    key: 'recipes',
    label: 'Recipes',
    permissions: [
      { key: 'recipes.view', label: 'View recipes and costs' },
      { key: 'recipes.manage', label: 'Edit recipes' },
    ],
  },
  {
    key: 'expenses',
    label: 'Expenses',
    permissions: [
      { key: 'expenses.view', label: 'View expenses and profit' },
      { key: 'expenses.manage', label: 'Record expenses' },
    ],
  },
  {
    key: 'coupons',
    label: 'Coupons',
    permissions: [
      { key: 'coupons.view', label: 'View coupons' },
      { key: 'coupons.manage', label: 'Create and edit coupons' },
    ],
  },
  {
    key: 'birthdays',
    label: 'Birthdays',
    permissions: [
      { key: 'birthdays.view', label: 'View birthday campaigns' },
      { key: 'birthdays.manage', label: 'Prepare and send birthday offers' },
    ],
  },
  {
    key: 'notifications',
    label: 'Notifications',
    permissions: [
      { key: 'notifications.view', label: 'Read studio notifications' },
      { key: 'notifications.manage', label: 'Send offers and manage notification settings' },
    ],
  },
  {
    key: 'reports',
    label: 'Reports',
    permissions: [{ key: 'reports.view', label: 'View reports and performance' }],
  },
  {
    key: 'settings',
    label: 'Bakery settings',
    permissions: [{ key: 'settings.manage', label: 'Edit bakery settings' }],
  },
  {
    key: 'team',
    label: 'Team',
    permissions: [
      { key: 'staff.view', label: 'View the team' },
      { key: 'staff.manage', label: 'Add, edit and deactivate staff' },
    ],
  },
]

export const ALL_PERMISSIONS = PERMISSION_GROUPS.flatMap((group) =>
  group.permissions.map((permission) => permission.key),
)

/** Older memberships may hold the pre-Phase-05 name for the settings grant. */
export const PERMISSION_ALIASES = {
  'shop.manage': 'settings.manage',
}

export function canonicalPermission(key) {
  const normalized = String(key ?? '').trim()
  return PERMISSION_ALIASES[normalized] ?? normalized
}

export const ROLE_DEFAULTS = {
  OWNER: ['*'],
  MANAGER: [
    'orders.view',
    'orders.create',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'products.view',
    'products.create',
    'products.update',
    'products.delete',
    'customers.view',
    'customers.manage',
    'messages.view',
    'messages.manage',
    'custom_cakes.view',
    'custom_cakes.quote',
    'pickup.view',
    'pickup.manage',
    'delivery.view',
    'delivery.manage',
    'inventory.view',
    'recipes.view',
    'expenses.view',
    'coupons.view',
    'coupons.manage',
    'birthdays.view',
    'birthdays.manage',
    'notifications.view',
    'notifications.manage',
    'reports.view',
    'staff.view',
  ],
  ORDER_MANAGER: [
    'orders.view',
    'orders.create',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'customers.view',
    'messages.view',
    'messages.manage',
    'pickup.view',
    'delivery.view',
    'notifications.view',
  ],
  BAKER: ['orders.view', 'kitchen.view', 'kitchen.update', 'pickup.view', 'inventory.view'],
  INVENTORY_MANAGER: [
    'inventory.view',
    'inventory.manage',
    'recipes.view',
    'recipes.manage',
    'kitchen.view',
  ],
  MARKETING: [
    'customers.view',
    'messages.view',
    'coupons.view',
    'coupons.manage',
    'birthdays.view',
    'birthdays.manage',
    'notifications.view',
    'notifications.manage',
    'reports.view',
  ],
}

export function isValidRole(role) {
  return STAFF_ROLES.includes(role)
}

/** Extras are stored on the membership; role grants are applied at read time. */
export function effectivePermissionSet(role, extras = []) {
  const roleGrants = ROLE_DEFAULTS[role] ?? []
  const extraGrants = (Array.isArray(extras) ? extras : []).map(canonicalPermission)
  return new Set([...roleGrants, ...extraGrants])
}

export function normalizePermissionList(input) {
  if (input == null) return { permissions: [], unknown: [] }
  const list = Array.isArray(input) ? input : []
  const known = new Set(ALL_PERMISSIONS)
  const permissions = []
  const unknown = []

  for (const value of list) {
    const key = canonicalPermission(value)
    if (!key) continue
    if (!known.has(key)) {
      unknown.push(key)
      continue
    }
    if (!permissions.includes(key)) permissions.push(key)
  }

  return { permissions, unknown }
}

/** What the console needs to render role pickers and permission toggles. */
export function staffCatalog() {
  return {
    roles: STAFF_ROLES.map((role) => ({
      role,
      label: ROLE_LABELS[role],
      description: ROLE_DESCRIPTIONS[role],
      permissions: ROLE_DEFAULTS[role],
    })),
    groups: PERMISSION_GROUPS,
  }
}
