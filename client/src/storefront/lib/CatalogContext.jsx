import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from './router'
import { getShopSlug, setShopSlug, shopSlugFromPath } from '../../lib/tenant'
import { useServerWake } from '../../lib/ServerWakeContext'
import { shopApi } from './api'
import { mapApiCategories, mapApiProduct } from './catalogMapper'
import { brand } from '../data/brand'
import { subscribeCatalogueChanges } from '../../lib/catalogSync'
import { subscribeShopCatalogue } from './catalogueRealtime'
import { readCatalogCache, writeCatalogCache } from './catalogCache'

const CatalogContext = createContext(null)

const fallbackCategories = [{ id: 'all', label: 'All cakes' }]

function emptyState(loading = false) {
  return {
    products: [],
    categories: fallbackCategories,
    shop: null,
    shopSlug: null,
    loading,
    syncing: false,
    source: 'none',
    cachedAt: null,
    stale: false,
    syncError: null,
    error: null,
    errorCode: null,
    errorStatus: null,
  }
}

function stateFromSnapshot(snapshot, shopSlug) {
  const categories = mapApiCategories(snapshot.categories ?? [])
  return {
    products: (snapshot.products ?? []).map(mapApiProduct),
    categories: categories.length > 0 ? categories : fallbackCategories,
    shop: snapshot.shop,
    shopSlug,
    loading: false,
    syncing: false,
    source: 'cache',
    cachedAt: snapshot.savedAt,
    stale: !snapshot.isFresh,
    syncError: null,
    error: null,
    errorCode: null,
    errorStatus: null,
  }
}

