import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { setShopSlug } from '../lib/tenant'

/**
 * /admin/shop/:shopSlug is a shareable tenant entry. The slug is persisted and
 * the console is reloaded once, so every provider, socket and API client is
 * rebuilt against the selected bakery instead of keeping the previous one.
 */
export function AdminTenantEntry() {
  const { shopSlug } = useParams()

  useEffect(() => {
    if (!shopSlug) return
    setShopSlug(shopSlug)
    window.location.replace('/admin')
  }, [shopSlug])

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <p className="flex items-center gap-3 text-[0.7rem] uppercase tracking-[0.2em] text-muted">
        <Loader2 className="size-4 animate-spin text-brand" aria-hidden="true" />
        Opening bakery
      </p>
    </div>
  )
}
