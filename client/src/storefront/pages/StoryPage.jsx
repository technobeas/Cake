import { Link } from '../lib/router'
import { ArrowRight } from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { PageHeader } from '../../design-system/components/layout/PageHeader'
import { Container } from '../../design-system/components/layout/Container'
import { Section } from '../../design-system/components/layout/Section'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Button } from '../../design-system/components/buttons/Button'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { useStorefrontContent } from '../lib/content'
import { assetUrl } from '../lib/api'

export function StoryPage() {
  const { story } = useStorefrontContent()
  useDocumentMeta(
    `${story.heading} — The Cake Atelier`,
    story.intro,
  )

  return (
    <div>
      <PageHeader
        eyebrow={story.eyebrow}
        title={story.heading}
        description={story.intro}
      />

      <Container className="py-8 sm:py-10">
        <Reveal>
          <figure>
            <SmartImage
              src={story.images.hero ? assetUrl(story.images.hero) : story.images.hero}
              alt="The Cake Atelier studio counter in warm morning light"
              className="aspect-[16/9] w-full rounded-md sm:aspect-[16/7]"
              loading="eager"
              fetchPriority="high"
            />
            <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.65rem] uppercase tracking-[0.14em] text-muted">
              <span>The studio, before service</span>
              <span>Koregaon Park · Pune</span>
            </figcaption>
          </figure>
        </Reveal>

        <div className="mt-14 grid gap-10 lg:grid-cols-[1.1fr_0.8fr] lg:gap-20">
          <Reveal>
            <Eyebrow rule>How we began</Eyebrow>
            <div className="prose-editorial mt-5 max-w-2xl">
              {story.paragraphs.slice(0, 2).map((paragraph) => (
                <p key={paragraph.slice(0, 24)}>{paragraph}</p>
              ))}
            </div>
          </Reveal>

          <Reveal delay={0.08} className="relative">
            <SmartImage
              src={story.images.craft ? assetUrl(story.images.craft) : story.images.craft}
              alt="A chocolate cake being finished by hand"
              className="aspect-[4/4.2] w-full rounded-md"
            />
            <div className="absolute -bottom-6 -left-3 max-w-[13rem] border border-line/70 bg-canvas p-4 shadow-soft sm:-left-6">
              <Ornament variant="star" size={16} />
              <p className="mt-2 font-editorial text-lg italic leading-snug text-ink">
                “No shortcuts. No freezers. No templates.”
              </p>
              <p className="mt-2 text-[0.58rem] uppercase tracking-[0.14em] text-muted">
                The house rule
              </p>
            </div>
          </Reveal>
        </div>
      </Container>

      <Section tone="sand" gap="compact" className="mt-10 border-y border-line/45">
        <Container>
          <div className="mx-auto max-w-3xl text-center">
            <Ornament variant="flourish" className="mx-auto" />
            <blockquote className="mt-5 font-editorial text-[clamp(1.6rem,3.4vw,2.4rem)] italic leading-[1.3] text-ink">
              “{story.quote.text}”
            </blockquote>
            <p className="mt-5 text-[0.62rem] uppercase tracking-[0.18em] text-muted">
              {story.quote.attribution}
            </p>
          </div>
        </Container>
      </Section>

      <Section gap="normal">
        <Container>
          <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-20">
            <Reveal>
              <SmartImage
                src={story.images.detail ? assetUrl(story.images.detail) : story.images.detail}
                alt="Pastries in the atelier display case"
                className="aspect-[4/5] w-full rounded-md"
              />
            </Reveal>
            <Reveal delay={0.08}>
              <Eyebrow rule>What we believe</Eyebrow>
              <h2 className="mt-5 font-display text-section font-normal text-ink">
                Four small promises.
              </h2>
              <div className="mt-7 divide-y divide-line/60 border-t border-line/60">
                {story.values.map((value, index) => (
                  <div key={value.title} className="flex gap-5 py-5">
                    <span className="pt-1 text-[0.6rem] tabular-nums tracking-[0.14em] text-brand">
                      0{index + 1}
                    </span>
                    <div>
                      <h3 className="text-[0.9rem] font-medium text-ink">{value.title}</h3>
                      <p className="mt-1 max-w-md text-[0.8rem] leading-relaxed text-muted">
                        {value.body}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </Reveal>
          </div>
        </Container>
      </Section>

      {story.milestones.length ? (
        <Section tone="paper" gap="normal" className="border-y border-line/50">
          <Container>
            <Eyebrow rule>A decade, briefly</Eyebrow>
            <h2 className="mt-4 font-display text-section font-normal text-ink">
              The milestones that shaped us.
            </h2>

            <ol className="mt-9 grid gap-6 border-t border-line/60 pt-7 sm:grid-cols-2 lg:grid-cols-5 lg:gap-4">
              {story.milestones.map((milestone, index) => (
                <Reveal key={`${milestone.year}-${milestone.title}`} delay={index * 0.04} as="li">
                  <p className="font-display text-3xl leading-none text-brand">{milestone.year}</p>
                  <p className="mt-3 text-[0.8rem] font-medium text-ink">{milestone.title}</p>
                  <p className="mt-1 text-[0.72rem] leading-relaxed text-muted">{milestone.body}</p>
                </Reveal>
              ))}
            </ol>
          </Container>
        </Section>
      ) : null}

      <Section gap="normal">
        <Container>
          <div className="grid items-center gap-8 rounded-md border border-line/60 bg-sand/35 p-7 sm:p-10 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <Eyebrow rule>Come taste it</Eyebrow>
              <h2 className="mt-4 font-display text-section font-normal text-ink">
                The story continues in cake form.
              </h2>
              <p className="mt-3 max-w-lg text-[0.85rem] leading-relaxed text-muted">
                Browse the collection, or bring us an idea that hasn’t been baked yet. Either way,
                it starts with a conversation and a little butter.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 lg:justify-end">
              <Button to="/shop" trailingIcon={ArrowRight}>
                Shop the collection
              </Button>
              <Button to="/custom-cakes" variant="outline">
                Custom cakes
              </Button>
            </div>
          </div>

          <p className="mt-6 text-center text-[0.7rem] text-muted">
            Want the full picture?{' '}
            <Link to="/gallery" className="text-brand underline-offset-4 hover:underline">
              See the gallery
            </Link>{' '}
            or{' '}
            <Link to="/contact" className="text-brand underline-offset-4 hover:underline">
              visit the studio
            </Link>
            .
          </p>
        </Container>
      </Section>
    </div>
  )
}
