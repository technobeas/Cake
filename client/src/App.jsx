import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { storefrontPath } from './lib/tenant'
import { ServerWakeProvider } from './lib/ServerWakeContext'
import { TenantStorefront } from './storefront/components/TenantStorefront'
import { AdminAuthProvider } from './admin/AdminAuthContext'
import { AdminAccessGate } from './admin/AdminAccessGate'
import { AdminHomeRedirect } from './admin/AdminHomeRedirect'
import { AdminLayout } from './admin/AdminLayout'
import { AdminLoginPage } from './admin/AdminLoginPage'
import { AdminTenantEntry } from './admin/AdminTenantEntry'
import { AdminForgotPasswordPage, AdminResetPasswordPage } from './admin/AdminPasswordPages'
import { AdminStaffPage } from './admin/AdminStaffPage'
import { AdminSessionsPage } from './admin/AdminSessionsPage'
import { AdminOrdersPage } from './admin/AdminOrdersPage'
import { AdminOrderCalendarPage } from './admin/AdminOrderCalendarPage'
import { AdminReadyOrdersPage } from './admin/AdminReadyOrdersPage'
import { AdminReportsPage } from './admin/AdminReportsPage'
import { AdminBackupPage } from './admin/AdminBackupPage'
import { AdminKitchenPage } from './admin/AdminKitchenPage'
import { AdminPaymentsPage } from './admin/AdminPaymentsPage'
import { AdminCustomRequestsPage } from './admin/AdminCustomRequestsPage'
import { AdminDeliveryPage } from './admin/AdminDeliveryPage'
import { AdminPickupPage } from './admin/AdminPickupPage'
import { AdminCataloguePage } from './admin/AdminCataloguePage'
import { AdminStorefrontPage } from './admin/AdminStorefrontPage'
import { AdminInventoryPage } from './admin/AdminInventoryPage'
import { AdminRecipesPage } from './admin/AdminRecipesPage'
import { AdminExpensesPage } from './admin/AdminExpensesPage'
import { AdminCustomersPage } from './admin/AdminCustomersPage'
import { AdminLoyaltyPage } from './admin/AdminLoyaltyPage'
import { AdminCouponsPage } from './admin/AdminCouponsPage'
import { AdminBirthdaysPage } from './admin/AdminBirthdaysPage'
import { AdminNotificationsPage } from './admin/AdminNotificationsPage'
import { AdminMessagesPage } from './admin/AdminMessagesPage'
import { AdminSettingsPage } from './admin/AdminSettingsPage'
import { PlatformLandingPage } from './platform/PlatformLandingPage'
import { PlatformAuthProvider } from './platform/PlatformAuthContext'
import { PlatformLayout } from './platform/PlatformLayout'
import { PlatformLoginPage } from './platform/PlatformLoginPage'
import { PlatformDashboardPage } from './platform/PlatformDashboardPage'
import { PlatformShopsPage } from './platform/PlatformShopsPage'
import { PlatformActivityPage } from './platform/PlatformActivityPage'
import { PlatformTeamPage } from './platform/PlatformTeamPage'
import { PlatformPlansPage } from './platform/PlatformPlansPage'
import { PlatformBillingPage } from './platform/PlatformBillingPage'
import { PlatformBackupsPage } from './platform/PlatformBackupsPage'
import { ConfirmProvider } from './design-system/components/feedback/ConfirmProvider'
import { PwaUpdater } from './components/PwaUpdater'
import { ThemeProvider } from './storefront/components/ThemeProvider'
import { CatalogProvider } from './storefront/lib/CatalogContext'
import { HomePage } from './storefront/pages/HomePage'
import { ShopPage } from './storefront/pages/ShopPage'
import { ProductPage } from './storefront/pages/ProductPage'
import { CheckoutPage } from './storefront/pages/CheckoutPage'
import { OrderPage } from './storefront/pages/OrderPage'
import { TrackPage } from './storefront/pages/TrackPage'
import { AccountPage } from './storefront/pages/AccountPage'
import { NotificationsPage } from './storefront/pages/NotificationsPage'
import { CustomCakePage } from './storefront/pages/CustomCakePage'
import { CustomRequestPage } from './storefront/pages/CustomRequestPage'
import { StoryPage } from './storefront/pages/StoryPage'
import { GalleryPage } from './storefront/pages/GalleryPage'
import { ContactPage } from './storefront/pages/ContactPage'
import { PoliciesPage } from './storefront/pages/PoliciesPage'
import { NotFoundPage } from './storefront/pages/NotFoundPage'

function LegacyStorefrontRedirect() {
  const location = useLocation()
  return <Navigate to={storefrontPath(`${location.pathname}${location.search}`)} replace />
}

