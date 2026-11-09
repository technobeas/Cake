import { Badge } from './Badge'
import { badgeLabels } from '../../../storefront/data/products'

const badgeTones = {
  bestseller: 'brand',
  new: 'neutral',
  limited: 'champagne',
  signature: 'ink',
  preorder: 'sand',
}

export function ProductBadge({ type, className }) {
  const label = badgeLabels[type]
  if (!label) return null
  return (
    <Badge tone={badgeTones[type] ?? 'neutral'} className={className}>
      {label}
    </Badge>
  )
}
