import { ArrowRight } from 'lucide-react'
import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Button } from '../../design-system/components/buttons/Button'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { photo, photos } from '../data/images'

const steps = [
  {
    number: '01',
    title: 'Share the occasion',
    body: 'The date, the guest count and the feeling you want the cake to carry.',
  },
  {
    number: '02',
    title: 'Choose a direction',
    body: 'Themes, colours, flavours and up to three inspiration photographs.',
  },
  {
    number: '03',
    title: 'We sketch & quote',
    body: 'A considered design and a clear quotation within 24 hours, revisions included.',
  },
]

export function CustomCakeSection() {
  return (
    <Section gap="spacious" className="overflow-hidden">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-20">
          <Reveal className="relative">
            <div className="relative">
              <SmartImage
                src={photo(photos.berryTier, 1300)}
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
                  Custom atelier
                </span>
              </div>
            </div>
          </Reveal>

          <Reveal delay={0.08}>
            <Eyebrow rule>Made just for you</Eyebrow>
            <h2 className="mt-5 font-display text-section font-normal text-ink">
              Dream it.
              <br />
              We’ll bake it.
            </h2>
            <p className="mt-5 max-w-md text-[0.95rem] leading-[1.8] text-muted">
              A cake that’s uniquely yours, from the flavour to the smallest finishing detail.
              Tell us about the moment you’re planning and we’ll design something worth remembering.
            </p>

            <ol className="mt-8 space-y-5 border-t border-line/60 pt-7">
              {steps.map((step) => (
                <li key={step.number} className="flex gap-4">
                  <span className="pt-0.5 text-[0.6rem] tabular-nums tracking-[0.14em] text-brand">
                    {step.number}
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
                Create your custom cake
              </Button>
              <p className="text-[0.68rem] leading-relaxed text-muted">
                Quotes within 24 hours
                <br />
                Up to 3 reference photos
              </p>
            </div>
          </Reveal>
        </div>
      </Container>
    </Section>
  )
}
