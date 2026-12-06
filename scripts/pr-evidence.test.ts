import { afterEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import {
  mkdir,
  readFile,
  readdir,
  symlink,
  truncate,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { evidenceBlock } from './pr-evidence'
import {
  createEvidenceClient,
  downloadEvidence,
  evidenceClientEndpoint,
  evidenceLimits,
  evidenceManifestKey,
  evidenceObjectKey,
  loadEvidenceConfig,
  normalisePrefix,
  uploadEvidence,
  type EvidenceConfig,
} from './pr-evidence-storage'

const roots: string[] = []
const fixedNow = new Date('2026-01-02T03:04:05.000Z')
const fixedRandom = () => '12345678-0000-4000-8000-000000000000'
const fullEvidenceId =
  'change/abcdef123456-20260102T030405Z-12345678-0000-4000-8000-000000000000'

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

async function uploadFixture(
  client: ReturnType<typeof createEvidenceClient>,
  evidenceConfig: EvidenceConfig,
  file: string,
) {
  return uploadEvidence({
    client,
    config: evidenceConfig,
    namespace: 'change',
    files: [file],
    now: fixedNow,
    random: fixedRandom,
    revision: 'abcdef123456',
    worktreeDirty: false,
  })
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

  test('requires HTTPS outside loopback test endpoints', () => {
    expect(() =>
      evidenceClientEndpoint(config('http://storage.example.test')),
    ).toThrow('HTTPS')
    expect(evidenceClientEndpoint(config('https://storage.example.test'))).toBe(
      'https://storage.example.test',
    )
    expect(evidenceClientEndpoint(config('http://127.0.0.1:9000'))).toBe(
      'http://127.0.0.1:9000',
    )
    expect(evidenceClientEndpoint(config('http://localhost:9000'))).toBe(
      'http://localhost:9000',
    )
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
  })
})

async function withStore(
  run: (input: {
    endpoint: string
    objects: Map<string, Buffer>
    types: Map<string, string>
  }) => Promise<void>,
) {
  const objects = new Map<string, Buffer>()
  const types = new Map<string, string>()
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
        types.set(key, request.headers.get('content-type') ?? '')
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
    await run({ endpoint: `http://127.0.0.1:${server.port}`, objects, types })
  } finally {
    server.stop(true)
  }
}

