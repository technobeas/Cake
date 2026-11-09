export const primaryNavigation = [
  { label: 'Shop', to: '/shop' },
  { label: 'Custom Cakes', to: '/custom-cakes' },
  { label: 'Our Story', to: '/our-story' },
  { label: 'Gallery', to: '/gallery' },
]

export const footerNavigation = [
  {
    title: 'Shop',
    links: [
      { label: 'All cakes', to: '/shop' },
      { label: 'Chocolate edit', to: '/shop?category=chocolate' },
      { label: 'Celebration cakes', to: '/shop?category=celebration' },
      { label: 'Cupcakes', to: '/shop?category=cupcakes' },
    ],
  },
  {
    title: 'Atelier',
    links: [
      { label: 'Our story', to: '/our-story' },
      { label: 'Gallery', to: '/gallery' },
      { label: 'Custom cakes', to: '/custom-cakes' },
      { label: 'Contact', to: '/contact' },
    ],
  },
  {
    title: 'Care',
    links: [
      { label: 'Track an order', to: '/track' },
      { label: 'My account', to: '/account' },
      { label: 'Privacy policy', to: '/policies/privacy' },
      { label: 'Terms & conditions', to: '/policies/terms' },
      { label: 'Refunds & cancellation', to: '/policies/refunds' },
    ],
  },
]

export const popularSearches = [
  { label: 'Chocolate', to: '/shop?q=chocolate' },
  { label: 'Birthday cakes', to: '/shop?category=birthday' },
  { label: 'Eggless', to: '/shop?eggless=1' },
  { label: 'Cupcakes', to: '/shop?category=cupcakes' },
]
