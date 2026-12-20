import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { SectionHeading } from '../../design-system/components/typography/SectionHeading'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { ProductCard } from './ProductCard'
import { useCatalog } from '../lib/CatalogContext'
import { useStorefrontContent } from '../lib/content'

export function BestsellersSection() {
  const { getFeaturedProducts, loading, error } = useCatalog()
  const { homeSections } = useStorefrontContent()
  const products = getFeaturedProducts().slice(0, 4)

  return (
    <Section tone="sand" gap="normal" className="border-y border-line/45">
      <Container>
        <SectionHeading
          eyebrow={homeSections.bestsellers.eyebrow}
          title={homeSections.bestsellers.title}
          description={homeSections.bestsellers.description}
          link="/shop"
          linkLabel={homeSections.bestsellers.linkLabel}
        />

        <div className="mt-9 grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 lg:mt-12 lg:grid-cols-4">
          {loading
            ? Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="animate-pulse">
                  <div className="aspect-[4/5] rounded-md bg-line/40" />
                  <div className="mt-4 h-4 w-2/3 rounded-sm bg-line/50" />
                  <div className="mt-2 h-3 w-1/2 rounded-sm bg-line/40" />
                </div>
              ))
            : products.map((product, index) => (
                <Reveal key={product.id} delay={index * 0.05}>
                  <ProductCard product={product} priority={index < 2} />
                </Reveal>
              ))}
        </div>
        {error ? (
          <p className="mt-4 text-[0.75rem] text-danger">
            The collection is temporarily unavailable. Please refresh in a moment.
          </p>
        ) : null}
      </Container>
    </Section>
  )
}
