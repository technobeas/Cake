import { ArrowRight } from 'lucide-react'
import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Button } from '../../design-system/components/buttons/Button'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { photo, photos } from '../data/images'
import { useStorefrontContent } from '../lib/content'
import { assetUrl } from '../lib/api'

export function CustomCakeSection() {
  const { homeSections } = useStorefrontContent()
  const copy = homeSections.customCake
  const steps = homeSections.customSteps
  const image = copy.image ? assetUrl(copy.image) : photo(photos.berryTier, 1300)

  return (
    <Section gap="spacious" className="overflow-hidden">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
          <Reveal className="relative">
            <div className="relative">
              <SmartImage
                src={image}
                alt="Two-tier custom celebration cake with fresh berries"
                className="aspect-[4/4.4] w-full rounded-md"
              />
              <div className="absolute -bottom-6 -right-2 w-[9.5rem] overflow-hidden rounded-md border-4 border-canvas shadow-lift sm:-right-6 sm:w-[12rem]">
                <SmartImage
                  src={photo(photos.pinkConeCake, 500)}
                  alt="Whimsical pink cake with an ice cream cone decoration"
                  className="aspect-square w-full"
                />
              </div>
              <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-paper/85 px-3 py-1.5 backdrop-blur-sm">
                <Ornament variant="star" size={12} />
                <span className="text-[0.55rem] font-medium uppercase tracking-[0.16em] text-brand">
                  {copy.badge}
                </span>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <Eyebrow rule>{copy.eyebrow}</Eyebrow>
            <h2 className="mt-5 font-display text-section font-normal text-ink">
              {copy.titleLine1}
              <br />
              {copy.titleLine2}
            </h2>
            <p className="mt-5 max-w-md text-[0.95rem] leading-[1.8] text-muted">
              {copy.description}
            </p>

            <ol className="mt-8 space-y-5 border-t border-line/60 pt-7">
              {steps.map((step, index) => (
                <li key={`${step.title}-${index}`} className="flex gap-4">
                  <span className="pt-0.5 text-[0.6rem] tabular-nums tracking-[0.14em] text-brand">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div>
                    <p className="text-[0.82rem] font-medium text-ink">{step.title}</p>
                    <p className="mt-1 max-w-sm text-[0.78rem] leading-relaxed text-muted">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Button to="/custom-cakes" trailingIcon={ArrowRight}>
                {copy.buttonLabel}
              </Button>
              <p className="text-[0.68rem] leading-relaxed text-muted">
                {copy.noteLine1}
                <br />
                {copy.noteLine2}
              </p>
            </div>
          </Reveal>
        </div>
      </Container>
    </Section>
  )
}
