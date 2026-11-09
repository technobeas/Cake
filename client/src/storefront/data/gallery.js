import { photo, photos } from './images'

export const gallery = [
  {
    id: 'g1',
    src: photo(photos.tieredRoses, 1100),
    alt: 'Three-tier cake with blush roses in a bright studio',
    category: 'Cakes',
    caption: 'Rose garden, three tiers',
  },
  {
    id: 'g2',
    src: photo(photos.berryTier, 1100),
    alt: 'White celebration cake with berries and string lights',
    category: 'Cakes',
    caption: 'Berry cloud at golden hour',
  },
  {
    id: 'g3',
    src: photo(photos.pinkDrip, 900),
    alt: 'Pink drip cake on a pedestal',
    category: 'Cakes',
    caption: 'Strawberry dream',
  },
  {
    id: 'g4',
    src: photo(photos.chocolateDripWhite, 1100),
    alt: 'Chocolate drip cake on a white cake stand',
    category: 'Cakes',
    caption: 'The chocolate edit',
  },
  {
    id: 'g5',
    src: photo(photos.raspberrySlice, 1000),
    alt: 'Raspberry layer cake slice close up',
    category: 'Details',
    caption: 'Raspberry, rose, cream',
  },
  {
    id: 'g6',
    src: photo(photos.confettiCake, 900),
    alt: 'Confetti cake with colourful sprinkles',
    category: 'Cakes',
    caption: 'A little confetti',
  },
  {
    id: 'g7',
    src: photo(photos.mintCupcakes, 1100),
    alt: 'Cupcakes with mint and pink swirled buttercream',
    category: 'Details',
    caption: 'Cupcake afternoons',
  },
  {
    id: 'g8',
    src: photo(photos.orangeMirror, 1100),
    alt: 'Orange mirror glaze cake with candied orange',
    category: 'Cakes',
    caption: 'Blood orange, mirror glaze',
  },
  {
    id: 'g9',
    src: photo(photos.bakeryCounter, 1100),
    alt: 'Warm bakery counter filled with freshly baked bread',
    category: 'Studio',
    caption: 'The studio counter',
  },
  {
    id: 'g10',
    src: photo(photos.blackForest, 900),
    alt: 'Black forest cake with cherries',
    category: 'Cakes',
    caption: 'Black forest, cherries',
  },
  {
    id: 'g11',
    src: photo(photos.pinkCupcakes, 1100),
    alt: 'Pink frosted cupcakes with strawberries',
    category: 'Details',
    caption: 'Blush buttercream',
  },
  {
    id: 'g12',
    src: photo(photos.pastryCase, 1000),
    alt: 'Pastry case filled with freshly baked pastries',
    category: 'Studio',
    caption: 'Morning in the atelier',
  },
  {
    id: 'g13',
    src: photo(photos.tiramisu, 1100),
    alt: 'Tiramisu layers dusted with cocoa',
    category: 'Details',
    caption: 'Espresso and mascarpone',
  },
  {
    id: 'g14',
    src: photo(photos.pinkConeCake, 900),
    alt: 'Pink cake topped with an ice cream cone',
    category: 'Cakes',
    caption: 'A little whimsy',
  },
]

export const galleryCategories = ['All', 'Cakes', 'Details', 'Studio']
