import { useId, useState } from 'react'
import { Plus } from 'lucide-react'
import { cn } from '../../utilities/cn'

export function AccordionItem({ title, children, defaultOpen = false, className, meta }) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()

  return (
    <div className={cn('border-b border-line/65', className)}>
      <h3>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          id={`${id}-button`}
          className="flex w-full items-center justify-between gap-4 py-4 text-left transition-colors hover:text-brand"
        >
          <span className="flex items-baseline gap-3">
            <span className="text-[0.82rem] font-medium text-ink">{title}</span>
            {meta ? <span className="text-[0.7rem] text-muted">{meta}</span> : null}
          </span>
          <Plus
            aria-hidden="true"
            className={cn(
              'size-4 shrink-0 text-muted transition-transform duration-300 ease-editorial',
              open && 'rotate-45 text-brand',
            )}
            strokeWidth={1.5}
          />
        </button>
      </h3>

      <div
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-button`}
        className="accordion-panel"
        data-open={open}
      >
        <div>
          <div className="pb-5 pr-8 text-[0.82rem] leading-relaxed text-muted">{children}</div>
        </div>
      </div>
    </div>
  )
}
