import { cn } from '../../utilities/cn'

export function Ornament({ variant = 'star', className, size = 18 }) {
  if (variant === 'flourish') {
    return (
      <svg
        aria-hidden="true"
        width={size * 3}
        height={size}
        viewBox="0 0 54 18"
        fill="none"
        className={cn('text-champagne', className)}
      >
        <path
          d="M1 12C10 12 14 4 22 4c6 0 7 6 1 6-5 0-4-7 3-7 8 0 13 8 27 8"
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
        />
        <circle cx="27" cy="10" r="1.6" fill="currentColor" />
      </svg>
    )
  }

  if (variant === 'dot') {
    return (
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 18 18" className={className}>
        <circle cx="9" cy="9" r="2" fill="currentColor" />
        <circle cx="9" cy="9" r="7" stroke="currentColor" strokeOpacity="0.35" fill="none" />
      </svg>
    )
  }

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={cn('text-champagne', className)}
    >
      <path
        d="M12 2c.7 6 2.8 8.4 9 10-6.2 1.6-8.3 4-9 10-.7-6-2.8-8.4-9-10 6.2-1.6 8.3-4 9-10Z"
        stroke="currentColor"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  )
}
