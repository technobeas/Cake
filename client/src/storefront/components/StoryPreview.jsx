import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { Link } from '../lib/router'
import { ArrowUpRight } from 'lucide-react'
import { useStorefrontContent } from '../lib/content'
import { assetUrl } from '../lib/api'

export function StoryPreview() {
  const { story } = useStorefrontContent()

  return (
    <Section tone="paper" gap="normal" className="border-y border-line/50">
      <Container>
        <div className="grid items-center gap-10 lg:grid-cols-[0.92fr_1fr] lg:gap-20">
          <Reveal className="relative">
            <SmartImage
              src={story.images.detail ? assetUrl(story.images.detail) : story.images.detail}
              alt="The atelier pastry case in the morning light"
              className="aspect-[4/3.4] w-full rounded-md lg:aspect-[4/3.1]"
            />
            <div className="absolute -bottom-5 right-4 border border-line/70 bg-canvas px-4 py-3 shadow-soft sm:right-8">
              <p className="font-display text-xl leading-none text-ink">Our studio</p>
              <p className="mt-1 text-[0.55rem] uppercase tracking-[0.17em] text-muted">
                {story.signatureNote}
              </p>
            </div>
            <p
              aria-hidden="true"
              className="absolute -left-9 top-10 hidden text-[0.52rem] uppercase tracking-[0.3em] text-muted/50 xl:block"
              style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
            >
              A little sweetness goes a long way
            </p>
          </Reveal>

          <Reveal delay={0.08}>            <Eyebrow rule>{story.eyebrow}</Eyebrow>
            <h2 className="mt-5 max-w-lg font-display text-section font-normal text-ink">
              {story.heading}
            </h2>
            <div className="prose-editorial mt-5 max-w-lg">
              <p>{story.paragraphs[0]}</p>
              <p>{story.paragraphs[2]}</p>
            </div>

            <Ornament variant="flourish" className="mt-6" />

            <div className="mt-5 flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="font-editorial text-2xl italic text-brand">{story.signature}</p>
                <p className="mt-1 text-[0.62rem] uppercase tracking-[0.16em] text-muted">
                  {story.signatureNote}
                </p>
              </div>
              <Link
                to="/our-story"
                className="group inline-flex items-center gap-2 text-[0.68rem] font-medium uppercase tracking-[0.16em] text-ink transition-colors hover:text-brand"
              >
                <span className="link-underline">Read our story</span>
                <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </Reveal>
        </div>
      </Container>
    </Section>
  )
}
