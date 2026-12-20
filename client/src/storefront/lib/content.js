import { useCatalog } from './CatalogContext'
import { story as editorialStory } from '../data/story'
import { gallery as editorialGallery } from '../data/gallery'
import { homeSections as editorialHomeSections } from '../data/homeSections'

/**
 * Storefront copy is tenant content when the studio has saved it, and falls
 * back to the original editorial copy for bakeries that have not opened the
 * content desk yet. Keeping one accessor means every page renders the same
 * announcement, hero, story and gallery.
 */
export function resolveStorefrontContent(shop) {
  const content = shop?.content
  const savedStory = content?.story
  const savedGallery = content?.gallery

  const story = savedStory
    ? {
        ...editorialStory,
        ...savedStory,
        quote: { ...editorialStory.quote, ...(savedStory.quote ?? {}) },
        images: { ...editorialStory.images, ...(savedStory.images ?? {}) },
        values: savedStory.values?.length ? savedStory.values : editorialStory.values,
        milestones: savedStory.milestones?.length
          ? savedStory.milestones
          : editorialStory.milestones,
      }
    : editorialStory

  const galleryItems = savedGallery?.items?.length ? savedGallery.items : editorialGallery

  return {
    announcement:
      content?.announcement ?? {
        enabled: true,
        link: '/shop',
        messages: ['Handcrafted for your special moments'],
      },
    home:
      content?.home ?? {
        eyebrow: 'Handcrafted in small batches',
        heading: 'Made to be',
        headingAccent: 'remembered.',
        description:
          'Handcrafted cakes, thoughtfully created for your most beautiful celebrations. Small-batch, seasonal and finished by hand.',
        primaryLabel: 'Discover the collection',
        secondaryLabel: 'Create a custom cake',
        heroImage: '',
      },
    story,
    gallery: {
      heading: savedGallery?.heading || 'A few recent celebrations.',
      description:
        savedGallery?.description ||
        'A little of what leaves our studio — the tiers, the details, and the flowers that made the final cut.',
      items: galleryItems,
      categories: ['All', ...new Set(galleryItems.map((item) => item.category).filter(Boolean))],
    },
    testimonials:
      content?.testimonials ?? {
        eyebrow: 'Kind words',
        title: 'Celebrations, remembered.',
        description: 'A few notes from the people who took a cake home.',
        rating: 0,
        reviewsLabel: '',
        items: [],
      },
    homeSections: content?.homeSections ?? editorialHomeSections,
  }
}

export function useStorefrontContent() {
  const { shop } = useCatalog()
  return resolveStorefrontContent(shop)
}
