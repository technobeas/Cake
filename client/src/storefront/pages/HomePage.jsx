import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { HeroSection } from '../components/HeroSection'
import { ValueStrip } from '../components/ValueStrip'
import { CollectionsSection } from '../components/CollectionsSection'
import { BestsellersSection } from '../components/BestsellersSection'
import { CustomCakeSection } from '../components/CustomCakeSection'
import { StoryPreview } from '../components/StoryPreview'
import { GallerySection } from '../components/GallerySection'
import { TestimonialsSection } from '../components/TestimonialsSection'
import { ContactStrip } from '../components/ContactStrip'
import { useCatalog } from '../lib/CatalogContext'

export function HomePage() {
  const { shop } = useCatalog()
  useDocumentMeta(
    shop ? `${shop.name} — Handcrafted cakes` : 'Handcrafted cakes',
    shop?.description ||
      'Handcrafted, small-batch cakes for life’s most meaningful celebrations. Order online for pickup or delivery.',
  )

  return (
    <>
      <HeroSection />
      <ValueStrip />
      <CollectionsSection />
      <BestsellersSection />
      <CustomCakeSection />
      <StoryPreview />
      <GallerySection />
      <TestimonialsSection />
      <ContactStrip />
    </>
  )
}
