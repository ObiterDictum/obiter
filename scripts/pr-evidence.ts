import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { uploadEvidence, type EvidenceUpload } from './pr-evidence-storage'

type Command =
  { kind: 'help' } | { kind: 'upload'; prNumber?: number; files: string[] }

const evidenceRemoteUrl = 'https://github.com/ObiterDictum/pr-evidence.git'
const evidenceWebUrl = 'https://github.com/ObiterDictum/pr-evidence'
const imageExtensions = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.avif',
])

const usage = `Usage:
  scripts/pr-evidence.sh [--pr <number>] <file> [file...]

Publishes evidence files to the private ObiterDictum/pr-evidence repository
under pull-requests/<pr>/<evidence-id>/ and prints a paste-ready PR block with
links pinned to the pushed commit. The links render for organisation members
only. Uses the caller's existing gh and git authentication; there is no
configuration and no public fallback. When --pr is omitted, the PR number is
detected from the current branch with gh pr view.
`

export function parseArgs(args: string[]): Command {
  if (args.includes('--help') || args.includes('-h')) return { kind: 'help' }
  let prNumber: number | undefined
  const files: string[] = []
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === '--pr') {
      const value = args[index + 1]
      if (!value) throw new Error('--pr requires a value')
      prNumber = parsePrNumber(value)
      index += 1
    } else if (arg.startsWith('--pr=')) {
      prNumber = parsePrNumber(arg.slice('--pr='.length))
    } else if (arg.startsWith('-')) {
      throw new Error(`unknown option: ${arg}`)
    } else {
      files.push(arg)
    }
  }
  if (files.length === 0) {
    throw new Error('at least one evidence file is required')
  }
  return { kind: 'upload', prNumber, files }
}

function parsePrNumber(value: string): number {
  const prNumber = Number(value)
  if (!Number.isSafeInteger(prNumber) || prNumber < 1) {
    throw new Error('--pr requires a positive integer')
  }
  return prNumber
}

function detectPrNumber(): number {
  try {
    return parsePrNumber(
      execFileSync(
        'gh',
        ['pr', 'view', '--json', 'number', '--jq', '.number'],
        {
          encoding: 'utf8',
        },
      ).trim(),
    )
  } catch {
    throw new Error(
      'could not detect a PR for the current branch; pass --pr <number>',
    )
  }
}

function assertPrivateRemote(): boolean {
  let privacy: string
  try {
    privacy = execFileSync(
      'gh',
      ['api', 'repos/ObiterDictum/pr-evidence', '--jq', '.private'],
      { encoding: 'utf8' },
    ).trim()
  } catch {
    throw new Error(
      'could not verify the private evidence repository; refusing to upload',
    )
  }
  return privacy === 'true'
}

export function evidenceBlock(upload: EvidenceUpload, webUrl: string): string {
  const lines = upload.files.map((file) => {
    const url = `${webUrl}/blob/${upload.sha}/${file.path}`
    const extension = path.extname(file.name).toLowerCase()
    return imageExtensions.has(extension)
      ? `![${file.name}](${url}?raw=true)`
      : `[${file.name}](${url})`
  })
  return ['## Before / After', '', ...lines].join('\n')
}

export async function runCommand(args: string[]): Promise<number> {
  const command = parseArgs(args)
  if (command.kind === 'help') {
    console.log(usage)
    return 0
  }
  const upload = await uploadEvidence({
    remoteUrl: evidenceRemoteUrl,
    privateRemote: assertPrivateRemote(),
    prNumber: command.prNumber ?? detectPrNumber(),
    files: command.files,
  })
  console.log(evidenceBlock(upload, evidenceWebUrl))
  return 0
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    process.exitCode = await runCommand(process.argv.slice(2))
  } catch (error) {
    console.error(
      `error: ${error instanceof Error ? error.message : String(error)}`,
    )
    process.exitCode = 1
  }
}
