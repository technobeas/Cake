const rolePermissions = {
  OWNER: ['*'],
  MANAGER: [
    'orders.view',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'products.view',
    'products.create',
    'products.update',
    'customers.view',
    'customers.manage',
    'custom_cakes.view',
    'custom_cakes.quote',
    'reports.view',
  ],
  ORDER_MANAGER: [
    'orders.view',
    'orders.update_status',
    'payments.view',
    'payments.verify',
    'customers.view',
  ],
  BAKER: ['orders.view', 'kitchen.view', 'kitchen.update'],
  INVENTORY_MANAGER: ['inventory.view', 'inventory.manage'],
  MARKETING: ['customers.view', 'coupons.manage', 'reports.view'],
}

export function effectivePermissions(membership) {
  const role = rolePermissions[membership?.role] ?? []
  const extras = Array.isArray(membership?.permissions) ? membership.permissions : []
  return new Set([...role, ...extras])
}

export function hasPermission(membership, permission) {
  if (!membership?.isActive) return false
  const permissions = effectivePermissions(membership)
  return permissions.has('*') || permissions.has(permission)
}
