import { useEffect } from 'react'
import { assetUrl } from './api'

/**
 * A single Pages deployment serves every bakery. The static manifest names the
 * default shop, so replace it at runtime with a manifest for the shop currently
 * in view: its name, logo, theme colour and tenant start URL.
 */
export function useTenantManifest(shop, tenantSlug) {
  useEffect(() => {
    if (typeof document === 'undefined' || !shop?.name || !tenantSlug) return undefined

    const icon = assetUrl(shop.logoUrl || '/favicon.svg')
    const iconUrl = new URL(icon, window.location.origin).href
    const name = shop.name
    const manifest = {
      id: `/shop/${tenantSlug}`,
      name,
      short_name: name.length > 12 ? name.slice(0, 12).trim() : name,
      description: shop.description || `Order cakes from ${name}.`,
      start_url: `/shop/${tenantSlug}`,
      scope: `/shop/${tenantSlug}/`,
      display: 'standalone',
      orientation: 'portrait-primary',
      background_color: '#F7F2EA',
      theme_color: '#F7F2EA',
      categories: ['food', 'shopping'],
      icons: [
        { src: iconUrl, sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        { src: iconUrl, sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
      ],
    }

    const blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' })
    const url = URL.createObjectURL(blob)
    const existing = document.querySelector('link[rel="manifest"]')
    const previousHref = existing?.getAttribute('href') ?? null
    const link = existing ?? document.createElement('link')
    link.rel = 'manifest'
    link.href = url
    link.dataset.tenantManifest = 'true'
    if (!existing) document.head.appendChild(link)

    const title = document.createElement('meta')
    title.name = 'apple-mobile-web-app-title'
    title.content = name
    document.head.appendChild(title)

    return () => {
      if (previousHref) link.setAttribute('href', previousHref)
      else link.remove()
      delete link.dataset.tenantManifest
      title.remove()
      URL.revokeObjectURL(url)
    }
  }, [shop?.name, shop?.description, shop?.logoUrl, tenantSlug])
}
