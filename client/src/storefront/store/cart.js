import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { tenantStorageKey } from '../../lib/tenant'

const MAX_QUANTITY = 10

const tenantStorage = createJSONStorage(() => ({
  getItem: (name) => window.localStorage.getItem(tenantStorageKey(name)),
  setItem: (name, value) => window.localStorage.setItem(tenantStorageKey(name), value),
  removeItem: (name) => window.localStorage.removeItem(tenantStorageKey(name)),
}))

export const useCartStore = create(
  persist(
    (set, get) => ({
      items: [],
      isOpen: false,

      openCart: () => set({ isOpen: true }),
      closeCart: () => set({ isOpen: false }),
      toggleCart: () => set((state) => ({ isOpen: !state.isOpen })),

      addItem: (item) => {
        const quantity = Math.min(MAX_QUANTITY, Math.max(1, item.quantity ?? 1))
        const existing = get().items.find((line) => line.key === item.key)

        if (existing) {
          set({
            items: get().items.map((line) => {
              if (line.key !== item.key) return line
              const nextQuantity = Math.min(MAX_QUANTITY, line.quantity + quantity)
              return {
                ...line,
                quantity: nextQuantity,
                lineTotal: line.unitPrice * nextQuantity,
              }
            }),
          })
          return
        }

        set({
          items: [
            ...get().items,
            {
              ...item,
              quantity,
              lineTotal: item.unitPrice * quantity,
            },
          ],
        })
      },

      updateQuantity: (key, quantity) => {
        const nextQuantity = Math.max(1, Math.min(MAX_QUANTITY, Number(quantity) || 1))
        set({
          items: get().items.map((line) =>
            line.key === key
              ? { ...line, quantity: nextQuantity, lineTotal: line.unitPrice * nextQuantity }
              : line,
          ),
        })
      },

      removeItem: (key) => {
        set({ items: get().items.filter((line) => line.key !== key) })
      },

      clearCart: () => set({ items: [] }),
    }),
    {
      name: 'atelier.cart.v1',
      storage: tenantStorage,
      version: 2,
      migrate: () => ({ items: [] }),
      partialize: (state) => ({ items: state.items }),
    },
  ),
)

export const selectCartCount = (state) =>
  state.items.reduce((sum, item) => sum + item.quantity, 0)
