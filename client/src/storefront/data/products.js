import { photo, photos } from './images'

const classicSizes = [
  { id: '0.5kg', label: '0.5 kg', serves: '4–6', delta: 0 },
  { id: '1kg', label: '1 kg', serves: '8–10', delta: 20000 },
  { id: '1.5kg', label: '1.5 kg', serves: '12–15', delta: 42000 },
  { id: '2kg', label: '2 kg', serves: '18–22', delta: 68000 },
]

const celebrationSizes = [
  { id: '1kg', label: '1 kg', serves: '8–10', delta: 0 },
  { id: '1.5kg', label: '1.5 kg', serves: '12–15', delta: 35000 },
  { id: '2kg', label: '2 kg', serves: '18–22', delta: 65000 },
]

const cupcakeSizes = [
  { id: 'box6', label: 'Box of 6', serves: '6 cupcakes', delta: 0 },
  { id: 'box12', label: 'Box of 12', serves: '12 cupcakes', delta: 44000 },
]

const eggOptions = (egglessDelta = 8000, { eggless = true } = {}) => [
  { id: 'egg', label: 'With egg', note: 'Classic sponge', delta: 0 },
  ...(eggless
    ? [{ id: 'eggless', label: 'Eggless', note: 'No egg, same tender crumb', delta: egglessDelta }]
    : []),
]

const cakeAddOns = [
  {
    id: 'extra-chocolate',
    label: 'Extra chocolate',
    description: 'An extra layer of ganache between the sponges',
    delta: 10000,
  },
  {
    id: 'premium-decoration',
    label: 'Premium decoration',
    description: 'Hand-piped florals, berries and a touch of gold leaf',
    delta: 15000,
  },
  {
    id: 'candles',
    label: 'Candles & keepsake topper',
    description: 'A hand-lettered topper with beeswax candles',
    delta: 4000,
  },
]

const cupcakeAddOns = [
  {
    id: 'gift-note',
    label: 'Handwritten gift note',
    description: 'A small card tucked into the box',
    delta: 0,
  },
  {
    id: 'premium-box',
    label: 'Premium keepsake box',
    description: 'Rigid ivory box tied with burgundy ribbon',
    delta: 8000,
  },
  {
    id: 'candles',
    label: 'Beeswax candles',
    description: 'A set of six slim candles',
    delta: 3000,
  },
]

const standardBadges = {
  bestseller: 'Bestseller',
  new: 'New arrival',
  limited: 'Limited edition',
  signature: 'Signature',
  preorder: 'Made to order',
}

export const badgeLabels = standardBadges

