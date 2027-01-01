import { describe, expect, it } from 'bun:test'
import type {
  VerificationFindingView,
  VerificationRun,
} from '@obiter/contracts'
import { dedupeFindings } from '../verification-copy'
import { buildVerifyGroups } from './verify-groups'

function run(overrides: Partial<VerificationRun> = {}): VerificationRun {
  return {
    id: 'vrun_1',
    organisationId: 'org_1',
    matterId: 'mtr_1',
    documentId: 'doc_1',
    documentVersionId: 'ver_1',
    status: 'completed',
    failureCode: null,
    createdBy: 'usr_1',
    createdAt: '2026-10-26T09:00:00.000Z',
    startedAt: '2026-10-26T09:00:01.000Z',
    completedAt: '2026-10-26T09:02:00.000Z',
    summary: {
      findingCount: 3,
      flaggedCount: 1,
      reviewRequiredCount: 1,
      notCheckedCount: 1,
      dismissedCount: 0,
    },
    documentCurrentVersionId: 'ver_1',
    stale: false,
    ...overrides,
  }
}

function finding(
  overrides: Partial<VerificationFindingView> = {},
): VerificationFindingView {
  return {
    id: 'vf_1',
    type: 'citation_resolution',
    state: 'clear',
    dismissal: null,
    reviewReason: null,
    severity: null,
    confidence: null,
    requiresReview: false,
    explanation: 'The citation resolved.',
    excerpt: '[2017] UKSC 24',
    location: { paragraphId: 'p1', start: 0, end: 13 },
    authorityLabel: '[2017] UKSC 24',
    authorityName: null,
    evidence: [],
    ...overrides,
  }
}

const matters = [
  { id: 'mtr_1', name: 'Northgate', clientReference: 'NGF-0418' },
  { id: 'mtr_2', name: 'Okafor', clientReference: 'OKA-0233' },
]

const identity = {
  status: 'available' as const,
  filename: 'advice.docx',
  currentVersionId: 'ver_1',
  currentVersionNumber: 1,
  versionNumbers: new Map([
    ['ver_1', 1],
    ['ver_2', 2],
  ]),
  ready: true,
}

describe('buildVerifyGroups', () => {
  it('shows the newest run state and the findings of the newest completed run', () => {
    const [group] = buildVerifyGroups({
      runs: [
        run({
          id: 'failed',
          status: 'failed',
          failureCode: 'execution_failed',
        }),
        run({ id: 'done', documentVersionId: 'ver_2', stale: true }),
      ],
      matters,
      documents: new Map([['doc_1', identity]]),
    })
    expect(group?.documents[0]?.run.id).toBe('failed')
    expect(group?.documents[0]?.findingsRun?.id).toBe('done')
    expect(group?.documents[0]?.coversCurrentVersion).toBe(false)
  })
})

describe('dedupeFindings', () => {
  it('keeps findings that differ by span or text', () => {
    const first = finding({ id: 'vf_1' })
    const otherSpan = finding({
      id: 'vf_2',
      location: { paragraphId: 'p1', start: 20, end: 33 },
    })
    const otherText = finding({ id: 'vf_3', excerpt: '[2020] EWCA Civ 1' })
    expect(dedupeFindings([first, otherSpan, otherText])).toHaveLength(3)
  })
})
