import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { shopApi } from './api'
import { mapApiCategories, mapApiProduct } from './catalogMapper'
import { brand } from '../data/brand'

const CatalogContext = createContext(null)

const fallbackCategories = [{ id: 'all', label: 'All cakes' }]

export function CatalogProvider({ children }) {
  const [state, setState] = useState({
    products: [],
    categories: fallbackCategories,
    shop: null,
    loading: true,
    error: null,
  })

  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }))
    try {
      const [shop, categories, productPayload] = await Promise.all([
        shopApi.getShop(),
        shopApi.getCategories(),
        shopApi.getProducts({ limit: 100 }),
      ])

      setState({
        products: (productPayload.products ?? []).map(mapApiProduct),
        categories: mapApiCategories(categories ?? []),
        shop,
        loading: false,
        error: null,
      })
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error: error?.message || 'The collection could not be loaded.',
      }))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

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

    return {
      ...state,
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
  }, [state, load])

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}

export function useCatalog() {
  const value = useContext(CatalogContext)
  if (!value) throw new Error('useCatalog must be used inside CatalogProvider')
  return value
}
