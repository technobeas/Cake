import { Section } from '../../design-system/components/layout/Section'
import { Container } from '../../design-system/components/layout/Container'
import { SectionHeading } from '../../design-system/components/typography/SectionHeading'
import { StarRating } from '../../design-system/components/typography/StarRating'
import { Reveal } from '../../design-system/components/layout/Reveal'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { useStorefrontContent } from '../lib/content'

export function TestimonialsSection() {
  const { testimonials } = useStorefrontContent()
  if (!testimonials.items.length) return null

  return (
    <Section tone="ink" gap="normal">
      <Container>
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            tone="light"
            eyebrow={testimonials.eyebrow}
            title={testimonials.title}
            description={testimonials.description}
          />

          <div className="flex shrink-0 items-center gap-4 border-l border-canvas/15 pl-5">
            <p className="font-display text-4xl leading-none text-canvas">{testimonials.rating}</p>
            <div>
              <StarRating rating={testimonials.rating} tone="light" showValue={false} />
              <p className="mt-1 text-[0.62rem] uppercase tracking-[0.13em] text-canvas/50">
                {testimonials.reviewsLabel}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:mt-12 lg:gap-4">
          {testimonials.items.map((testimonial, index) => (
            <Reveal key={`${testimonial.name}-${index}`} delay={index * 0.05}>
              <figure className="flex h-full flex-col rounded-md border border-canvas/12 bg-white/[0.035] p-5 sm:p-7">
                <div className="flex items-center justify-between gap-3">
                  <StarRating rating={testimonial.rating} tone="light" showValue={false} />
                  <Ornament variant="star" size={14} className="text-champagne/50" />
                </div>
                <blockquote className="mt-4 flex-1 font-display text-[1.25rem] leading-[1.35] text-canvas/90 sm:text-[1.4rem]">
                  “{testimonial.quote}”
                </blockquote>
                <figcaption className="mt-5 border-t border-canvas/12 pt-4">
                  <p className="text-[0.72rem] font-medium uppercase tracking-[0.12em] text-canvas/85">
                    {testimonial.name}
                  </p>
                  <p className="mt-1 text-[0.68rem] text-canvas/45">
                    {testimonial.context} · {testimonial.occasion}
                  </p>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </Container>
    </Section>
  )
}
