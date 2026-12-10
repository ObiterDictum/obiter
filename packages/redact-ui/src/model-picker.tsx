import { useEffect, useState } from 'react'
import {
  DEFAULT_REDACTION_MODEL_ID,
  isWebGpuAvailable,
  REDACTION_MODEL_LIST,
  type RedactionModelId,
} from '@obiter/litura-inference/models'

const STORAGE_KEY = 'obiter:redaction-model'

export function readStoredRedactionModel(): RedactionModelId {
  if (typeof window === 'undefined') return DEFAULT_REDACTION_MODEL_ID
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (raw === 'litura-17m' || raw === 'litura-32m' || raw === 'rampart') {
      return raw
    }
  } catch {
    return DEFAULT_REDACTION_MODEL_ID
  }
  return DEFAULT_REDACTION_MODEL_ID
}

export function storeRedactionModel(modelId: RedactionModelId): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, modelId)
  } catch {
    return
  }
}

export function RedactionModelPicker({
  value,
  onChange,
  disabled = false,
}: {
  value: RedactionModelId
  onChange: (modelId: RedactionModelId) => void
  disabled?: boolean
}) {
  const hasGpuApi = typeof navigator !== 'undefined' && 'gpu' in navigator
  const [webGpuReady, setWebGpuReady] = useState<boolean | null>(
    hasGpuApi ? null : false,
  )

  useEffect(() => {
    if (!hasGpuApi) return
    let active = true
    void isWebGpuAvailable().then((available) => {
      if (active) setWebGpuReady(available)
    })
    return () => {
      active = false
    }
  }, [hasGpuApi])

  const runtimeLabel =
    webGpuReady === null
      ? 'Checking on-device runtime…'
      : webGpuReady
        ? 'On-device WebGPU (FP16)'
        : 'On-device WASM (INT8)'

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          id="redaction-model-picker-label"
          className="text-item font-medium text-ink"
        >
          Detection model
        </span>
        <span className="text-caption text-subtle">{runtimeLabel}</span>
      </div>
      <div
        role="radiogroup"
        aria-labelledby="redaction-model-picker-label"
        className="grid gap-2 @pane-wide:grid-cols-3"
      >
        {REDACTION_MODEL_LIST.map((model) => {
          const selected = model.id === value
          const sizeMb =
            webGpuReady && model.webgpuDtype === 'fp16'
              ? model.fp16SizeMb
              : model.q8SizeMb
          return (
            <button
              key={model.id}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              onClick={() => onChange(model.id)}
              className={`flex flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                selected
                  ? 'border-brand bg-raised text-ink'
                  : 'border-line bg-surface text-ink hover:border-line-strong'
              } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
            >
              <div className="flex w-full items-baseline justify-between gap-2">
                <span className="text-item font-medium text-ink">
                  {model.label}
                </span>
                <span className="shrink-0 text-caption text-subtle">
                  {sizeMb.toFixed(1)} MB
                </span>
              </div>
              <span className="text-caption text-muted">
                {model.description}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
