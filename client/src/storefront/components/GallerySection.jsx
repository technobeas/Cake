import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { SectionHeading } from '../../design-system/components/typography/SectionHeading'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { GalleryGrid } from './GalleryGrid'
import { gallery } from '../data/gallery'

export function GallerySection() {
  return (
    <Section gap="normal">
      <Container>
        <SectionHeading
          eyebrow="From the atelier"
          title="A few recent celebrations."
          description="A little of what leaves our studio — the tiers, the details, and the flowers that made the final cut."
          link="/gallery"
          linkLabel="View the full gallery"
        />
        <Reveal className="mt-9 lg:mt-12">
          <GalleryGrid items={gallery.slice(0, 8)} />
        </Reveal>
      </Container>
    </Section>
  )
}
