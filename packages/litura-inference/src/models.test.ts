import { describe, expect, it } from 'bun:test'
import {
  DEFAULT_REDACTION_MODEL_ID,
  isWebGpuAvailable,
  LITURA_17M_MODEL_ID,
  LITURA_32M_MODEL_ID,
  RAMPART_MODEL_ID,
  REDACTION_MODEL_LIST,
  REDACTION_MODELS,
  resolveOnDeviceNerConfig,
} from './models'

describe('on-device redaction model catalog', () => {
  it('defaults to Litura 17M with WebGPU fp16 and WASM q8 fallback', async () => {
    expect(DEFAULT_REDACTION_MODEL_ID).toBe('litura-17m')
    expect(REDACTION_MODEL_LIST.map((m) => m.id)).toEqual([
      'litura-17m',
      'litura-32m',
      'rampart',
    ])

    const webgpu = await resolveOnDeviceNerConfig({ webGpuAvailable: true })
    expect(webgpu.model).toBe(LITURA_17M_MODEL_ID)
    expect(webgpu.device).toBe('webgpu')
    expect(webgpu.dtype).toBe('fp16')

    const wasm = await resolveOnDeviceNerConfig({ webGpuAvailable: false })
    expect(wasm.model).toBe(LITURA_17M_MODEL_ID)
    expect(wasm.device).toBe('wasm')
    expect(wasm.dtype).toBe('q8')
  })

  it('resolves Litura 32M and legacy Rampart with model-appropriate dtypes', async () => {
    const litura32Gpu = await resolveOnDeviceNerConfig({
      modelId: 'litura-32m',
      device: 'webgpu',
    })
    expect(litura32Gpu.model).toBe(LITURA_32M_MODEL_ID)
    expect(litura32Gpu.revision).toBe(REDACTION_MODELS['litura-32m'].revision)
    expect(litura32Gpu.dtype).toBe('fp16')

    const litura32Cpu = await resolveOnDeviceNerConfig({
      modelId: 'litura-32m',
      device: 'cpu',
    })
    expect(litura32Cpu.dtype).toBe('q8')

    const rampart = await resolveOnDeviceNerConfig({
      modelId: 'rampart',
      device: 'wasm',
    })
    expect(rampart.model).toBe(RAMPART_MODEL_ID)
    expect(rampart.dtype).toBe('q4')
  })

  it('detects WebGPU availability safely across adapter states', async () => {
    expect(await isWebGpuAvailable(undefined)).toBe(false)
    expect(await isWebGpuAvailable({})).toBe(false)
    expect(
      await isWebGpuAvailable({ gpu: { requestAdapter: async () => null } }),
    ).toBe(false)
    expect(
      await isWebGpuAvailable({
        gpu: {
          requestAdapter: async () => {
            throw new Error('blocked')
          },
        },
      }),
    ).toBe(false)
    expect(
      await isWebGpuAvailable({ gpu: { requestAdapter: async () => ({}) } }),
    ).toBe(true)
  })
})