export function CatalogProvider({ children }) {
  const { pathname, search } = useLocation()
  const { status: wakeStatus, onlineAt } = useServerWake()
  const pathSlug = shopSlugFromPath(pathname, search)
  const tenantSlug = pathSlug || getShopSlug()
  const storefrontActive = Boolean(pathSlug) || pathname.startsWith('/shop/')

  useEffect(() => {
    if (pathSlug) setShopSlug(pathSlug)
  }, [pathSlug])

  const requestRef = useRef(0)
  const [state, setState] = useState(() => {
    if (!storefrontActive) return emptyState(false)
    const cached = readCatalogCache(tenantSlug)
    return cached ? stateFromSnapshot(cached, tenantSlug) : emptyState(true)
  })

  // The snapshot is synchronous: a returning customer sees the bakery, menu and
  // categories on the first paint instead of waiting for a sleeping API.
  useEffect(() => {
    if (!storefrontActive) return
    const cached = readCatalogCache(tenantSlug)
    setState((current) => {
      if (current.shopSlug === tenantSlug && current.shop) return current
      return cached ? stateFromSnapshot(cached, tenantSlug) : emptyState(true)
    })
  }, [tenantSlug, storefrontActive])

  const load = useCallback(async () => {
    if (!storefrontActive) return
    const requestId = requestRef.current + 1
    requestRef.current = requestId

    setState((current) =>
      current.shopSlug === tenantSlug && current.shop
        ? { ...current, syncing: true, syncError: null }
        : { ...emptyState(true), syncing: true, shop: null, shopSlug: tenantSlug },
    )

    try {
      const [shop, categories, productPayload] = await Promise.all([
        shopApi.getShop(),
        shopApi.getCategories(),
        shopApi.getProducts({ limit: 100 }),
      ])
      if (requestRef.current !== requestId) return

      const rawCategories = categories ?? []
      const rawProducts = productPayload.products ?? []
      writeCatalogCache(tenantSlug, {
        shop,
        categories: rawCategories,
        products: rawProducts,
      })

      const mappedCategories = mapApiCategories(rawCategories)
      setState({
        products: rawProducts.map(mapApiProduct),
        categories: mappedCategories.length > 0 ? mappedCategories : fallbackCategories,
        shop,
        shopSlug: tenantSlug,
        loading: false,
        syncing: false,
        source: 'network',
        cachedAt: Date.now(),
        stale: false,
        syncError: null,
        error: null,
        errorCode: null,
        errorStatus: null,
      })
    } catch (error) {
      if (requestRef.current !== requestId) return
      const message = error?.message || 'The collection could not be loaded.'
      setState((current) => {
        // A saved shop keeps the storefront whole while the API wakes; only a
        // first visit has nothing to fall back to.
        if (current.shopSlug === tenantSlug && current.shop) {
          return {
            ...current,
            loading: false,
            syncing: false,
            source: 'cache',
            stale: true,
            syncError: message,
            error: null,
            errorCode: null,
            errorStatus: null,
          }
        }
        return {
          ...emptyState(false),
          shopSlug: tenantSlug,
          syncing: false,
          error: message,
          errorCode: error?.code ?? null,
          errorStatus: error?.status ?? null,
        }
      })
    }
  }, [storefrontActive, tenantSlug])

  useEffect(() => {
    if (!storefrontActive) return
    load()
  }, [load, storefrontActive, tenantSlug])

  // The health probe owns the retry rhythm. Once it reports the API awake, a
  // storefront running on a snapshot refreshes itself automatically.
  useEffect(() => {
    if (!storefrontActive || wakeStatus !== 'online') return
    if (state.shopSlug === tenantSlug && state.shop && !state.stale) return
    load()
  }, [wakeStatus, onlineAt, storefrontActive, tenantSlug, state.shop, state.shopSlug, state.stale, load])

  // Another tab, another device or the studio desk may publish a product,
  // category, setting or content change while this storefront is open.
  // Refresh without a full navigation.
  useEffect(() => {
    if (!storefrontActive) return undefined
    let timer = null
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => load(), 120)
    }
    const unsubscribe = subscribeCatalogueChanges((detail) => {
      if (detail?.shopSlug && detail.shopSlug !== tenantSlug) return
      refresh()
    })
    const unsubscribeLive = subscribeShopCatalogue(tenantSlug, refresh)
    const onFocus = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearTimeout(timer)
      unsubscribe()
      unsubscribeLive()
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [load, storefrontActive, tenantSlug])

  const value = useMemo(() => {
    const bySlug = new Map(state.products.map((product) => [product.slug, product]))
    const byId = new Map(state.products.map((product) => [product.id, product]))

    function getRelatedProducts(product) {
      if (!product) return []
      const paired = (product.pairsWith ?? [])
        .map((slug) => bySlug.get(slug))
        .filter(Boolean)
        .slice(0, 3)
      if (paired.length > 0) return paired
      return state.products
        .filter(
          (candidate) =>
            candidate.id !== product.id &&
            candidate.categories.some((category) => product.categories.includes(category)),
        )
        .slice(0, 3)
    }

    // Writes wait for a confirmed-awake API. Browsing never does: a snapshot or
    // a network-loaded shop stays fully visible in either mode.
    const readOnly = state.source === 'cache' || wakeStatus !== 'online'

    return {
      ...state,
      tenantSlug,
      readOnly,
      serverReady: wakeStatus === 'online' && state.source === 'network',
      shop: state.shop
        ? {
            ...state.shop,
            checkout: {
              advancePercent: state.shop.checkout?.advancePercent ?? brand.checkout.advancePercent,
              minAdvancePaise:
                state.shop.checkout?.minAdvancePaise ?? brand.checkout.minAdvance,
              allowFullPayment:
                state.shop.checkout?.allowFullPayment ?? brand.checkout.allowFullPayment,
              paymentProofRequired:
                state.shop.checkout?.paymentProofRequired ??
                brand.checkout.paymentProofRequired,
              preparationLeadDays:
                state.shop.checkout?.preparationLeadDays ?? brand.checkout.preparationLeadDays,
              maxAdvanceDays: state.shop.checkout?.maxAdvanceDays ?? brand.checkout.maxAdvanceDays,
              deliveryEnabled: Boolean(state.shop.checkout?.deliveryEnabled),
            },
            payment: {
              upiId: state.shop.payment?.upiId ?? brand.upi.id,
              upiName: state.shop.payment?.upiName ?? brand.upi.recipient,
            },
          }
        : null,
      getProductBySlug: (slug) => bySlug.get(slug) ?? null,
      getProductById: (id) => byId.get(id) ?? null,
      getFeaturedProducts: () => state.products.filter((product) => product.featured),
      getRelatedProducts,
      reload: load,
    }
  }, [state, load, tenantSlug, wakeStatus])

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog() {
  const value = useContext(CatalogContext)
  if (!value) throw new Error('useCatalog must be used inside CatalogProvider')
  return value
}
