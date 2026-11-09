import { brand } from './brand'
import { photo, photos } from './images'

export const story = {
  eyebrow: 'Our story',
  heading: 'Baked slowly, remembered longer.',
  intro:
    'The Cake Atelier began in a small Koregaon Park kitchen in 2016, with one oven, a stack of dog-eared recipe books and a stubborn belief that a cake should feel like it was made for one person.',
  paragraphs: [
    'Meera trained as a pastry chef in Mumbai and returned home wanting to make the kind of cakes she grew up with — generous, warm and entirely without shortcuts. Arjun handled the flowers, the boxes and the endless tasting sessions. The first order was a lemon cake for a neighbour’s anniversary. The second came from someone who had tasted it.',
    'A decade later, the studio is still small by design. We bake in limited batches, take only the number of orders our ovens and hands can do justice to, and finish every cake by hand. Nothing is pulled from a freezer. Nothing is decorated from a template.',
    'Our cakes are built around flavour first: real vanilla beans, single-origin cocoa, seasonal fruit from the market, and cream that is whipped the morning it is needed. The decoration follows the cake, never the other way around.',
    'We still write every message card ourselves. We still tie every box with the same burgundy ribbon. And we still believe the best part of a cake is the moment someone realises it was made especially for them.',
  ],
  quote: {
    text: 'A cake is a small piece of theatre. The best ones feel personal before the first slice is cut.',
    attribution: 'Meera Iyer, founder & pastry chef',
  },
  values: [
    {
      title: 'Small batch',
      body: 'We take a limited number of cakes each day so every one gets the time it deserves.',
    },
    {
      title: 'Real ingredients',
      body: 'Vanilla beans, cultured butter, seasonal fruit and couverture chocolate. No shortcuts.',
    },
    {
      title: 'Made by hand',
      body: 'Every tier is levelled, filled, crumb-coated and finished by a person, not a machine.',
    },
    {
      title: 'Considered',
      body: 'From the ribbon to the care card, everything is designed to make the moment feel complete.',
    },
  ],
  milestones: [
    { year: '2016', title: 'One oven, one neighbour’s anniversary', body: 'The first Cake Atelier cake leaves a home kitchen in Koregaon Park.' },
    { year: '2018', title: 'The chocolate truffle', body: 'A recipe trial becomes the cake that quietly becomes the house signature.' },
    { year: '2021', title: 'The custom atelier', body: 'We begin designing bespoke cakes with customers, from moodboard to final sketch.' },
    { year: '2024', title: 'A studio of our own', body: 'The atelier moves into its current studio, with room for tastings and a proper pastry bench.' },
    { year: '2026', title: 'Ten years of celebrations', body: 'More than 4,000 cakes, and still no shortcuts.' },
  ],
  images: {
    hero: photo(photos.bakeryCounter, 1600),
    detail: photo(photos.pastryCase, 1200),
    craft: photo(photos.chocolateDripWhite, 1000),
  },
  signature: 'Meera & Arjun',
  signatureNote: `Founders, ${brand.name}`,
}
