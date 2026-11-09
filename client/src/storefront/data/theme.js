/**
 * Storefront theme configuration.
 *
 * This is the single place a bakery's visual identity is declared. On a
 * multi-tenant deployment the same shape would come from the shop settings
 * record (validated on the server) rather than a static module.
 */
export const storefrontTheme = {
  brandName: 'The Cake Atelier',
  wordmark: 'atelier.',
  tagline: 'Made to be remembered.',

  colors: {
    primary: '#873F49',
    secondary: '#321E20',
    background: '#F7F2EA',
    surface: '#FFFFFF',
    accent: '#D7BFA5',
    sand: '#E8DED2',
    line: '#D9CDBF',
    muted: '#6E5C58',
  },

  typography: {
    heading: 'Cormorant Garamond',
    body: 'DM Sans',
    editorial: 'Playfair Display',
    displayStack: "'Cormorant Garamond', 'Times New Roman', serif",
    bodyStack: "'DM Sans', ui-sans-serif, system-ui, sans-serif",
    editorialStack: "'Playfair Display', Georgia, serif",
  },

  appearance: {
    productCardStyle: 'editorial',
    buttonStyle: 'minimal',
    borderRadius: 'soft',
    announcementBar: true,
    wishlist: true,
    quickView: true,
    searchOverlay: true,
    floatingWhatsapp: true,
    newsletter: true,
    testimonials: true,
    gallery: true,
    scrollProgress: true,
  },

  announcement: {
    enabled: true,
    link: '/shop',
    messages: [
      'Handcrafted for your special moments',
      'Pre-order your celebration cake',
      'Small-batch · Eggless options · Pickup in Pune',
    ],
  },
}
