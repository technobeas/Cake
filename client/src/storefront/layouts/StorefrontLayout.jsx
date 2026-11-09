import { Outlet, useLocation } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import { Toaster } from 'sonner'
import { useScrollToTop } from '../../design-system/hooks/useScrollToTop'
import { AnnouncementBar } from '../components/AnnouncementBar'
import { StoreHeader } from '../components/StoreHeader'
import { Footer } from '../components/Footer'
import { MobileMenu } from '../components/MobileMenu'
import { SearchOverlay } from '../components/SearchOverlay'
import { CartDrawer } from '../components/CartDrawer'
import { QuickViewDialog } from '../components/QuickViewDialog'
import { FloatingWhatsApp } from '../components/FloatingWhatsApp'

export function StorefrontLayout() {
  const { pathname } = useLocation()
  const reduceMotion = useReducedMotion()
  useScrollToTop()

  return (
    <div id="top" className="flex min-h-dvh flex-col">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <AnnouncementBar />
      <StoreHeader />

      <motion.main
        key={pathname}
        id="main-content"
        className="flex-1"
        initial={reduceMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      >
        <Outlet />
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
  )
}
