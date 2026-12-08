import { cn } from '@obiter/ui'
import type { ReactNode } from 'react'

export interface SegmentedOption<Value extends string> {
  value: Value
  label: string
  icon?: ReactNode
}

export function SegmentedControl<Value extends string>({
  label,
  value,
  options,
  onChange,
  className,
  disabled = false,
}: {
  label: string
  value: Value
  options: SegmentedOption<Value>[]
  onChange: (value: Value) => void
  className?: string
  disabled?: boolean
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'inline-flex max-w-full items-center gap-1 rounded-md bg-fill p-1',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex h-7 items-center justify-center gap-1 rounded-sm px-2 text-caption whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-45',
              'transition-[color,background-color,box-shadow] duration-150',
              active
                ? 'bg-raised font-medium text-ink shadow-sm ring-1 ring-brand/40'
                : 'text-subtle hover:text-ink',
            )}
          >
            {option.icon}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
