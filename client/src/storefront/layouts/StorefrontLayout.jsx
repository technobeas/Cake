import { useEffect, useState } from 'react'
import { Outlet, useLocation } from '../lib/router'
import { motion, useReducedMotion } from 'motion/react'
import { Toaster } from 'sonner'
import { useScrollToTop } from '../../design-system/hooks/useScrollToTop'
import { CustomerAuthProvider } from '../lib/CustomerAuthContext'
import { AnnouncementBar } from '../components/AnnouncementBar'
import { StoreHeader } from '../components/StoreHeader'
import { Footer } from '../components/Footer'
import { MobileMenu } from '../components/MobileMenu'
import { SearchOverlay } from '../components/SearchOverlay'
import { CartDrawer } from '../components/CartDrawer'
import { QuickViewDialog } from '../components/QuickViewDialog'
import { FloatingWhatsApp } from '../components/FloatingWhatsApp'
import { ServerStatusBar } from '../components/ServerStatusBar'
import { ServerRequiredPage } from '../components/ServerRequiredPage'
import { StorefrontSplash } from '../components/StorefrontSplash'
import { useCatalog } from '../lib/CatalogContext'
import { useTenantManifest } from '../lib/useTenantManifest'
import { useServerWake } from '../../lib/ServerWakeContext'
import { hasVisitedStorefront } from '../lib/catalogCache'
import { StorefrontUnavailable } from '../components/StorefrontUnavailable'

export function StorefrontLayout() {
  const { pathname } = useLocation()
  const reduceMotion = useReducedMotion()
  const { shop, error, errorCode, errorStatus, tenantSlug, readOnly, reload } = useCatalog()
  const { status: wakeStatus, attempts, wake } = useServerWake()
  const [minimumSplashDone, setMinimumSplashDone] = useState(() =>
    hasVisitedStorefront(tenantSlug),
  )
  useTenantManifest(shop, tenantSlug)
  useScrollToTop()

  // A first visit deserves a proper opening, even when the API answers quickly.
  // Returning customers already have the saved snapshot and skip this entirely.
  useEffect(() => {
    if (minimumSplashDone) return undefined
    const timer = setTimeout(() => setMinimumSplashDone(true), 3200)
    return () => clearTimeout(timer)
  }, [minimumSplashDone])

  const missingShop = errorCode === 'SHOP_NOT_FOUND' || errorStatus === 404
  const relativePath = pathname.replace(/^\/shop\/[^/]+/, '') || '/'
  const needsServer =
    readOnly && /^\/(checkout|account|track|order|notifications|custom-cakes)(\/|$)/.test(relativePath)

  if (!shop && missingShop) {
    return (
      <StorefrontUnavailable
        error={error}
        errorCode={errorCode}
        errorStatus={errorStatus}
        onRetry={reload}
      />
    )
  }

  if (!shop) {
    return (
      <StorefrontSplash
        wakeStatus={wakeStatus}
        attempts={attempts}
        error={error}
        onRetry={() => {
          wake()
          reload()
        }}
        onWake={() => {
          wake()
          reload()
        }}
      />
    )
  }

  if (!minimumSplashDone) {
    return (
      <StorefrontSplash
        wakeStatus={wakeStatus}
        attempts={attempts}
        onWake={() => {
          wake()
          reload()
        }}
      />
    )
  }

  return (
    <CustomerAuthProvider>
      <div id="top" className="flex min-h-dvh flex-col">
        <a href="#main-content" className="skip-link">
          Skip to content
        </a>

        <AnnouncementBar />
        <StoreHeader />
        <ServerStatusBar />

        <motion.main
          key={pathname}
          id="main-content"
          className="flex-1"
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        >
          {needsServer ? (
            <ServerRequiredPage
              title={
                relativePath.startsWith('/checkout')
                  ? 'Checkout is waiting for the studio.'
                  : 'Sign-in and requests need the studio.'
              }
            />
          ) : (
            <Outlet />
          )}
        </motion.main>

        <Footer />

        <CartDrawer />
        <SearchOverlay />
        <MobileMenu />
        <QuickViewDialog />
        <FloatingWhatsApp />

        <Toaster
          position="bottom-center"
          gap={8}
          offset={24}
          duration={3400}
          visibleToasts={3}
          closeButton={false}
        />
      </div>
    </CustomerAuthProvider>
  )
}