export const products = [
  {
    id: 'cake-chocolate-truffle',
    slug: 'chocolate-truffle',
    name: 'Chocolate Truffle',
    tagline: 'Dark chocolate ganache, a silk finish',
    description:
      'Our most-loved cake. Three layers of dark cocoa sponge, soaked with a whisper of coffee and wrapped in glossy 64% chocolate ganache. Rich without being heavy, and always finished by hand.',
    categories: ['chocolate', 'birthday'],
    flavourProfile: 'chocolate',
    basePrice: 70000,
    images: [
      { src: photo(photos.chocolateDripWhite, 1200), alt: 'Chocolate truffle cake with glossy ganache drip' },
      { src: photo(photos.chocolateCake, 1200), alt: 'Chocolate cake with piped chocolate cream' },
    ],
    sizes: classicSizes,
    eggOptions: eggOptions(8000),
    flavours: [
      { id: 'chocolate', label: 'Dark chocolate', delta: 0 },
      { id: 'mocha', label: 'Mocha', delta: 6000 },
      { id: 'hazelnut', label: 'Hazelnut praline', delta: 9000 },
    ],
    addOns: cakeAddOns,
    badges: ['bestseller'],
    rating: 4.9,
    reviewCount: 128,
    prepTimeHours: 48,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected', 'May contain traces of nuts'],
    care: 'Keep refrigerated. Bring to room temperature 20 minutes before serving for the softest ganache.',
    pairsWith: ['black-forest', 'tiramisu'],
    featured: true,
    collection: 'chocolate-edit',
    availability: 'available',
  },
  {
    id: 'cake-berry-cloud',
    slug: 'berry-cloud',
    name: 'Berry Cloud',
    tagline: 'Vanilla chiffon, mascarpone cream, summer berries',
    description:
      'A two-tier celebration cake built on feather-light vanilla chiffon. Layers of whipped mascarpone and macerated berries are finished with a cascade of seasonal fruit and edible flowers.',
    categories: ['celebration', 'signature'],
    flavourProfile: 'fruity',
    basePrice: 159900,
    images: [
      { src: photo(photos.berryTier, 1200), alt: 'Two-tier white cake layered with fresh berries' },
      { src: photo(photos.tieredRoses, 1200), alt: 'Tiered cake with blush roses' },
      { src: photo(photos.raspberrySlice, 1200), alt: 'Slice of berry layer cake with raspberries' },
    ],
    sizes: celebrationSizes,
    eggOptions: eggOptions(10000),
    flavours: [
      { id: 'vanilla', label: 'Vanilla bean', delta: 0 },
      { id: 'rose', label: 'Rose & cardamom', delta: 9000 },
      { id: 'almond', label: 'Toasted almond', delta: 12000 },
    ],
    addOns: cakeAddOns,
    badges: ['signature', 'preorder'],
    rating: 5,
    reviewCount: 64,
    prepTimeHours: 72,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected', 'Almond (optional)'],
    care: 'Assemble within two hours of pickup. Keep the berry crown refrigerated until serving.',
    pairsWith: ['raspberry-rose', 'strawberry-dream'],
    featured: true,
    collection: 'signature-creations',
    availability: 'preorder',
    availabilityNote: 'A 72-hour lead time lets us bake and build the tiers fresh.',
  },
  {
    id: 'cake-raspberry-rose',
    slug: 'raspberry-rose',
    name: 'Raspberry Rose',
    tagline: 'Rose cream, raspberry compote, white chocolate crumb',
    description:
      'Delicate rose-scented cream folded through vanilla sponge, with a bright raspberry compote at its heart. Finished with fresh raspberries and a scatter of white chocolate crumb.',
    categories: ['celebration'],
    flavourProfile: 'fruity',
    basePrice: 109900,
    images: [
      { src: photo(photos.raspberrySlice, 1200), alt: 'Slice of layer cake with raspberries and cream' },
      { src: photo(photos.tieredRoses, 1200), alt: 'Floral tiered celebration cake' },
    ],
    sizes: classicSizes,
    eggOptions: eggOptions(8000),
    flavours: [
      { id: 'rose', label: 'Rose', delta: 0 },
      { id: 'vanilla', label: 'Vanilla bean', delta: 0 },
      { id: 'pistachio', label: 'Pistachio', delta: 12000 },
    ],
    addOns: cakeAddOns,
    badges: ['new'],
    rating: 4.8,
    reviewCount: 47,
    prepTimeHours: 48,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected', 'Pistachio (optional)'],
    care: 'Best enjoyed within 24 hours. Refrigerate and serve slightly cool.',
    pairsWith: ['berry-cloud', 'strawberry-dream'],
    featured: true,
    collection: 'celebration',
    availability: 'available',
  },
  {
    id: 'cake-black-forest',
    slug: 'black-forest',
    name: 'Black Forest',
    tagline: 'Cherry compote, cocoa sponge, clouds of cream',
    description:
      'A quiet classic, reimagined. Cocoa sponge brushed with cherry syrup, layered with morello cherries and lightly whipped cream, then finished with dark chocolate curls.',
    categories: ['chocolate', 'birthday'],
    flavourProfile: 'chocolate',
    basePrice: 89900,
    images: [
      { src: photo(photos.blackForest, 1200), alt: 'Black forest cake with cherries and cream' },
      { src: photo(photos.chocolateCake, 1200), alt: 'Dark chocolate cake with cream rosettes' },
    ],
    sizes: classicSizes,
    eggOptions: eggOptions(8000),
    flavours: [
      { id: 'cherry', label: 'Morello cherry', delta: 0 },
      { id: 'chocolate', label: 'Extra dark chocolate', delta: 6000 },
    ],
    addOns: cakeAddOns,
    badges: ['bestseller'],
    rating: 4.8,
    reviewCount: 93,
    prepTimeHours: 48,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected'],
    care: 'Keep chilled. The cream is freshest within 48 hours of pickup.',
    pairsWith: ['chocolate-truffle', 'tiramisu'],
    featured: true,
    collection: 'chocolate-edit',
    availability: 'available',
  },
  {
    id: 'cake-tiramisu',
    slug: 'tiramisu',
    name: 'Tiramisu',
    tagline: 'Espresso-soaked savoiardi, mascarpone, cocoa',
    description:
      'Our take on the Venetian classic: espresso-soaked savoiardi folded with a light mascarpone cream and dusted generously with cocoa. Grown-up, bittersweet and beautifully soft.',
    categories: ['signature'],
    flavourProfile: 'coffee',
    basePrice: 114900,
    images: [
      { src: photo(photos.tiramisu, 1200), alt: 'Tiramisu cake with layered mascarpone and cocoa' },
      { src: photo(photos.chocolateDripWhite, 1200), alt: 'Chocolate finished celebration cake' },
    ],
    sizes: celebrationSizes,
    eggOptions: eggOptions(8000, { eggless: false }),
    flavours: [
      { id: 'coffee', label: 'Single-origin espresso', delta: 0 },
      { id: 'cocoa', label: 'Extra dark cocoa', delta: 4000 },
    ],
    addOns: cakeAddOns,
    badges: ['signature'],
    rating: 4.9,
    reviewCount: 76,
    prepTimeHours: 48,
    allergens: ['Wheat', 'Dairy', 'Egg', 'Contains caffeine'],
    care: 'Serve straight from the fridge. Dust with the extra cocoa sachet just before serving.',
    pairsWith: ['chocolate-truffle', 'orange-mirror'],
    featured: false,
    collection: 'signature-creations',
    availability: 'available',
  },
  {
    id: 'cake-strawberry-dream',
    slug: 'strawberry-dream',
    name: 'Strawberry Dream',
    tagline: 'Strawberry cream, vanilla sponge, sugar blossoms',
    description:
      'A soft pink celebration of strawberries. Vanilla sponge layered with strawberry cream and fresh fruit, finished with a white chocolate drip and hand-piped blossoms.',
    categories: ['birthday', 'celebration'],
    flavourProfile: 'fruity',
    basePrice: 109900,
    images: [
      { src: photo(photos.pinkDrip, 1200), alt: 'Pink celebration cake with white chocolate drip' },
      { src: photo(photos.pinkCupcakes, 1200), alt: 'Strawberry cupcakes with cream frosting' },
    ],
    sizes: classicSizes,
    eggOptions: eggOptions(8000),
    flavours: [
      { id: 'strawberry', label: 'Strawberry', delta: 0 },
      { id: 'vanilla', label: 'Vanilla bean', delta: 0 },
    ],
    addOns: cakeAddOns,
    badges: ['new'],
    rating: 4.7,
    reviewCount: 38,
    prepTimeHours: 48,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected'],
    care: 'Keep refrigerated. Remove the floral wrap before slicing.',
    pairsWith: ['berry-cloud', 'raspberry-rose'],
    featured: false,
    collection: 'celebration',
    availability: 'available',
  },
  {
    id: 'cake-confetti-celebration',
    slug: 'confetti-celebration',
    name: 'Confetti Celebration',
    tagline: 'Vanilla funfetti, cream cheese frosting, joy',
    description:
      'A cake designed for candles and wide grins. Vanilla funfetti sponge, tangy cream cheese frosting and a confetti finish in our house colours.',
    categories: ['birthday'],
    flavourProfile: 'vanilla',
    basePrice: 99900,
    images: [
      { src: photo(photos.confettiCake, 1200), alt: 'Colourful confetti birthday cake' },
      { src: photo(photos.pinkDrip, 1200), alt: 'Pink drip celebration cake' },
    ],
    sizes: classicSizes,
    eggOptions: eggOptions(8000),
    flavours: [
      { id: 'vanilla', label: 'Vanilla bean', delta: 0 },
      { id: 'strawberry', label: 'Strawberry', delta: 4000 },
    ],
    addOns: cakeAddOns,
    badges: ['bestseller'],
    rating: 4.8,
    reviewCount: 52,
    prepTimeHours: 48,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected', 'Food colouring'],
    care: 'Best served at room temperature. Keep covered to protect the frosting.',
    pairsWith: ['strawberry-dream', 'vanilla-bean-cupcakes'],
    featured: true,
    collection: 'celebration',
    availability: 'available',
  },
  {
    id: 'cake-orange-mirror',
    slug: 'orange-mirror',
    name: 'Orange Mirror',
    tagline: 'Blood orange, olive oil sponge, mirror glaze',
    description:
      'An atelier experiment that became a signature. Fragrant olive oil sponge with blood orange curd, wrapped in a translucent mirror glaze and finished with candied peel.',
    categories: ['signature'],
    flavourProfile: 'citrus',
    basePrice: 139900,
    images: [
      { src: photo(photos.orangeMirror, 1200), alt: 'Orange mirror glaze cake with candied peel' },
      { src: photo(photos.tiramisu, 1200), alt: 'Layered cream cake' },
    ],
    sizes: celebrationSizes,
    eggOptions: eggOptions(9000),
    flavours: [
      { id: 'orange', label: 'Blood orange', delta: 0 },
      { id: 'chocolate', label: 'Dark chocolate & orange', delta: 9000 },
    ],
    addOns: cakeAddOns,
    badges: ['limited'],
    rating: 4.9,
    reviewCount: 29,
    prepTimeHours: 72,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected'],
    care: 'The glaze is delicate. Keep refrigerated and slice with a warm knife.',
    pairsWith: ['tiramisu', 'raspberry-rose'],
    featured: false,
    collection: 'signature-creations',
    availability: 'preorder',
    availabilityNote: 'Mirror glazes are made in small weekly batches — order four days ahead.',
  },
  {
    id: 'cake-vanilla-bean-cupcakes',
    slug: 'vanilla-bean-cupcakes',
    name: 'Vanilla Bean Cupcakes',
    tagline: 'Madagascar vanilla, Swiss meringue, a little sparkle',
    description:
      'A box of our vanilla bean cupcakes, crowned with Swiss meringue buttercream and the faintest shimmer. Simple, soft and impossible to stop at one.',
    categories: ['cupcakes'],
    flavourProfile: 'vanilla',
    basePrice: 54000,
    images: [
      { src: photo(photos.mintCupcakes, 1200), alt: 'Cupcakes with pastel swirled frosting' },
      { src: photo(photos.chocolateCupcake, 1200), alt: 'Chocolate cupcake with frosting' },
    ],
    sizes: cupcakeSizes,
    eggOptions: eggOptions(6000),
    flavours: [
      { id: 'vanilla', label: 'Vanilla bean', delta: 0 },
      { id: 'chocolate', label: 'Chocolate', delta: 4000 },
      { id: 'strawberry', label: 'Strawberry', delta: 4000 },
    ],
    addOns: cupcakeAddOns,
    badges: ['bestseller'],
    rating: 4.8,
    reviewCount: 64,
    prepTimeHours: 24,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected', 'Food colouring'],
    care: 'Keep at room temperature in the box; refrigerate only if your kitchen is very warm.',
    pairsWith: ['confetti-celebration', 'strawberry-buttercream-cupcakes'],
    featured: false,
    collection: 'cupcakes',
    availability: 'available',
  },
  {
    id: 'cake-strawberry-buttercream-cupcakes',
    slug: 'strawberry-buttercream-cupcakes',
    name: 'Strawberry Buttercream Cupcakes',
    tagline: 'Fresh strawberry, vanilla crumb, blush buttercream',
    description:
      'Vanilla cupcakes folded with fresh strawberry pieces and topped with a generous swirl of strawberry buttercream. Blush-pink and full of fruit.',
    categories: ['cupcakes'],
    flavourProfile: 'fruity',
    basePrice: 48000,
    images: [
      { src: photo(photos.pinkCupcakes, 1200), alt: 'Strawberry cupcakes with pink frosting' },
      { src: photo(photos.mintCupcakes, 1200), alt: 'Pastel frosted cupcakes' },
    ],
    sizes: cupcakeSizes,
    eggOptions: eggOptions(6000),
    flavours: [
      { id: 'strawberry', label: 'Strawberry', delta: 0 },
      { id: 'vanilla', label: 'Vanilla bean', delta: 0 },
    ],
    addOns: cupcakeAddOns,
    badges: ['new'],
    rating: 4.7,
    reviewCount: 41,
    prepTimeHours: 24,
    allergens: ['Wheat', 'Dairy', 'Egg — unless eggless is selected'],
    care: 'Best within 24 hours. Keep cool and away from direct sun.',
    pairsWith: ['strawberry-dream', 'vanilla-bean-cupcakes'],
    featured: false,
    collection: 'cupcakes',
    availability: 'available',
  },
]

