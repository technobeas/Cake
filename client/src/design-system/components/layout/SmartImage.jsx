import { useEffect, useState } from 'react'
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
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    setLoaded(false)
  }, [src])

  return (
    <span className={cn('relative block overflow-hidden bg-sand', className)}>
      {!loaded ? (
        <span aria-hidden="true" className="absolute inset-0 animate-pulse bg-sand" />
      ) : null}
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding={decoding}
        fetchPriority={fetchPriority}
        sizes={sizes}
        onClick={onClick}
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={cn('image-fade h-full w-full object-cover', imgClassName)}
        data-loaded={loaded}
        draggable="false"
      />
    </span>
  )
}
