import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { AdminAuthProvider } from './admin/AdminAuthContext'
import { AdminHomeRedirect } from './admin/AdminHomeRedirect'
import { AdminLayout } from './admin/AdminLayout'
import { AdminLoginPage } from './admin/AdminLoginPage'
import { AdminOrdersPage } from './admin/AdminOrdersPage'
import { AdminPaymentsPage } from './admin/AdminPaymentsPage'
import { AdminCustomRequestsPage } from './admin/AdminCustomRequestsPage'
import { ThemeProvider } from './storefront/components/ThemeProvider'
import { CatalogProvider } from './storefront/lib/CatalogContext'
import { StorefrontLayout } from './storefront/layouts/StorefrontLayout'
import { HomePage } from './storefront/pages/HomePage'
import { ShopPage } from './storefront/pages/ShopPage'
import { ProductPage } from './storefront/pages/ProductPage'
import { CheckoutPage } from './storefront/pages/CheckoutPage'
import { OrderPage } from './storefront/pages/OrderPage'
import { TrackPage } from './storefront/pages/TrackPage'
import { AccountPage } from './storefront/pages/AccountPage'
import { CustomCakePage } from './storefront/pages/CustomCakePage'
import { CustomRequestPage } from './storefront/pages/CustomRequestPage'
import { StoryPage } from './storefront/pages/StoryPage'
import { GalleryPage } from './storefront/pages/GalleryPage'
import { ContactPage } from './storefront/pages/ContactPage'
import { PoliciesPage } from './storefront/pages/PoliciesPage'
import { NotFoundPage } from './storefront/pages/NotFoundPage'

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <CatalogProvider>
          <Routes>
          <Route
            path="admin"
            element={
              <AdminAuthProvider>
                <Outlet />
              </AdminAuthProvider>
            }
          >
            <Route path="login" element={<AdminLoginPage />} />
            <Route element={<AdminLayout />}>
              <Route index element={<AdminHomeRedirect />} />
              <Route path="orders" element={<AdminOrdersPage />} />
              <Route path="payments" element={<AdminPaymentsPage />} />
              <Route path="custom-requests" element={<AdminCustomRequestsPage />} />
            </Route>
          </Route>
          <Route element={<StorefrontLayout />}>
            <Route index element={<HomePage />} />
            <Route path="shop" element={<ShopPage />} />
            <Route path="shop/:slug" element={<ProductPage />} />
            <Route path="checkout" element={<CheckoutPage />} />
            <Route path="order/:code" element={<OrderPage />} />
            <Route path="track" element={<TrackPage />} />
            <Route path="account" element={<AccountPage />} />
            <Route path="custom-cakes" element={<CustomCakePage />} />
            <Route path="custom-cakes/request/:code" element={<CustomRequestPage />} />
            <Route path="our-story" element={<StoryPage />} />
            <Route path="gallery" element={<GalleryPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route path="policies" element={<Navigate to="/policies/privacy" replace />} />
            <Route path="policies/:doc" element={<PoliciesPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          </Routes>
        </CatalogProvider>
      </ThemeProvider>
    </BrowserRouter>
  )
}
