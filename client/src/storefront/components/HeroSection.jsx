import { Link } from '../lib/router'
import { ArrowDown, ArrowRight, ArrowUpRight } from 'lucide-react'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { StarRating } from '../../design-system/components/typography/StarRating'
import { Button } from '../../design-system/components/buttons/Button'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Ornament } from '../../design-system/components/layout/Ornament'
import { productPath } from '../../lib/tenant'
import { photo, photos } from '../data/images'
import { useStorefrontContent } from '../lib/content'
import { assetUrl } from '../lib/api'

export function HeroSection() {
  const { home, homeSections } = useStorefrontContent()
  const proof = homeSections.proof
  const heroImage = home.heroImage ? assetUrl(home.heroImage) : photo(photos.tieredRoses, 1500)

  return (
    <section className="relative overflow-hidden">
      <div className="container-editorial">
        <div className="grid items-center gap-10 pb-[clamp(2.5rem,5vw,4rem)] pt-[clamp(2rem,4vw,3.5rem)] lg:grid-cols-[1.02fr_1fr] lg:gap-16 lg:pb-20 lg:pt-14">
          <div className="order-2 lg:order-1 lg:pr-4">
            <Eyebrow rule>{home.eyebrow}</Eyebrow>

            <h1 className="mt-6 font-display text-hero font-normal text-ink">
              {home.heading}
              <br />
              <span className="font-editorial italic text-brand">{home.headingAccent}</span>
            </h1>

            <p className="mt-6 max-w-md text-[0.98rem] leading-[1.8] text-muted">
              {home.description}
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Button to="/shop" size="lg" trailingIcon={ArrowRight}>
                {home.primaryLabel}
              </Button>
              <Button to="/custom-cakes" variant="outline" size="lg">
                {home.secondaryLabel}
              </Button>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line/60 pt-6">
              <div>
                <StarRating rating={proof.rating} size="md" showValue={false} />
                <p className="mt-1.5 text-[0.7rem] text-muted">
                  {proof.reviewsLabel}
                </p>
              </div>
              <span aria-hidden="true" className="hidden h-8 w-px bg-line/70 sm:block" />
              <p className="text-[0.7rem] leading-relaxed text-muted">
                {proof.cakesLine1}
                <br />
                {proof.cakesLine2}
              </p>
            </div>
          </div>

          <div className="relative order-1 lg:order-2">
            <div className="relative mx-auto max-w-[34rem] lg:ml-auto lg:mr-0">
              <p
                aria-hidden="true"
                className="absolute -left-9 top-12 hidden text-[0.55rem] uppercase tracking-[0.34em] text-muted/55 xl:block"
                style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
              >
                Handcrafted · Small batch · Pune
              </p>

              <SmartImage
                src={heroImage}
                alt="Celebration cake finished by hand"
                className="aspect-[4/5] w-full rounded-md shadow-soft lg:aspect-[4/4.85]"
                imgClassName="object-center"
                loading="eager"
                fetchPriority="high"
              />

              <div className="absolute -right-3 top-6 hidden size-[5.5rem] flex-col items-center justify-center gap-1 rounded-full border border-brand/25 bg-canvas/85 text-center backdrop-blur-sm sm:flex lg:-right-6">
                <Ornament variant="star" size={14} />
                <span className="text-[0.48rem] font-medium uppercase leading-[1.35] tracking-[0.16em] text-brand">
                  Baked
                  <br />
                  by hand
                </span>
              </div>

              <Link
                to={productPath('chocolate-truffle')}
                className="group absolute -bottom-5 left-3 flex w-[15.5rem] items-center gap-3 rounded-md border border-line/70 bg-paper/95 p-3 shadow-lift backdrop-blur-sm transition-transform duration-300 ease-editorial hover:-translate-y-0.5 sm:-left-6 sm:p-3.5"
              >
                <SmartImage
                  src={photo(photos.chocolateDripWhite, 320)}
                  alt="Chocolate truffle cake"
                  className="size-14 shrink-0 rounded-sm"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-[0.52rem] font-medium uppercase tracking-[0.17em] text-brand">
                    The house favourite
                  </span>
                  <span className="mt-0.5 block font-display text-lg leading-tight text-ink">
                    Chocolate Truffle
                  </span>
                  <span className="mt-0.5 block text-[0.66rem] text-muted">From ₹700 · serves 4–6</span>
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-muted transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </div>

            <div className="mt-12 flex items-center justify-end gap-2 text-[0.58rem] uppercase tracking-[0.22em] text-muted/60 lg:mt-10">
              <span>Scroll to explore</span>
              <ArrowDown className="size-3.5" />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