describe('private evidence object storage', () => {
  test('stores and retrieves evidence through the configured private object store', async () => {
    await withStore(async ({ endpoint, objects, types }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      await writeFile(input, 'png bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadFixture(client, evidenceConfig, input)
      expect(uploaded.id).toBe(
        'change/abcdef123456-20260102T030405Z-12345678-0000-4000-8000-000000000000',
      )
      const artifactKey = evidenceObjectKey(
        evidenceConfig.prefix,
        uploaded.id,
        'before.png',
      )
      expect(objects.has(artifactKey)).toBe(true)
      expect(types.get(artifactKey)).toBe('image/png')
      expect(
        types.get(evidenceManifestKey(evidenceConfig.prefix, uploaded.id)),
      ).toContain('application/json')
      const outputDir = path.join(directory, 'downloaded')
      const written = await downloadEvidence({
        client,
        config: evidenceConfig,
        id: uploaded.id,
        outputDir,
      })
      expect(written).toEqual([path.join(outputDir, 'before.png')])
      expect(await readFile(written[0], 'utf8')).toBe('png bytes')
      expect((await readdir(outputDir)).sort()).toEqual(['before.png'])
    })
  })

  test('leaves nothing behind after a failure in a later manifest entry', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const first = path.join(directory, 'first.txt')
      const second = path.join(directory, 'second.txt')
      await writeFile(first, 'first bytes')
      await writeFile(second, 'second bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadEvidence({
        client,
        config: evidenceConfig,
        namespace: 'change',
        files: [first, second],
        now: fixedNow,
        random: fixedRandom,
        revision: 'abcdef123456',
        worktreeDirty: false,
      })
      const secondKey = evidenceObjectKey(
        evidenceConfig.prefix,
        uploaded.id,
        'second.txt',
      )
      const original = objects.get(secondKey)
      expect(original).toBeDefined()
      objects.set(secondKey, Buffer.from('tampered bytes'))
      const outputDir = path.join(directory, 'downloaded')
      await expect(
        downloadEvidence({
          client,
          config: evidenceConfig,
          id: uploaded.id,
          outputDir,
        }),
      ).rejects.toThrow('failed integrity verification')
      expect(await readdir(outputDir)).toEqual([])
      objects.set(secondKey, original as Buffer)
      const written = await downloadEvidence({
        client,
        config: evidenceConfig,
        id: uploaded.id,
        outputDir,
      })
      expect(written).toEqual([
        path.join(outputDir, 'first.txt'),
        path.join(outputDir, 'second.txt'),
      ])
      expect(await readFile(written[0], 'utf8')).toBe('first bytes')
      expect(await readFile(written[1], 'utf8')).toBe('second bytes')
    })
  })

  test('leaves nothing behind after a mid-write failure and retries cleanly', async () => {
    await withStore(async ({ endpoint }) => {
      const directory = root()
      const input = path.join(directory, 'large.bin')
      const content = 'x'.repeat(16 * 1024)
      await writeFile(input, content)
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadFixture(client, evidenceConfig, input)
      const outputDir = path.join(directory, 'downloaded')
      const cli = path.join(import.meta.dir, 'pr-evidence.ts')
      const cliEnv = {
        ...process.env,
        OBITER_PR_EVIDENCE_ENDPOINT: endpoint,
        OBITER_PR_EVIDENCE_REGION: evidenceConfig.region,
        OBITER_PR_EVIDENCE_BUCKET: evidenceConfig.bucket,
        OBITER_PR_EVIDENCE_ACCESS_KEY_ID: evidenceConfig.accessKeyId,
        OBITER_PR_EVIDENCE_SECRET_ACCESS_KEY: evidenceConfig.secretAccessKey,
      }
      const downloadWithLimit = async (fileLimit?: number) => {
        const child = Bun.spawn(
          [
            'bash',
            '-c',
            `${fileLimit ? `ulimit -f ${fileLimit}; ` : ''}exec "$2" "$3" --download "$0" --output "$1"`,
            uploaded.id,
            outputDir,
            process.execPath,
            cli,
          ],
          { env: cliEnv, stdout: 'pipe', stderr: 'pipe' },
        )
        const [status, stdout, stderr] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ])
        return { status, stdout, stderr }
      }
      const failed = await downloadWithLimit(4)
      expect(failed.status).not.toBe(0)
      expect(await readdir(outputDir)).toEqual([])
      const retried = await downloadWithLimit()
      expect(retried.status).toBe(0)
      expect(retried.stderr).toBe('')
      expect(await readFile(path.join(outputDir, 'large.bin'), 'utf8')).toBe(
        content,
      )
    })
  })

  test('refuses downloaded bytes that do not match the evidence manifest', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      await writeFile(input, 'png bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadFixture(client, evidenceConfig, input)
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

  test('leaves a pre-existing download target untouched', async () => {
    await withStore(async ({ endpoint }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      await writeFile(input, 'png bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadFixture(client, evidenceConfig, input)
      const outputDir = path.join(directory, 'downloaded')
      await mkdir(outputDir, { recursive: true })
      await writeFile(path.join(outputDir, 'before.png'), 'keep me', {
        flag: 'wx',
      })
      await expect(
        downloadEvidence({
          client,
          config: evidenceConfig,
          id: uploaded.id,
          outputDir,
        }),
      ).rejects.toThrow('already exists')
      expect(await readFile(path.join(outputDir, 'before.png'), 'utf8')).toBe(
        'keep me',
      )
    })
  })

  test('does not follow a symlink at a download target', async () => {
    await withStore(async ({ endpoint }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      const outside = path.join(directory, 'outside.txt')
      const outputDir = path.join(directory, 'downloaded')
      await writeFile(input, 'png bytes')
      await writeFile(outside, 'outside bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadFixture(client, evidenceConfig, input)
      await mkdir(outputDir, { recursive: true })
      await symlink(outside, path.join(outputDir, 'before.png'))
      await expect(
        downloadEvidence({
          client,
          config: evidenceConfig,
          id: uploaded.id,
          outputDir,
        }),
      ).rejects.toThrow('already exists')
      expect(await readFile(outside, 'utf8')).toBe('outside bytes')
    })
  })
})

describe('private evidence limits', () => {
  test('rejects a local file over the per-file byte limit before writing', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const input = path.join(directory, 'large.png')
      await writeFile(input, '')
      await truncate(input, evidenceLimits.fileBytes + 1)
      const evidenceConfig = config(endpoint)
      await expect(
        uploadEvidence({
          client: createEvidenceClient(evidenceConfig),
          config: evidenceConfig,
          namespace: 'change',
          files: [input],
          now: fixedNow,
          random: fixedRandom,
          revision: 'abcdef123456',
          worktreeDirty: false,
        }),
      ).rejects.toThrow('per-file byte limit')
      expect(objects.size).toBe(0)
    })
  })

  test('rejects more files than the evidence file count limit', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const files: string[] = []
      for (let index = 0; index < evidenceLimits.fileCount + 1; index += 1) {
        const file = path.join(directory, `file-${index}.txt`)
        await writeFile(file, 'x')
        files.push(file)
      }
      const evidenceConfig = config(endpoint)
      await expect(
        uploadEvidence({
          client: createEvidenceClient(evidenceConfig),
          config: evidenceConfig,
          namespace: 'change',
          files,
          now: fixedNow,
          random: fixedRandom,
          revision: 'abcdef123456',
          worktreeDirty: false,
        }),
      ).rejects.toThrow('file count limit')
      expect(objects.size).toBe(0)
    })
  })

  test('rejects an upload over the total byte limit before writing', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const fileCount =
        Math.floor(evidenceLimits.totalBytes / evidenceLimits.fileBytes) + 1
      const files: string[] = []
      for (let index = 0; index < fileCount; index += 1) {
        const file = path.join(directory, `large-${index}.png`)
        await writeFile(file, '')
        await truncate(file, evidenceLimits.fileBytes)
        files.push(file)
      }
      const evidenceConfig = config(endpoint)
      await expect(
        uploadEvidence({
          client: createEvidenceClient(evidenceConfig),
          config: evidenceConfig,
          namespace: 'change',
          files,
          now: fixedNow,
          random: fixedRandom,
          revision: 'abcdef123456',
          worktreeDirty: false,
        }),
      ).rejects.toThrow('total byte limit')
      expect(objects.size).toBe(0)
    })
  })

  test('rejects a manifest with duplicate artifact names', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const evidenceConfig = config(endpoint)
      const entry = { name: 'same.txt', sha256: '0'.repeat(64), size: 0 }
      objects.set(
        evidenceManifestKey(evidenceConfig.prefix, fullEvidenceId),
        Buffer.from(
          JSON.stringify({
            version: 1,
            id: fullEvidenceId,
            revision: 'abcdef123456',
            worktreeDirty: false,
            createdAt: fixedNow.toISOString(),
            files: [entry, entry],
          }),
        ),
      )
      await expect(
        downloadEvidence({
          client: createEvidenceClient(evidenceConfig),
          config: evidenceConfig,
          id: fullEvidenceId,
          outputDir: path.join(root(), 'downloaded'),
        }),
      ).rejects.toThrow('duplicate artifact names')
    })
  })

  test('rejects an oversized manifest while streaming it', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const evidenceConfig = config(endpoint)
      objects.set(
        evidenceManifestKey(evidenceConfig.prefix, fullEvidenceId),
        Buffer.alloc(evidenceLimits.manifestBytes + 1),
      )
      await expect(
        downloadEvidence({
          client: createEvidenceClient(evidenceConfig),
          config: evidenceConfig,
          id: fullEvidenceId,
          outputDir: path.join(root(), 'downloaded'),
        }),
      ).rejects.toThrow('manifest byte limit')
    })
  })

  test('rejects manifest-declared count and byte caps before fetching artifacts', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const evidenceConfig = config(endpoint)
      const manifestKey = evidenceManifestKey(
        evidenceConfig.prefix,
        fullEvidenceId,
      )
      const entries = (count: number, size: number) =>
        Array.from({ length: count }, (_, index) => ({
          name: `file-${index}.txt`,
          sha256: '0'.repeat(64),
          size,
        }))
      const storeManifest = (files: ReturnType<typeof entries>) => {
        objects.set(
          manifestKey,
          Buffer.from(
            JSON.stringify({
              version: 1,
              id: fullEvidenceId,
              revision: 'abcdef123456',
              worktreeDirty: false,
              createdAt: fixedNow.toISOString(),
              files,
            }),
          ),
        )
      }
      const outputDir = path.join(root(), 'downloaded')
      const client = createEvidenceClient(evidenceConfig)
      const download = () =>
        downloadEvidence({
          client,
          config: evidenceConfig,
          id: fullEvidenceId,
          outputDir,
        })

      storeManifest(entries(evidenceLimits.fileCount + 1, 0))
      await expect(download()).rejects.toThrow('file count limit')

      storeManifest(entries(1, evidenceLimits.fileBytes + 1))
      await expect(download()).rejects.toThrow('per-file byte limit')

      const totalFileCount =
        Math.floor(evidenceLimits.totalBytes / evidenceLimits.fileBytes) + 1
      storeManifest(entries(totalFileCount, evidenceLimits.fileBytes))
      await expect(download()).rejects.toThrow('total byte limit')
    })
  })

  test('enforces the per-file byte limit while streaming an artifact', async () => {
    await withStore(async ({ endpoint, objects }) => {
      const directory = root()
      const input = path.join(directory, 'before.png')
      await writeFile(input, 'png bytes')
      const evidenceConfig = config(endpoint)
      const client = createEvidenceClient(evidenceConfig)
      const uploaded = await uploadFixture(client, evidenceConfig, input)
      objects.set(
        evidenceObjectKey(evidenceConfig.prefix, uploaded.id, 'before.png'),
        Buffer.alloc(evidenceLimits.fileBytes + 1),
      )
      await expect(
        downloadEvidence({
          client,
          config: evidenceConfig,
          id: uploaded.id,
          outputDir: path.join(directory, 'downloaded'),
        }),
      ).rejects.toThrow('per-file byte limit')
    })
  })
})