export const categories = [
  { id: 'all', label: 'All cakes' },
  { id: 'birthday', label: 'Birthday Cakes' },
  { id: 'chocolate', label: 'Chocolate Cakes' },
  { id: 'signature', label: 'Signature Creations' },
  { id: 'celebration', label: 'Celebration Cakes' },
  { id: 'cupcakes', label: 'Cupcakes' },
]

export const flavourProfiles = [
  { id: 'chocolate', label: 'Chocolate' },
  { id: 'fruity', label: 'Fruity' },
  { id: 'vanilla', label: 'Vanilla' },
  { id: 'coffee', label: 'Coffee' },
  { id: 'citrus', label: 'Citrus' },
]

export function getProductBySlug(slug) {
  return products.find((product) => product.slug === slug) ?? null
}

export function getProductById(id) {
  return products.find((product) => product.id === id) ?? null
}

export function getFeaturedProducts() {
  return products.filter((product) => product.featured)
}

export function getRelatedProducts(product) {
  if (!product) return []
  const bySlug = product.pairsWith
    ?.map((slug) => getProductBySlug(slug))
    .filter(Boolean)
    .slice(0, 2)
  if (bySlug?.length) return bySlug
  return products
    .filter((candidate) => candidate.id !== product.id && candidate.categories.some((c) => product.categories.includes(c)))
    .slice(0, 2)
}

export function getMinimumPrice(product) {
  return product.basePrice
}

export function getBadgeLabel(badge) {
  return standardBadges[badge] ?? badge
}
