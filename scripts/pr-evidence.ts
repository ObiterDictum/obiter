import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  createEvidenceClient,
  downloadEvidence,
  loadEvidenceConfig,
  uploadEvidence,
  validateEvidenceId,
  validateNamespace,
  type EvidenceConfig,
  type EvidenceFile,
} from './pr-evidence-storage'

type Command =
  | { kind: 'help' }
  | { kind: 'upload'; namespace?: string; files: string[] }
  | { kind: 'download'; id: string; outputDir?: string }

const usage = `Usage:
  scripts/pr-evidence.sh [--namespace <slug>] <file> [file...]
  scripts/pr-evidence.sh --download <evidence-id> [--output <dir>]

Uploads evidence files to the configured private S3-compatible object store and
prints a paste-ready PR block containing only the private evidence id. Downloads
reconstruct one evidence id in a local directory. No public repository branch or
public object URL is used.

Required environment:
  OBITER_PR_EVIDENCE_ENDPOINT
  OBITER_PR_EVIDENCE_REGION
  OBITER_PR_EVIDENCE_BUCKET
  OBITER_PR_EVIDENCE_ACCESS_KEY_ID
  OBITER_PR_EVIDENCE_SECRET_ACCESS_KEY

Optional environment:
  OBITER_PR_EVIDENCE_SESSION_TOKEN
  OBITER_PR_EVIDENCE_PREFIX (default: pull-requests)
  OBITER_PR_EVIDENCE_ADDRESSING (path or virtual, default: path)
`

export function parseArgs(args: string[]): Command {
  if (args.includes('--help') || args.includes('-h')) return { kind: 'help' }
  let namespace: string | undefined
  let download: string | undefined
  let outputDir: string | undefined
  const files: string[] = []
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--namespace') {
      namespace = args[index + 1]
      if (!namespace) throw new Error('--namespace requires a value')
      index += 1
    } else if (arg.startsWith('--namespace=')) {
      namespace = arg.slice('--namespace='.length)
      if (!namespace) throw new Error('--namespace requires a value')
    } else if (arg === '--download') {
      download = args[index + 1]
      if (!download) throw new Error('--download requires an evidence id')
      index += 1
    } else if (arg.startsWith('--download=')) {
      download = arg.slice('--download='.length)
      if (!download) throw new Error('--download requires an evidence id')
    } else if (arg === '--output') {
      outputDir = args[index + 1]
      if (!outputDir) throw new Error('--output requires a directory')
      index += 1
    } else if (arg.startsWith('--output=')) {
      outputDir = arg.slice('--output='.length)
      if (!outputDir) throw new Error('--output requires a directory')
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`)
    } else {
      files.push(arg)
    }
  }
  if (download) {
    if (files.length > 0 || namespace) {
      throw new Error('--download does not accept files or --namespace')
    }
    return { kind: 'download', id: validateEvidenceId(download), outputDir }
  }
  if (outputDir) throw new Error('--output requires --download')
  if (files.length === 0)
    throw new Error('at least one evidence file is required')
  return {
    kind: 'upload',
    namespace: namespace ? validateNamespace(namespace) : undefined,
    files,
  }
}

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

function defaultNamespace(): string {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'])
  if (branch !== 'HEAD') return validateNamespace(branch.replaceAll('/', '-'))
  return git(['rev-parse', '--short=12', 'HEAD'])
}

function defaultRevision(): string {
  return git(['rev-parse', '--short=12', 'HEAD'])
}

function defaultWorktreeDirty(): boolean {
  return git(['status', '--porcelain']).length > 0
}

export function evidenceBlock(id: string, files: EvidenceFile[]): string {
  return [
    '## Before / After',
    '',
    `Evidence: stored privately, id \`${id}\``,
    '',
    ...files.map((file) => `- \`${file.name}\``),
    '',
    'Reviewers with private storage access can retrieve the files with:',
    `\`scripts/pr-evidence.sh --download ${id}\``,
  ].join('\n')
}

function defaultDownloadDir(id: string): string {
  return path.join('tmp', 'pr-evidence', ...validateEvidenceId(id).split('/'))
}

function sanitiseError(error: unknown, config?: EvidenceConfig): string {
  let message = error instanceof Error ? error.message : String(error)
  if (!config) return message
  for (const value of [
    config.secretAccessKey,
    config.accessKeyId,
    config.sessionToken,
    config.bucket,
    config.endpoint,
  ]) {
    if (value)
      message = message.split(value).join('<configured-private-evidence-value>')
  }
  return message
}

export async function runCommand(
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<number> {
  const command = parseArgs(args)
  if (command.kind === 'help') {
    console.log(usage)
    return 0
  }
  const config = loadEvidenceConfig(env)
  try {
    const client = createEvidenceClient(config)
    if (command.kind === 'download') {
      const outputDir = command.outputDir ?? defaultDownloadDir(command.id)
      const written = await downloadEvidence({
        client,
        config,
        id: command.id,
        outputDir,
      })
      console.log(
        `downloaded ${written.length} evidence file(s) to ${outputDir}`,
      )
      return 0
    }
    const result = await uploadEvidence({
      client,
      config,
      namespace: command.namespace ?? defaultNamespace(),
      files: command.files,
      revision: defaultRevision(),
      worktreeDirty: defaultWorktreeDirty(),
    })
    console.log(evidenceBlock(result.id, result.files))
    return 0
  } catch (error) {
    throw new Error(sanitiseError(error, config))
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = await runCommand(process.argv.slice(2), process.env)
  } catch (error) {
    console.error(
      `error: ${error instanceof Error ? error.message : String(error)}`,
    )
    process.exitCode = 1
  }
}
