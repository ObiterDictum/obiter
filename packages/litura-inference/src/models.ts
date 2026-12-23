export type RampartDtype = 'q4' | 'q8' | 'fp16' | 'fp32'

export type NerDevice = 'wasm' | 'webgpu' | 'cpu'

export type RedactionModelId = 'litura-17m' | 'litura-32m'

export interface RedactionModelSpec {
  readonly id: RedactionModelId
  readonly label: string
  readonly description: string
  readonly repoId: string
  readonly revision: string
  readonly webgpuDtype: RampartDtype
  readonly cpuDtype: RampartDtype
  readonly q8SizeMb: number
  readonly fp16SizeMb: number
  readonly defaultMinScore: number
}

export const LITURA_17M_MODEL_ID = 'Obiter/litura-17m'
export const LITURA_17M_MODEL_REVISION =
  'ebfb0a7f949056d59b13ed91167f4d4181e44902'

export const LITURA_32M_MODEL_ID = 'Obiter/litura-32m'
export const LITURA_32M_MODEL_REVISION =
  '425d2bb8945bd86f9440089c9c0a01c737874546'

export const DEFAULT_REDACTION_MODEL_ID: RedactionModelId = 'litura-17m'

export const REDACTION_MODELS = {
  'litura-17m': {
    id: 'litura-17m',
    label: 'Litura 17M (Fast, On-Device)',
    description:
      '18.5 MB quantized. Fastest on-device model for browser WASM, WebGPU, and desktop CPU.',
    repoId: LITURA_17M_MODEL_ID,
    revision: LITURA_17M_MODEL_REVISION,
    webgpuDtype: 'fp16',
    cpuDtype: 'q8',
    q8SizeMb: 18.5,
    fp16SizeMb: 32.4,
    defaultMinScore: 0.4,
  },
  'litura-32m': {
    id: 'litura-32m',
    label: 'Litura 32M (High Capacity)',
    description:
      '37.8 MB quantized / 61.5 MB WebGPU FP16. Highest recall on complex court judgments.',
    repoId: LITURA_32M_MODEL_ID,
    revision: LITURA_32M_MODEL_REVISION,
    webgpuDtype: 'fp16',
    cpuDtype: 'q8',
    q8SizeMb: 37.8,
    fp16SizeMb: 61.5,
    defaultMinScore: 0.4,
  },
} as const satisfies Readonly<Record<RedactionModelId, RedactionModelSpec>>

export const REDACTION_MODEL_LIST: readonly RedactionModelSpec[] = [
  REDACTION_MODELS['litura-17m'],
  REDACTION_MODELS['litura-32m'],
]

interface GpuAdapterLike {
  readonly features?: ReadonlySet<string>
}

interface NavigatorWithGpu {
  readonly gpu?: {
    requestAdapter?: () => Promise<GpuAdapterLike | null | undefined>
  }
}

function hasGpuNavigator(value: Navigator): value is Navigator & NavigatorWithGpu {
  return 'gpu' in value
}

export async function isWebGpuAvailable(
  nav: NavigatorWithGpu | undefined = typeof navigator !== 'undefined' &&
  hasGpuNavigator(navigator)
    ? navigator
    : undefined,
): Promise<boolean> {
  const requestAdapter = nav?.gpu?.requestAdapter
  if (typeof requestAdapter !== 'function') return false
  try {
    return (await requestAdapter.call(nav?.gpu)) != null
  } catch {
    return false
  }
}

export interface ResolvedOnDeviceNerConfig {
  readonly modelId: RedactionModelId
  readonly model: string
  readonly revision: string
  readonly device: NerDevice
  readonly dtype: RampartDtype
  readonly minScore: number
}

export async function resolveOnDeviceNerConfig(options?: {
  readonly modelId?: RedactionModelId
  readonly device?: NerDevice | 'auto'
  readonly dtype?: RampartDtype
  readonly minScore?: number
  readonly webGpuAvailable?: boolean
}): Promise<ResolvedOnDeviceNerConfig> {
  const modelId = options?.modelId ?? DEFAULT_REDACTION_MODEL_ID
  const spec = REDACTION_MODELS[modelId]
  let device: NerDevice
  if (options?.device === undefined || options.device === 'auto') {
    const hasWebGpu =
      options?.webGpuAvailable !== undefined
        ? options.webGpuAvailable
        : await isWebGpuAvailable()
    device = hasWebGpu ? 'webgpu' : 'wasm'
  } else {
    device = options.device
  }
  const dtype =
    options?.dtype ?? (device === 'webgpu' ? spec.webgpuDtype : spec.cpuDtype)
  return {
    modelId,
    model: spec.repoId,
    revision: spec.revision,
    device,
    dtype,
    minScore: options?.minScore ?? spec.defaultMinScore,
  }
}
