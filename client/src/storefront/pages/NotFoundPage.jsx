import { ArrowRight } from 'lucide-react'
import { useDocumentMeta } from '../../design-system/hooks/useDocumentMeta'
import { Container } from '../../design-system/components/layout/Container'
import { Eyebrow } from '../../design-system/components/typography/Eyebrow'
import { Button } from '../../design-system/components/buttons/Button'
import { Ornament } from '../../design-system/components/layout/Ornament'

export function NotFoundPage() {
  useDocumentMeta('Page not found — The Cake Atelier')

  return (
    <Container className="flex min-h-[62dvh] flex-col items-center justify-center py-20 text-center">
      <Ornament variant="star" size={26} />
      <Eyebrow className="mt-5">Page not found</Eyebrow>
      <p className="mt-3 font-display text-[clamp(5rem,14vw,9rem)] leading-none text-brand">404</p>
      <h1 className="mt-2 font-display text-[clamp(1.8rem,4vw,2.8rem)] font-normal text-ink">
        This page has gone missing.
      </h1>
      <p className="mt-3 max-w-md text-[0.9rem] leading-relaxed text-muted">
        The cake hasn’t. It’s probably in the collection, or waiting to be imagined in the custom
        atelier.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Button to="/shop" trailingIcon={ArrowRight}>
          Shop the collection
        </Button>
        <Button to="/" variant="outline">
          Return home
        </Button>
      </div>
    </Container>
  )
}