export default function App() {
  return (
    <ServerWakeProvider>
    <BrowserRouter>
      <PwaUpdater />
      <ThemeProvider>
        <ConfirmProvider>
        <CatalogProvider>
          <Routes>
          <Route index element={<PlatformLandingPage />} />
          <Route
            path="platform"
            element={
              <PlatformAuthProvider>
                <Outlet />
              </PlatformAuthProvider>
            }
          >
            <Route path="login" element={<PlatformLoginPage />} />
            <Route element={<PlatformLayout />}>
              <Route index element={<PlatformDashboardPage />} />
              <Route path="shops" element={<PlatformShopsPage />} />
              <Route path="activity" element={<PlatformActivityPage />} />
              <Route path="plans" element={<PlatformPlansPage />} />
              <Route path="billing" element={<PlatformBillingPage />} />
              <Route path="backups" element={<PlatformBackupsPage />} />
              <Route path="team" element={<PlatformTeamPage />} />
            </Route>
          </Route>
          <Route
            path="admin"
            element={
              <AdminAuthProvider>
                <Outlet />
              </AdminAuthProvider>
            }
          >
            <Route path="login" element={<AdminLoginPage />} />
            <Route path="shop/:shopSlug" element={<AdminTenantEntry />} />
            <Route path="forgot-password" element={<AdminForgotPasswordPage />} />
            <Route path="reset-password" element={<AdminResetPasswordPage />} />
            <Route element={<AdminLayout />}>
              <Route index element={<AdminHomeRedirect />} />
              <Route
                path="orders"
                element={
                  <AdminAccessGate permission="orders.view">
                    <AdminOrdersPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="calendar"
                element={
                  <AdminAccessGate permission="orders.view">
                    <AdminOrderCalendarPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="ready"
                element={
                  <AdminAccessGate permission="orders.view">
                    <AdminReadyOrdersPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="reports"
                element={
                  <AdminAccessGate permission="reports.view">
                    <AdminReportsPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="backup"
                element={
                  <AdminAccessGate permission="settings.manage">
                    <AdminBackupPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="kitchen"
                element={
                  <AdminAccessGate permission="kitchen.view">
                    <AdminKitchenPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="payments"
                element={
                  <AdminAccessGate permission="payments.view">
                    <AdminPaymentsPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="custom-requests"
                element={
                  <AdminAccessGate permission="custom_cakes.view">
                    <AdminCustomRequestsPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="pickup"
                element={
                  <AdminAccessGate permission="pickup.view">
                    <AdminPickupPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="delivery"
                element={
                  <AdminAccessGate permission="delivery.view">
                    <AdminDeliveryPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="catalogue"
                element={
                  <AdminAccessGate permission="products.view">
                    <AdminCataloguePage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="storefront"
                element={
                  <AdminAccessGate permission="settings.manage">
                    <AdminStorefrontPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="inventory"
                element={
                  <AdminAccessGate permission="inventory.view">
                    <AdminInventoryPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="recipes"
                element={
                  <AdminAccessGate permission="recipes.view">
                    <AdminRecipesPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="expenses"
                element={
                  <AdminAccessGate permission="expenses.view">
                    <AdminExpensesPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="customers"
                element={
                  <AdminAccessGate permission="customers.view">
                    <AdminCustomersPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="loyalty"
                element={
                  <AdminAccessGate permission="customers.view">
                    <AdminLoyaltyPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="coupons"
                element={
                  <AdminAccessGate permission="coupons.view">
                    <AdminCouponsPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="birthdays"
                element={
                  <AdminAccessGate permission="birthdays.view">
                    <AdminBirthdaysPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="notifications"
                element={
                  <AdminAccessGate permission="notifications.view">
                    <AdminNotificationsPage />
                  </AdminAccessGate>
                }
              />              <Route path="team" element={
                <AdminAccessGate permission="staff.view">
                  <AdminStaffPage />
                </AdminAccessGate>
              }
              />
              <Route
                path="messages"
                element={
                  <AdminAccessGate permission="messages.view">
                    <AdminMessagesPage />
                  </AdminAccessGate>
                }
              />
              <Route
                path="settings"
                element={
                  <AdminAccessGate permission="settings.manage">
                    <AdminSettingsPage />
                  </AdminAccessGate>
                }
              />
              <Route path="sessions" element={<AdminSessionsPage />} />
            </Route>
          </Route>
          <Route path="shop/:shopSlug" element={<TenantStorefront />}>
            <Route index element={<HomePage />} />
            <Route path="shop" element={<ShopPage />} />
            <Route path="product/:slug" element={<ProductPage />} />
            <Route path="checkout" element={<CheckoutPage />} />
            <Route path="order/:code" element={<OrderPage />} />
            <Route path="track" element={<TrackPage />} />
            <Route path="account" element={<AccountPage />} />
            <Route path="account/notifications" element={<NotificationsPage />} />
            <Route path="custom-cakes" element={<CustomCakePage />} />
            <Route path="custom-cakes/request/:code" element={<CustomRequestPage />} />
            <Route path="our-story" element={<StoryPage />} />
            <Route path="gallery" element={<GalleryPage />} />
            <Route path="contact" element={<ContactPage />} />
            <Route
              path="policies"
              element={<Navigate to={storefrontPath('/policies/privacy')} replace />}
            />
            <Route path="policies/:doc" element={<PoliciesPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
          <Route path="*" element={<LegacyStorefrontRedirect />} />
          </Routes>
        </CatalogProvider>
        </ConfirmProvider>
      </ThemeProvider>
    </BrowserRouter>
    </ServerWakeProvider>
  )
}
