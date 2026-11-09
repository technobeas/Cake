import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Lightbox } from '../../design-system/components/overlays/Lightbox'
import { cn } from '../../design-system/utilities/cn'

export function ProductGallery({ product }) {
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    setActive(0)
  }, [product?.id])

  const images = product?.images ?? []
  const image = images[active] ?? images[0]

  if (!image) return null

  const step = (direction) => {
    setActive((current) => (current + direction + images.length) % images.length)
  }

  return (
    <div>
      <div className="group relative overflow-hidden rounded-md bg-sand">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={image.src}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            <SmartImage
              src={image.src}
              alt={image.alt}
              className="aspect-[4/5] w-full sm:aspect-[4/4.6]"
              loading="eager"
              fetchPriority="high"
            />
          </motion.div>
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open image full screen"
          className="absolute right-4 top-4 flex size-9 items-center justify-center rounded-full bg-paper/85 text-ink shadow-soft backdrop-blur-sm transition-colors hover:bg-paper"
        >
          <Maximize2 className="size-4" strokeWidth={1.5} />
        </button>

        {images.length > 1 ? (
          <>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous product image"
              className="absolute left-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-paper/80 text-ink opacity-0 shadow-soft backdrop-blur-sm transition-opacity hover:bg-paper group-hover:opacity-100"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next product image"
              className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-paper/80 text-ink opacity-0 shadow-soft backdrop-blur-sm transition-opacity hover:bg-paper group-hover:opacity-100"
            >
              <ChevronRight className="size-4" />
            </button>
          </>
        ) : null}

        {images.length > 1 ? (
          <div className="absolute inset-x-0 bottom-4 flex justify-center gap-1.5">
            {images.map((entry, index) => (
              <button
                key={entry.src}
                type="button"
                onClick={() => setActive(index)}
                aria-label={`Show image ${index + 1}`}
                aria-current={active === index ? 'true' : undefined}
                className={cn(
                  'h-1 rounded-full transition-all duration-200',
                  active === index ? 'w-6 bg-ink' : 'w-1.5 bg-ink/30 hover:bg-ink/60',
                )}
              />
            ))}
          </div>
        ) : null}
      </div>

      {images.length > 1 ? (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((entry, index) => (
            <button
              key={entry.src}
              type="button"
              onClick={() => setActive(index)}
              aria-label={`View image ${index + 1}: ${entry.alt}`}
              aria-current={active === index ? 'true' : undefined}
              className={cn(
                'w-[4.5rem] shrink-0 overflow-hidden rounded-sm border-2 transition-[border-color,opacity]',
                active === index ? 'border-ink' : 'border-transparent opacity-60 hover:opacity-100',
              )}
            >
              <SmartImage src={entry.src} alt="" className="aspect-square w-full" />
            </button>
          ))}
        </div>
      ) : null}

      <Lightbox
        open={open}
        items={images}
        index={active}
        onClose={() => setOpen(false)}
        onIndexChange={setActive}
      />
    </div>
  )
}
