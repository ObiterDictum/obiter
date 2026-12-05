import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { evidenceBlock } from './pr-evidence'
import {
  createEvidenceClient,
  downloadEvidence,
  evidenceClientEndpoint,
  evidenceObjectKey,
  loadEvidenceConfig,
  normalisePrefix,
  uploadEvidence,
  type EvidenceConfig,
} from './pr-evidence-storage'

const roots: string[] = []
const fixedNow = new Date('2026-01-02T03:04:05.000Z')
const fixedRandom = () => '12345678-0000-4000-8000-000000000000'

function config(endpoint: string): EvidenceConfig {
  return {
    endpoint,
    region: 'eu-central-1',
    bucket: 'evidence-test',
    accessKeyId: 'test-access-key',
    secretAccessKey: 'test-secret-key',
    prefix: 'pull-requests',
    addressing: 'path',
  }
}

function env(overrides: Record<string, string>): NodeJS.ProcessEnv {
  return {
    OBITER_PR_EVIDENCE_ENDPOINT: 'http://127.0.0.1:9000',
    OBITER_PR_EVIDENCE_REGION: 'eu-central-1',
    OBITER_PR_EVIDENCE_BUCKET: 'evidence-test',
    OBITER_PR_EVIDENCE_ACCESS_KEY_ID: 'test-access-key',
    OBITER_PR_EVIDENCE_SECRET_ACCESS_KEY: 'test-secret-key',
    ...overrides,
  }
}

function root(): string {
  const directory = mkdtempSync(path.join(tmpdir(), 'obiter-pr-evidence-'))
  roots.push(directory)
  return directory
}

afterEach(() => {
  while (roots.length > 0) {
    const directory = roots.pop()
    if (directory) rmSync(directory, { recursive: true, force: true })
  }
})

describe('private evidence storage configuration', () => {
  test('refuses to run when required private storage configuration is missing', () => {
    expect(() => loadEvidenceConfig({})).toThrow(
      'missing private evidence storage configuration: OBITER_PR_EVIDENCE_ENDPOINT',
    )
  })

  test('loads only operator supplied private storage configuration', () => {
    const loaded = loadEvidenceConfig(
      env({ OBITER_PR_EVIDENCE_PREFIX: 'review-evidence/pull-requests' }),
    )
    expect(loaded.bucket).toBe('evidence-test')
    expect(loaded.prefix).toBe('review-evidence/pull-requests')
  })

  test('rejects a prefix that can escape the evidence root', () => {
    expect(() => normalisePrefix('../pull-requests')).toThrow(
      'OBITER_PR_EVIDENCE_PREFIX',
    )
  })

  test('rejects an unknown object storage addressing mode', () => {
    expect(() =>
      loadEvidenceConfig(env({ OBITER_PR_EVIDENCE_ADDRESSING: 'maybe' })),
    ).toThrow('OBITER_PR_EVIDENCE_ADDRESSING')
  })

  test('moves the bucket into the host for virtual hosted object storage', () => {
    expect(
      evidenceClientEndpoint({
        ...config('https://storage.example.test'),
        addressing: 'virtual',
      }),
    ).toBe('https://evidence-test.storage.example.test')
  })
})

describe('private evidence blocks', () => {
  test('identifies private evidence without embedding a public URL', () => {
    const block = evidenceBlock('change/revision-20260102T030405Z-12345678', [
      { name: 'before.png', sha256: '0'.repeat(64), size: 1 },
    ])
    expect(block).toContain(
      'Evidence: stored privately, id `change/revision-20260102T030405Z-12345678`',
    )
    expect(block).toContain('scripts/pr-evidence.sh --download')
    expect(block).not.toContain('http')
    expect(block).not.toContain('raw.githubusercontent.com')
  })
})

describe('private evidence object storage', () => {
  async function withStore(
    run: (input: {
      endpoint: string
      objects: Map<string, Buffer>
    }) => Promise<void>,
  ) {
    const objects = new Map<string, Buffer>()
    const server = Bun.serve({
      port: 0,
      async fetch(request) {
        const url = new URL(request.url)
        const key = decodeURIComponent(url.pathname.slice(1)).replace(
          /^evidence-test\//,
          '',
        )
        if (request.method === 'PUT') {
          objects.set(key, Buffer.from(await request.arrayBuffer()))
          return new Response('', { headers: { ETag: '"test"' } })
        }
        if (request.method === 'GET') {
          const body = objects.get(key)
          return body
            ? new Response(new Uint8Array(body))
            : new Response('not found', { status: 404 })
        }
        return new Response('method not allowed', { status: 405 })
      },
    })
    try {
      await run({ endpoint: `http://127.0.0.1:${server.port}`, objects })
    } finally {
      server.stop(true)
    }
  }

  test('stores and retrieves evidence through the configured private object store', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      await writeFile(input, 'png bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadEvidence({
        client,
        config: evidenceConfig,
        namespace: 'change',
        files: [input],
        now: fixedNow,
        random: fixedRandom,
        revision: 'abcdef123456',
        worktreeDirty: false,
      })
      expect(uploaded.id).toBe('change/abcdef123456-20260102T030405Z-12345678')
      expect(
        objects.has(
          evidenceObjectKey(evidenceConfig.prefix, uploaded.id, 'before.png'),
        ),
      ).toBe(true)
      const outputDir = path.join(directory, 'downloaded')
      const written = await downloadEvidence({
        client,
        config: evidenceConfig,
        id: uploaded.id,
        outputDir,
      })
      expect(written).toEqual([path.join(outputDir, 'before.png')])
      expect(await readFile(written[0], 'utf8')).toBe('png bytes')
    })
  })

  test('refuses downloaded bytes that do not match the evidence manifest', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      await writeFile(input, 'png bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadEvidence({
        client,
        config: evidenceConfig,
        namespace: 'change',
        files: [input],
        now: fixedNow,
        random: fixedRandom,
        revision: 'abcdef123456',
        worktreeDirty: false,
      })
      objects.set(
        evidenceObjectKey(evidenceConfig.prefix, uploaded.id, 'before.png'),
        Buffer.from('changed bytes'),
      )
      await expect(
        downloadEvidence({
          client,
          config: evidenceConfig,
          id: uploaded.id,
          outputDir: path.join(directory, 'downloaded'),
        }),
      ).rejects.toThrow('failed integrity verification')
    })
  })
})
