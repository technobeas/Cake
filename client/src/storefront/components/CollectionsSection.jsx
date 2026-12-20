import { Link } from '../lib/router'
import { ArrowUpRight } from 'lucide-react'
import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { SectionHeading } from '../../design-system/components/typography/SectionHeading'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { collections } from '../data/collections'
import { cn } from '../../design-system/utilities/cn'
import { useStorefrontContent } from '../lib/content'

export function CollectionsSection() {
  const { homeSections } = useStorefrontContent()
  return (
    <Section gap="normal">
      <Container>
        <SectionHeading
          eyebrow={homeSections.collections.eyebrow}
          title={homeSections.collections.title}
          description={homeSections.collections.description}
          link="/shop"
          linkLabel={homeSections.collections.linkLabel}
        />

        <div className="mt-9 grid grid-cols-2 gap-3 sm:gap-4 lg:mt-12 lg:grid-cols-4 lg:items-start lg:gap-5">
          {collections.map((collection, index) => (
            <Reveal key={collection.id} delay={index * 0.06} className={cn(collection.layout === 'wide' && 'lg:mt-12')}>
              <Link
                to={collection.href}
                className={cn(
                  'group relative block overflow-hidden rounded-md bg-sand',
                  'aspect-[4/5]',
                  collection.layout === 'tall' ? 'lg:aspect-[3/4]' : 'lg:aspect-[4/3.2]',
                )}
              >
                <SmartImage
                  src={collection.image}
                  alt={collection.alt}
                  className="absolute inset-0 h-full w-full"
                  imgClassName="transition-transform duration-[800ms] ease-editorial group-hover:scale-[1.04]"
                />

                <span
                  aria-hidden="true"
                  className="absolute inset-0"
                  style={{
                    backgroundImage:
                      'linear-gradient(to top, rgba(50,30,32,0.82), rgba(50,30,32,0.08) 55%, transparent)',
                  }}
                />

                <span className="absolute left-3 top-3 text-[0.55rem] tabular-nums tracking-[0.18em] text-canvas/60 sm:left-4 sm:top-4">
                  0{index + 1}
                </span>

                <div className="absolute inset-x-0 bottom-0 p-3.5 text-canvas sm:p-5">
                  <p className="text-[0.52rem] font-medium uppercase tracking-[0.18em] text-champagne/90">
                    {collection.subtitle}
                  </p>
                  <h3 className="mt-1.5 font-display text-[1.35rem] leading-[1.05] sm:text-[1.7rem]">
                    {collection.title}
                  </h3>
                  <p className="mt-1.5 hidden max-w-[17rem] text-[0.7rem] leading-relaxed text-canvas/65 sm:block">
                    {collection.description}
                  </p>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-[0.6rem] font-medium uppercase tracking-[0.16em] text-canvas/90">
                    Explore
                    <ArrowUpRight className="size-3.5 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </div>
      </Container>
    </Section>
  )
}
