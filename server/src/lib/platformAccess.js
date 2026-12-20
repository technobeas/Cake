export const PLATFORM_ROLES = ['OWNER', 'ADMIN', 'SUPPORT']

/**
 * OWNER and ADMIN can change shops. SUPPORT can inspect shops, domains and
 * activity logs so customer support can diagnose a bakery without mutating it.
 */
export function platformCanManage(role) {
  return role === 'OWNER' || role === 'ADMIN'
}

export function effectivePlatformRole(user) {
  if (!user?.isPlatformAdmin) return null
  return PLATFORM_ROLES.includes(user.platformRole) ? user.platformRole : 'SUPPORT'
}
