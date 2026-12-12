import { REDACTION_MODEL_LIST } from '@obiter/litura-inference/models'
import type { RedactionRun } from './types'

export function hostedDetectorLabel(run: RedactionRun) {
  if (run.detectionMode === 'heuristics+supplement')
    return 'Hosted detection · Limited coverage'
  if (run.detectionMode !== 'model+supplement') return 'Hosted detection'
  const repo = run.detectorVersion?.match(/(?:^|;)model=([^;@]+)@[^;]+/u)?.[1]
  const model = REDACTION_MODEL_LIST.find((entry) => entry.repoId === repo)
  return model ? 'Hosted detection · ' + model.label : 'Hosted detection'
}
