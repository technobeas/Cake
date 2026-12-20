import { Navigate } from 'react-router-dom'
import { useAdminAuth } from './AdminAuthContext'

/**
 * Route-level mirror of the API guard: a staff member who opens a section they
 * cannot read is sent back to the first section their role allows instead of
 * staring at a failed request.
 */
export function AdminAccessGate({ permission, children }) {
  const { can } = useAdminAuth()
  if (!permission || can(permission)) return children
  return <Navigate to="/admin" replace />
}
