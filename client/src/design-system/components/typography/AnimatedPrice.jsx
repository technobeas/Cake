import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { formatINR } from '../../utilities/money'
import { cn } from '../../utilities/cn'

export function AnimatedPrice({ value, className, decimals = false }) {
  const reduceMotion = useReducedMotion()
  const label = formatINR(value, { decimals })

  if (reduceMotion) {
    return <span className={cn('tabular-nums', className)}>{label}</span>
  }

  return (
    <span className="relative inline-flex overflow-hidden tabular-nums">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={label}
          initial={{ y: 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -10, opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 0.61, 0.36, 1] }}
          className={cn('inline-block', className)}
        >
          {label}
        </motion.span>
      </AnimatePresence>
    </span>
  )
}
