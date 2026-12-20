import { Navigate } from 'react-router-dom'
import { useAdminAuth } from './AdminAuthContext'

export function AdminHomeRedirect() {
  const { status, can, shopMembership } = useAdminAuth()

  if (status === 'loading') return null
  if (shopMembership?.role === 'BAKER' && can('kitchen.view')) {
    return <Navigate to="/admin/kitchen" replace />
  }
  if (shopMembership?.role === 'INVENTORY_MANAGER' && can('inventory.view')) {
    return <Navigate to="/admin/inventory" replace />
  }
  if (can('orders.view')) return <Navigate to="/admin/orders" replace />
  if (can('products.view')) return <Navigate to="/admin/catalogue" replace />
  if (can('inventory.view')) return <Navigate to="/admin/inventory" replace />
  if (can('recipes.view')) return <Navigate to="/admin/recipes" replace />
  if (can('expenses.view')) return <Navigate to="/admin/expenses" replace />
  if (can('payments.view')) return <Navigate to="/admin/payments" replace />
  if (can('custom_cakes.view')) return <Navigate to="/admin/custom-requests" replace />
  if (can('pickup.view')) return <Navigate to="/admin/pickup" replace />
  if (can('delivery.view')) return <Navigate to="/admin/delivery" replace />
  if (can('customers.view')) return <Navigate to="/admin/customers" replace />
  if (can('coupons.view')) return <Navigate to="/admin/coupons" replace />
  if (can('birthdays.view')) return <Navigate to="/admin/birthdays" replace />
  if (can('staff.view')) return <Navigate to="/admin/team" replace />
  if (can('settings.manage')) return <Navigate to="/admin/settings" replace />
  return <Navigate to="/admin/login" replace />
}
