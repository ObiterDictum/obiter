import type { ReactNode } from 'react'
import { cn } from '@obiter/ui'

export function LegislationNotice({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  if (!children) return null
  return (
    <p
      role="note"
      className={cn('text-meta leading-relaxed text-ink', className)}
    >
      {children}
    </p>
  )
}
