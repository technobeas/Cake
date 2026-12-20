import { useEffect } from 'react'
import { useParams } from '../lib/router'
import { setShopSlug } from '../../lib/tenant'
import { useCartStore } from '../store/cart'
import { StorefrontLayout } from '../layouts/StorefrontLayout'

/**
 * Tenant entry for every storefront URL. The slug in the URL is authoritative;
 * it is persisted for legacy links and the cart is rehydrated from that
 * bakery's own storage bucket after a switch.
 */
export function TenantStorefront() {
  const { shopSlug } = useParams()

  useEffect(() => {
    if (!shopSlug) return
    setShopSlug(shopSlug)
    document.documentElement.dataset.shopSlug = shopSlug
    if (typeof useCartStore.persist?.rehydrate === 'function') {
      useCartStore.persist.rehydrate()
    }
  }, [shopSlug])

  return <StorefrontLayout key={shopSlug} />
}
