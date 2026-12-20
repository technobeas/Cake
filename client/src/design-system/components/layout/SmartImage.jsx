import { useCallback, useState } from 'react'
import { cn } from '../../utilities/cn'

export function SmartImage({
  src,
  alt,
  className,
  imgClassName,
  loading = 'lazy',
  fetchPriority,
  decoding = 'async',
  sizes,
  onClick,
}) {
  // Track the exact source that finished loading instead of a boolean. A cached
  // image can finish before an effect runs, so an effect that resets the flag
  // can hide a loaded image for good.
  const [loadedSrc, setLoadedSrc] = useState(null)
  const loaded = !src || loadedSrc === src

  const bindRef = useCallback(
    (node) => {
      if (node?.complete) setLoadedSrc(src)
    },
    [src],
  )

  return (
    <span className={cn('relative block overflow-hidden bg-sand', className)}>
      {!loaded ? (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-sand" />
      ) : null}
      {src ? (
        <img
          ref={bindRef}
          src={src}
          alt={alt}
          loading={loading}
          decoding={decoding}
          fetchPriority={fetchPriority}
          sizes={sizes}
          onClick={onClick}
          onLoad={() => setLoadedSrc(src)}
          onError={() => setLoadedSrc(src)}
          className={cn('image-fade h-full w-full object-cover', imgClassName)}
          data-loaded={loaded}
          draggable="false"
        />
      ) : null}
    </span>
  )
}
