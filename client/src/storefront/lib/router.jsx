import { forwardRef } from 'react'
import {
  Link as RouterLink,
  NavLink as RouterNavLink,
  Navigate as RouterNavigate,
  useNavigate as useRouterNavigate,
} from 'react-router-dom'
import { storefrontPath } from '../../lib/tenant'

export { Outlet, useLocation, useParams, useSearchParams } from 'react-router-dom'
export * from 'react-router-dom'

function withTenant(to) {
  if (typeof to === 'string') return storefrontPath(to)
  if (to && typeof to === 'object' && typeof to.pathname === 'string') {
    return { ...to, pathname: storefrontPath(to.pathname) }
  }
  return to
}

export const Link = forwardRef(function Link({ to, ...props }, ref) {
  return <RouterLink ref={ref} to={withTenant(to)} {...props} />
})

export const NavLink = forwardRef(function NavLink({ to, ...props }, ref) {
  return <RouterNavLink ref={ref} to={withTenant(to)} {...props} />
})

export const Navigate = forwardRef(function Navigate({ to, ...props }, ref) {
  return <RouterNavigate ref={ref} to={withTenant(to)} {...props} />
})

export function useNavigate() {
  const navigate = useRouterNavigate()
  return (to, options) => navigate(withTenant(to), options)
}
