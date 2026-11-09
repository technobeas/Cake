import { Navigate } from 'react-router-dom'
import { useAdminAuth } from './AdminAuthContext'

export function AdminHomeRedirect() {
  const { status, can } = useAdminAuth()

  if (status === 'loading') return null
  if (can('orders.view')) return <Navigate to="/admin/orders" replace />
  if (can('payments.view')) return <Navigate to="/admin/payments" replace />
  if (can('custom_cakes.view')) return <Navigate to="/admin/custom-requests" replace />
  return <Navigate to="/admin/login" replace />
}
