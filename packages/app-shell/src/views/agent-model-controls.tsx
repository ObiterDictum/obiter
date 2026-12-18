import type { AgentAvailableModel, AgentThinkingLevel } from '@obiter/contracts'
import { Fragment, useState } from 'react'
import {
  Badge,
  Popover,
  PopoverPortal,
  PopoverPopup,
  PopoverPositioner,
  PopoverTrigger,
  cn,
} from '@obiter/ui'
import { CaretDown, Check } from '@obiter/ui/icons'
import {
  offersThinking,
  shortModelLabel,
  thinkingForModel,
  thinkingPillLabel,
} from '../agent-models'
import { ThinkingChoice } from './agent-thinking-choice'

export function AgentModelControls({
  models,
  model,
  thinking,
  disabled,
  compact,
  onChange,
}: {
  models: AgentAvailableModel[]
  model: AgentAvailableModel
  thinking: AgentThinkingLevel
  disabled: boolean
  compact: boolean
  onChange: (model: string, thinking: AgentThinkingLevel) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className={cn(
          'inline-flex min-w-0 items-center gap-1 rounded-pill border border-line text-muted hover:bg-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-45',
          compact ? 'h-6 px-2 text-caption' : 'h-7 px-2.5 text-meta',
        )}
      >
        <span className="truncate">
          {shortModelLabel(model.label)} · {thinkingPillLabel(thinking)}
        </span>
        {model.provider === 'ollama' ? (
          <Badge tone="success" className="px-1.5 py-0">
            Local
          </Badge>
        ) : null}
        <CaretDown size={12} aria-hidden className="shrink-0" />
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverPositioner side="bottom" align="start" sideOffset={8}>
          <PopoverPopup
            aria-label="Model and thinking"
            className="flex w-72 flex-col p-2"
          >
            <div
              role="radiogroup"
              aria-label="Model"
              className="flex max-h-80 flex-col overflow-y-auto"
            >
              {[...models]
                .sort((a, b) =>
                  a.group === 'Obiter'
                    ? -1
                    : b.group === 'Obiter'
                      ? 1
                      : (a.group ?? 'Anthropic').localeCompare(
                          b.group ?? 'Anthropic',
                        ),
                )
                .map((option, index, ordered) => {
                  const selected = option.id === model.id
                  return (
                    <Fragment key={option.id}>
                      {index === 0 ||
                      ordered[index - 1]?.group !== option.group ? (
                        <span className="px-2 pb-1 pt-2 text-caption text-muted">
                          {option.group ?? 'Anthropic'}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          onChange(
                            option.id,
                            thinkingForModel(option, thinking),
                          )
                          setOpen(false)
                        }}
                        className={cn(
                          'flex items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-ring',
                          selected && 'bg-brand-soft',
                        )}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span className="flex items-center gap-1.5 text-item text-ink">
                            <span className="truncate">
                              {shortModelLabel(option.label)}
                            </span>
                            {option.provider === 'ollama' ? (
                              <Badge tone="success" className="px-1.5 py-0">
                                Local
                              </Badge>
                            ) : null}
                          </span>
                          {option.description !== option.group ? (
                            <span className="text-caption text-muted">
                              {option.description}
                            </span>
                          ) : null}
                        </span>
                        {selected ? (
                          <Check
                            size={14}
                            weight="bold"
                            aria-hidden
                            className="ml-auto shrink-0 text-brand"
                          />
                        ) : null}
                      </button>
                    </Fragment>
                  )
                })}
            </div>
            {offersThinking(model) ? (
              <>
                <span aria-hidden className="my-1 h-px bg-line" />
                <div className="flex items-center gap-3 px-2 py-1.5">
                  <span className="text-item text-ink">Thinking</span>
                  <ThinkingChoice
                    label="Thinking"
                    className="ml-auto"
                    levels={model.thinkingLevels}
                    value={thinking}
                    onChange={(level) => onChange(model.id, level)}
                  />
                </div>
              </>
            ) : null}
          </PopoverPopup>
        </PopoverPositioner>
      </PopoverPortal>
    </Popover>
  )
}
