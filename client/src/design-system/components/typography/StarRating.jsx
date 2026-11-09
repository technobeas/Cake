import { Star } from 'lucide-react'
import { cn } from '../../utilities/cn'

export function StarRating({ rating = 0, count, size = 'sm', className, showValue = true, tone = 'dark' }) {
  const filled = Math.round(rating)
  const starSize = size === 'sm' ? 'size-3' : 'size-3.5'

  return (
    <span
      className={cn('inline-flex items-center gap-2', className)}
      aria-label={`Rated ${rating} out of 5${count ? ` from ${count} reviews` : ''}`}
    >
      <span aria-hidden="true" className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((star) => (
          <Star
            key={star}
            className={cn(
              starSize,
              star <= filled
                ? tone === 'light'
                  ? 'fill-champagne text-champagne'
                  : 'fill-brand text-brand'
                : tone === 'light'
                  ? 'fill-transparent text-canvas/25'
                  : 'fill-transparent text-line',
            )}
            strokeWidth={1.5}
          />
        ))}
      </span>
      {showValue ? (
        <span
          className={cn(
            'text-[0.7rem] tabular-nums',
            tone === 'light' ? 'text-canvas/60' : 'text-muted',
          )}
        >
          {rating.toFixed(1)}
          {count ? (
            <span className={tone === 'light' ? 'text-canvas/35' : 'text-muted/70'}> ({count})</span>
          ) : null}
        </span>
      ) : null}
    </span>
  )
}
