import { ROLE_DEFAULTS, canonicalPermission } from './staffPermissions.js'

/**
 * Role grants come from the staff permission catalogue so the API guard, the
 * staff console and the seed data can never drift apart. Membership rows may add
 * individual extra permissions on top of their role.
 */
const rolePermissions = ROLE_DEFAULTS

export function effectivePermissions(membership) {
  const role = rolePermissions[membership?.role] ?? []
  const extras = Array.isArray(membership?.permissions)
    ? membership.permissions.map(canonicalPermission)
    : []
  return new Set([...role, ...extras])
}

export function hasPermission(membership, permission) {
  if (!membership?.isActive) return false
  const permissions = effectivePermissions(membership)
  return permissions.has('*') || permissions.has(permission)
}
