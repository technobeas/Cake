import { photo, photos } from './images'

export const collections = [
  {
    id: 'chocolate-edit',
    title: 'The Chocolate Edit',
    subtitle: 'Rich, indulgent, unforgettable',
    description: 'Dark ganache, single-origin cocoa and just enough bitterness.',
    href: '/shop?category=chocolate',
    image: photo(photos.chocolateDripWhite, 1200),
    alt: 'Chocolate drip cake on a white cake stand',
    layout: 'tall',
  },
  {
    id: 'celebration',
    title: 'Celebration Cakes',
    subtitle: 'For the moments you keep',
    description: 'Birthdays, anniversaries, firsts and every joyful reason between.',
    href: '/shop?category=celebration',
    image: photo(photos.confettiCake, 1200),
    alt: 'Colourful confetti celebration cake',
    layout: 'wide',
  },
  {
    id: 'signature-creations',
    title: 'Signature Creations',
    subtitle: 'Our favourite handcrafted designs',
    description: 'Small-batch experiments that earned a permanent place on the menu.',
    href: '/shop?category=signature',
    image: photo(photos.orangeMirror, 1200),
    alt: 'Mirror-glazed orange cake on a ceramic plate',
    layout: 'wide',
  },
  {
    id: 'custom-atelier',
    title: 'Custom Atelier',
    subtitle: 'Your imagination, our creation',
    description: 'A cake designed with you, from the first sketch to the last petal.',
    href: '/custom-cakes',
    image: photo(photos.tieredRoses, 1200),
    alt: 'Tiered cake finished with blush roses',
    layout: 'tall',
  },
]
