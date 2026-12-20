import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { SectionHeading } from '../../design-system/components/typography/SectionHeading'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { GalleryGrid } from './GalleryGrid'
import { useStorefrontContent } from '../lib/content'

export function GallerySection() {
  const { gallery } = useStorefrontContent()
  if (!gallery.items.length) return null

  return (
    <Section gap="normal">
      <Container>
        <SectionHeading
          eyebrow="From the atelier"
          title={gallery.heading}
          description={gallery.description}
          link="/gallery"
          linkLabel="View the full gallery"
        />
        <Reveal className="mt-9 lg:mt-12">
          <GalleryGrid items={gallery.items.slice(0, 8)} />
        </Reveal>
      </Container>
    </Section>
  )
}
