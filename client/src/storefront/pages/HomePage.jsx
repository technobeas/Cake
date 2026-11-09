import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { HeroSection } from '../components/HeroSection'
import { ValueStrip } from '../components/ValueStrip'
import { CollectionsSection } from '../components/CollectionsSection'
import { BestsellersSection } from '../components/BestsellersSection'
import { CustomCakeSection } from '../components/CustomCakeSection'
import { StoryPreview } from '../components/StoryPreview'
import { GallerySection } from '../components/GallerySection'
import { TestimonialsSection } from '../components/TestimonialsSection'
import { NewsletterSection } from '../components/NewsletterSection'
import { ContactStrip } from '../components/ContactStrip'

export function HomePage() {
  useDocumentMeta(
    'The Cake Atelier — Handcrafted Cakes in Pune',
    'Handcrafted, small-batch cakes for life’s most meaningful celebrations. Order online for pickup or delivery in Pune.',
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
      <NewsletterSection />
      <ContactStrip />
    </>
  )
}
