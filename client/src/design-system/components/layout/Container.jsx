import { cn } from '../../utilities/cn'

export function Container({ as: Tag = 'div', narrow = false, className, children, ...props }) {
  return (
    <Tag className={cn(narrow ? 'container-narrow' : 'container-editorial', className)} {...props}>
      {children}
    </Tag>
  )
}
