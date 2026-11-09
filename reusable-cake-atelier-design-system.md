# Reusable Cake Atelier Design System

Let's establish this as the official visual foundation for the Cake Selling SaaS storefront.

The goal is to create a premium, editorial, modern cake-shopping experience with reusable components, refined micro-interactions and configurable bakery branding.

It should feel like a premium independent cake atelier, not a standard ecommerce template.

[Pierre Marcolini Website | Visualmeta4 | Nicolas Jandrain](https://images.openai.com/static-rsc-4/grvjd5nV8wcMautY78oi2CzAU7N5jU11tlfg0kZXPlpL-irDeSrgVmmN-Hmfly4eGcA9ubCzAQPptSig5gQcviMv9CE7RqDAEkbZzg_kAUA6QjtL8gYcItGI7G_TW5qePhcbsC62wVW3tYk4XaJX1zM34KiJUg55mtFiPSLZbvU?purpose=inline)

[Flourish Bakehouse: Boutique Bakery Website by Jen Blore on Dribbble](https://images.openai.com/static-rsc-4/w589uRgD79VNH7VO3EyNlGbBsn7uUwbIFaGraZ36navloIXmrCeyatd8N7ysN4wzrms6IfXv-5l__SHXY_fk2DubJi87MgVBcGB1ub-fCmTcVT3hSfe6gRW3Df296ppZwZJPbDOFrJ3M9r9KrQrkeGb2BAth0PJ2u2CU9HgndWw?purpose=inline)

[Bakery-confectionery online store :: Behance](https://images.openai.com/static-rsc-4/NoUdogIKn51-6gEwqrXsjt4HULB-xR1J95FoVeZ74jDxbJL1jymt6Abfq262Y42kNz6nBxT0f1F2Um_BLF8n3MkF1jYcFER4w60Q-HpImST3t8QwV-oOt-gnkVPQrETQxe4TZE6sRkKiUGgVq0jM5MNQ9-yDhgoxFxXxOzUXdSg?purpose=inline)

14

## 1. Design philosophy

Our design system will follow six principles:

1. Editorial: Magazine-inspired layouts, expressive typography and beautiful photography.
2. Minimal: Every element has a purpose. Avoid unnecessary visual clutter.
3. Warm: Ivory, cocoa, champagne and muted berry colours.
4. Artistic: Asymmetrical layouts, subtle decorative details and creative compositions.
5. Interactive: Small animations that make interactions feel alive.
6. Consistent: All pages share the same design language and reusable components.

## 2. Design tokens

These are the foundation of the entire storefront.

### Colour palette

Warm Ivory

\#F7F2EA

Dark Cocoa

\#321E20

Muted Burgundy

\#873F49

Champagne

\#D7BFA5

Soft Sand

\#E8DED2

Pure White

\#FFFFFF

Additional semantic colours:

| Purpose     | Colour      |
| ----------- | ----------- |
| Success     | Muted green |
| Warning     | Warm amber  |
| Error       | Soft red    |
| Information | Muted blue  |
| Disabled    | Warm grey   |

These semantic colours should not replace the brand palette.

### Typography

Display / headings

# Made to be remembered.

Cormorant Garamond · Elegant editorial serif

Body / interface

# A little sweetness, beautifully made.

DM Sans · Modern and readable

Editorial accents

# Handcrafted with love.

Playfair Display · Occasional emphasis

Typography scale:

| Element         | Desktop | Mobile |
| --------------- | ------- | ------ |
| Hero            | 76px    | 44px   |
| Page title      | 56px    | 36px   |
| Section heading | 42px    | 30px   |
| Card title      | 22px    | 19px   |
| Body            | 16px    | 15px   |
| Caption         | 12px    | 12px   |

## 3. Spacing, borders and shapes

| Token    | Value | Usage              |
| -------- | ----- | ------------------ |
| Space 1  | 4px   | Tiny gaps          |
| Space 2  | 8px   | Icon gaps          |
| Space 3  | 12px  | Compact spacing    |
| Space 4  | 16px  | Standard spacing   |
| Space 6  | 24px  | Card padding       |
| Space 8  | 32px  | Section gaps       |
| Space 12 | 48px  | Layout spacing     |
| Space 16 | 64px  | Section spacing    |
| Space 24 | 96px  | Editorial sections |

- Buttons: 4–8px radius.
- Cards: 8–12px radius.
- Inputs: 6–8px radius.
- Image containers: 4–12px radius.
- Pills: reserved for badges and filters.
- Borders: 1px warm neutral.
- Shadows: subtle and used sparingly.

## 4. Reusable component library

This is the most important part. We should create components once and reuse them across every storefront page.

### A. Navigation components

# THE CAKE ATELIER

SHOP

COLLECTIONS

CUSTOM CAKES

OUR STORY

Illustrative reusable navigation component

Components:

- `AnnouncementBar`
- `StoreHeader`
- `BrandWordmark`
- `DesktopNavigation`
- `MobileNavigation`
- `SearchOverlay`
- `AccountMenu`
- `CartIcon`
- `CartDrawer`
- `Breadcrumbs`
- `ScrollProgress`

### B. Product components

[Magical Chocolate Cake- Order Freshly Baked Magical Chocolate Cake - Flavoursguru](https://images.openai.com/static-rsc-4/CB8wkE-T6xPlS05aQQtumoPQmQjECxZ31PtC9EQLh9MMd0mYbljqB1a7YTP5WaGNp_QyJRIH2U9UkMzAqLiHteNUC8sCImllbWezg5YAk8kO1lMOccSOURACp9G92R8n_UMvLKWKyvAWEJYJj7o7E4ERNLpQX_g5mn_htQBFNW8?purpose=inline)

ProductCard

Bestseller

Eggless

Chocolate Symphony

From ₹899

Serves 6–8

[Indulge in Fresh Strawberry Bliss - Order Your Cake from La Vo Today!  – LA VO PATISSERIE](https://images.openai.com/static-rsc-4/jfb5WpOrPDuH3mkWYvpbmMbtlVx8RgL4zTCsJ18UwFRc637l-8SOc55tJfapTxsL3xTzjZV3m9eeOrpgZOysp-OmbBL86ytWQQVoZ-hxL0_U06y_MksZMSS5O37Pgu8yVcJI39XJWgpNjpl16r_bpYBR7c2s7RvFwkeLDPuV9j0?purpose=inline)

QuickViewCard

New

Made to order

Strawberry Dream

From ₹1,099

Serves 8–10

Components:

- `ProductCard`
- `ProductImage`
- `ProductBadge`
- `WishlistButton`
- `QuickViewModal`
- `PriceDisplay`
- `RatingDisplay`
- `ServingLabel`
- `DietaryBadge`
- `ProductGrid`
- `ProductGallery`
- `RecentlyViewed`
- `RelatedProducts`

### C. Form and customization components

Choose your cake size

## 0.5 kg

4–6 people

## 1 kg

8–10 people

## 2 kg

15–20 people

Choose your preference

Eggless

With egg

Add a cake message

Happy Birthday, Ananya!

Illustrative component states, not a live order form.

Components:

- `FormField`
- `TextInput`
- `Textarea`
- `SelectField`
- `RadioCardGroup`
- `SizeSelector`
- `FlavourSelector`
- `ColourSwatches`
- `AddOnSelector`
- `QuantitySelector`
- `DateSelector`
- `ImageUploader`
- `PriceCalculator`
- `FormStepper`
- `CharacterCounter`
- `InlineValidation`

### D. Feedback and micro-interaction components

- `ToastNotification`
- `ConfirmationDialog`
- `Tooltip`
- `Popover`
- `SkeletonCard`
- `LoadingButton`
- `EmptyState`
- `ErrorState`
- `SuccessAnimation`
- `ImageLightbox`
- `BottomSheet`
- `FloatingWhatsApp`
- `BackToTop`
- `PageTransition`

## 5. Interaction and animation standards

| Interaction     | Behaviour                |
| --------------- | ------------------------ |
| Button hover    | Slight colour transition |
| Product hover   | Image zoom 1.03×         |
| Wishlist        | Heart animation          |
| Add to cart     | Bag count pop            |
| Cart drawer     | Slide in from right      |
| Modal           | Fade + slight scale      |
| Price change    | Smooth number transition |
| Filter panel    | Slide-up on mobile       |
| Page navigation | Gentle fade              |
| Toast           | Slide in and fade out    |
| Accordion       | Smooth height transition |

Use Motion for React for selected interactions. Keep animation around 150–300ms for most interface actions. Respect reduced-motion preferences.

## 6. Component architecture

For the existing React JSX/Vite project, I recommend this structure:

```
src/
├── design-system/
│   ├── tokens/
│   │   ├── colors.js
│   │   ├── typography.js
│   │   ├── spacing.js
│   │   └── animations.js
│   │
│   ├── components/
│   │   ├── buttons/
│   │   ├── badges/
│   │   ├── cards/
│   │   ├── forms/
│   │   ├── navigation/
│   │   ├── overlays/
│   │   ├── feedback/
│   │   ├── typography/
│   │   └── layout/
│   │
│   ├── hooks/
│   ├── utilities/
│   └── index.js
│
├── storefront/
│   ├── components/
│   ├── layouts/
│   └── pages/
│
├── admin/
│   ├── components/
│   ├── layouts/
│   └── pages/
│
└── styles/
    ├── globals.css
    └── storefront.css
```

The admin dashboard should use a separate admin design system while sharing technical primitives such as inputs, dialogs, buttons and accessibility behaviour.

## 7. Multi-bakery branding configuration

Each bakery should be able to customize its storefront while using the same component library.

Example configuration:

```
const storefrontTheme = {
  brandName: "The Cake Atelier",

  colors: {
    primary: "#873F49",
    secondary: "#321E20",
    background: "#F7F2EA",
    surface: "#FFFFFF",
    accent: "#D7BFA5"
  },

  typography: {
    heading: "Cormorant Garamond",
    body: "DM Sans"
  },

  appearance: {
    productCardStyle: "editorial",
    buttonStyle: "minimal",
    borderRadius: "soft",
    announcementBar: true,
    wishlist: true,
    floatingWhatsapp: true
  }
};
```

This is an illustrative frontend configuration. Actual theme settings should be stored per bakery in PostgreSQL, validated on the backend and loaded using the active shop's tenant context.

## 8. Recommended implementation sequence

| Step | Work                              | Priority |
| ---- | --------------------------------- | -------- |
| 1    | Design tokens and global styling  | Critical |
| 2    | Typography and layout primitives  | Critical |
| 3    | Buttons, badges and form controls | Critical |
| 4    | Product cards and image gallery   | Critical |
| 5    | Navigation and overlays           | Critical |
| 6    | Feedback and loading states       | High     |
| 7    | Animation and micro-interactions  | High     |
| 8    | Responsive behaviour              | Critical |
| 9    | Bakery theme configuration        | High     |
| 10   | Accessibility and visual QA       | Critical |

## 9. Technology choices

- Tailwind CSS — styling and responsive utilities.
- Radix UI — accessible interaction primitives.
- Motion — animation.
- Lucide React — consistent icons.
- React Hook Form + Zod — forms and validation.
- Zustand — lightweight UI state.
- TanStack Query — server state and caching.
- Embla Carousel — product and gallery carousels.

## 10. Final design-system rule

# One design language. Every page. Every bakery.

The storefront should never feel like 20 separately designed pages. Product listings, custom cake requests, cart, checkout, customer portal and order tracking must all feel like parts of the same experience.

Next step: Upload your latest complete Cake Studio ZIP. I can inspect the existing codebase and implement this as the foundational design-system phase, preserving existing functionality and including all required changes, migrations (if any), and setup instructions in a complete updated ZIP.