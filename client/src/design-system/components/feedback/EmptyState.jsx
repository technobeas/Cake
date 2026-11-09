import { cn } from '../../utilities/cn'

export function EmptyState({ icon: Icon, title, description, action, className, compact = false }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center text-center',
        compact ? 'px-4 py-10' : 'px-6 py-16',
        className,
      )}
    >
      {Icon ? (
        <span className="mb-5 flex size-12 items-center justify-center rounded-full border border-line/80 bg-paper text-brand">
          <Icon className="size-5" strokeWidth={1.5} />
        </span>
      ) : null}
      <h3 className="font-display text-2xl font-normal text-ink">{title}</h3>
      {description ? (
        <p className="mt-2 max-w-sm text-[0.85rem] leading-relaxed text-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  )
}
