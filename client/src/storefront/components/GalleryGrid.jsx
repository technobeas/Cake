import { useState } from 'react'
import { Maximize2 } from 'lucide-react'
import { SmartImage } from '../../design-system/components/layout/SmartImage'
import { Lightbox } from '../../design-system/components/overlays/Lightbox'
import { cn } from '../../design-system/utilities/cn'

const aspects = [
  'aspect-[3/4]',
  'aspect-square',
  'aspect-[4/5]',
  'aspect-[4/3]',
  'aspect-[3/4]',
  'aspect-[4/5]',
]

export function GalleryGrid({ items, className }) {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)

  function openAt(nextIndex) {
    setIndex(nextIndex)
    setOpen(true)
  }

  return (
    <>
      <div className={cn('masonry', className)}>
        {items.map((item, itemIndex) => (
          <div key={item.id} className="masonry-item">
            <button
              type="button"
              onClick={() => openAt(itemIndex)}
              aria-label={`Open image: ${item.caption || item.alt}`}
              className="group relative block w-full overflow-hidden rounded-md bg-sand text-left"
            >
              <SmartImage
                src={item.src}
                alt={item.alt}
                className={cn('w-full', aspects[itemIndex % aspects.length])}
                imgClassName="transition-transform duration-[800ms] ease-editorial group-hover:scale-[1.04]"
              />
              <span
                aria-hidden="true"
                className="absolute inset-0 bg-ink/0 transition-colors duration-300 group-hover:bg-ink/25"
              />
              <span
                className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 opacity-100 transition-opacity duration-300 sm:opacity-0 sm:group-hover:opacity-100"
                style={{
                  backgroundImage:
                    'linear-gradient(to top, rgba(50,30,32,0.72), transparent)',
                }}
              >
                <span className="text-[0.72rem] text-canvas/90">{item.caption}</span>
                <Maximize2 className="size-3.5 shrink-0 text-canvas/70" />
              </span>
            </button>
          </div>
        ))}
      </div>

      <Lightbox
        open={open}
        items={items}
        index={index}
        onClose={() => setOpen(false)}
        onIndexChange={setIndex}
      />
    </>
  )
}
