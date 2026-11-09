import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Section } from '../../design-system/components/layout/Section'
import { GalleryGrid } from '../components/GalleryGrid'
import { Button } from '../../design-system/components/buttons/Button'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { gallery, galleryCategories } from '../data/gallery'
import { cn } from '../../design-system/utilities/cn'

export function GalleryPage() {
  useDocumentMeta(
    'Gallery — The Cake Atelier',
    'A gallery of handcrafted cakes, details and studio moments from The Cake Atelier in Pune.',
  )

  const [category, setCategory] = useState('All')

  const filtered =
    category === 'All' ? gallery : gallery.filter((item) => item.category === category)

  return (
    <div>
      <PageHeader
        eyebrow="The gallery"
        title="A room full of celebrations."
        description="Tiers, details and a few quiet studio moments. Every cake here left the atelier for someone’s particular day."
      />

      <Container className="py-8 sm:py-10">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter gallery by category">
            {galleryCategories.map((entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => setCategory(entry)}
                aria-pressed={category === entry}
                className={cn(
                  'rounded-full border px-4 py-1.5 text-[0.66rem] uppercase tracking-[0.1em] transition-colors',
                  category === entry
                    ? 'border-ink bg-ink text-canvas'
                    : 'border-line text-muted hover:border-ink/40 hover:text-ink',
                )}
              >
                {entry}
              </button>
            ))}
          </div>
          <p className="text-[0.66rem] uppercase tracking-[0.12em] text-muted">
            {filtered.length} {filtered.length === 1 ? 'image' : 'images'}
          </p>
        </div>

        <GalleryGrid items={filtered} />
      </Container>

      <Section tone="sand" gap="compact" className="border-y border-line/45">
        <Container>
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div>
              <Eyebrow rule>See something you love?</Eyebrow>
              <h2 className="mt-3 font-display text-section font-normal text-ink">
                Let’s make one for your moment.
              </h2>
              <p className="mt-2 max-w-lg text-[0.85rem] leading-relaxed text-muted">
                Many of these began as a reference photo and a conversation. Send us yours and we’ll
                sketch a design around it.
              </p>
            </div>
            <Button to="/custom-cakes" trailingIcon={ArrowRight}>
              Start a custom cake
            </Button>
          </div>
        </Container>
      </Section>
    </div>
  )
}