describe('private evidence storage errors', () => {
  test('does not propagate sensitive storage response content', async () => {
    let signature = ''
    const server = Bun.serve({
      port: 0,
      fetch(request) {
        const url = new URL(request.url)
        signature = url.searchParams.get('X-Amz-Signature') ?? signature
        const headers = `host=${request.headers.get('host')} authorization=${request.headers.get('authorization')}`
        return new Response(
          `endpoint host ${request.headers.get('host')} key test-access-key token test-session-token Signature=${signature} headers ${headers} query ${url.search}`,
          { status: 403 },
        )
      },
    })
    try {
      const evidenceConfig = {
        ...config(`http://127.0.0.1:${server.port}`),
        sessionToken: 'test-session-token',
      }
      let message = ''
      try {
        await downloadEvidence({
          client: createEvidenceClient(evidenceConfig),
          config: evidenceConfig,
          id: fullEvidenceId,
          outputDir: path.join(root(), 'downloaded'),
        })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      expect(message).toBe(
        'private evidence storage download manifest failed with HTTP 403',
      )
      expect(signature).not.toBe('')
      expect(message).not.toContain('test-access-key')
      expect(message).not.toContain('test-session-token')
      expect(message).not.toContain('Signature=')
      expect(message).not.toContain(signature)
      expect(message).not.toContain('127.0.0.1')
    } finally {
      server.stop(true)
    }
  })
})
