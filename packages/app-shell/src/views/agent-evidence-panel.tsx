import type { AgentSessionEvidence } from '@obiter/contracts'
import { EvidenceLink, evidenceLabel } from '../agent-evidence'
import { getReadableCourtLabel } from '../components/search/searchTypes'
import { formatDate } from '../format'

const PASSAGE_LABELS = {
  reasoning: 'Reasoning',
  submission: 'Submission',
  dissent: 'Dissent',
  unclassified: 'Not classified',
} as const

const TREATMENT_LABELS = {
  not_checked: 'Not checked',
  no_adverse: 'No adverse treatment found',
  adverse: 'Adverse treatment found',
} as const

function courtLabel(court: string) {
  return /^[a-z]+(?:[-/][a-z]+)*$/.test(court)
    ? getReadableCourtLabel(court)
    : court
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="text-meta text-ink">{value}</dd>
    </div>
  )
}

const SPEAKER_ROLE_LABELS = new Map<string, string>([
  ['majority', 'Majority'],
  ['concurring', 'Concurring'],
  ['dissent', 'Dissent'],
  ['plurality', 'Plurality'],
])

function formatSpeaker(speaker: string | null): string | null {
  if (!speaker) return null
  const trimmed = speaker.trim()
  if (!trimmed || trimmed.toLowerCase() === 'unclassified') return null
  return SPEAKER_ROLE_LABELS.get(trimmed.toLowerCase()) ?? trimmed
}

function EvidenceDetail({ evidence }: { evidence: AgentSessionEvidence }) {
  if (evidence.kind === 'case_law_paragraph') {
    const speakerLabel = formatSpeaker(evidence.speaker)
    return (
      <>
        {evidence.excerpt ? (
          <blockquote className="border-l-2 border-accent/60 pl-2.5 text-meta leading-relaxed text-ink">
            “{evidence.excerpt}”
          </blockquote>
        ) : null}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Field label="Paragraph" value={`[${evidence.paragraphNumber}]`} />
          <Field
            label="Court"
            value={evidence.court ? courtLabel(evidence.court) : 'Not recorded'}
          />
          <Field
            label="Decision date"
            value={
              evidence.decisionDate
                ? formatDate(evidence.decisionDate)
                : 'Not recorded'
            }
          />
          {speakerLabel ? <Field label="Speaker" value={speakerLabel} /> : null}
          <Field label="Passage" value={PASSAGE_LABELS[evidence.passageType]} />
          <Field
            label="Treatment"
            value={TREATMENT_LABELS[evidence.treatmentStatus]}
          />
        </dl>
        {evidence.treatmentNote ? (
          <p className="text-meta text-ink">{evidence.treatmentNote}</p>
        ) : null}
      </>
    )
  }
  if (evidence.kind === 'corpus_paragraph')
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <Field label="Paragraph" value={String(evidence.paragraphNumber)} />
        <Field
          label="Citation"
          value={evidence.neutralCitation ?? 'Not recorded'}
        />
      </dl>
    )
  if (evidence.kind === 'legislation_provision')
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <Field label="Provision" value={evidence.provisionPath} />
        <Field label="Currency" value={evidence.status} />
        <Field
          label="Currency check"
          value={
            evidence.currencyVerified
              ? 'Checked against the current version'
              : 'Not checked against the current version'
          }
        />
      </dl>
    )
  if (evidence.kind === 'document_span')
    return (
      <>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <Field label="Document" value={evidence.documentName} />
          <Field
            label="Range"
            value={`Characters ${evidence.start}–${evidence.end}`}
          />
        </dl>
        <blockquote className="border-l-2 border-line pl-2 text-meta text-ink">
          {evidence.excerpt}
        </blockquote>
      </>
    )
  if (evidence.kind === 'search')
    return (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
        <Field label="Query" value={evidence.query} />
        <Field label="Scope" value={evidence.scope} />
        <Field label="Hits" value={String(evidence.hitCount)} />
        <Field
          label="Search"
          value={evidence.failed ? 'Failed' : 'Completed'}
        />
      </dl>
    )
  return <p className="text-meta text-ink">{evidence.summary}</p>
}

export type CaseLawEvidenceItem = Extract<
  AgentSessionEvidence,
  { kind: 'case_law_paragraph' | 'corpus_paragraph' }
>

export function EvidencePanel({
  id,
  matterId,
  evidence,
  onOpenJudgment,
}: {
  id: string
  matterId: string | null
  evidence: AgentSessionEvidence
  onOpenJudgment?: (evidence: CaseLawEvidenceItem) => void
}) {
  const isJudgment =
    evidence.kind === 'case_law_paragraph' ||
    evidence.kind === 'corpus_paragraph'
  return (
    <div
      id={id}
      role="region"
      aria-label={`Evidence: ${evidenceLabel(evidence)}`}
      className="mt-2 flex flex-col gap-2 rounded-md border border-line bg-fill px-3 py-2"
    >
      <EvidenceDetail evidence={evidence} />
      {isJudgment && onOpenJudgment ? (
        <button
          type="button"
          className="cursor-pointer self-start text-caption text-brand underline"
          onClick={() => onOpenJudgment(evidence)}
        >
          Open judgment
        </button>
      ) : evidence.kind !== 'search' && evidence.kind !== 'mcp_result' ? (
        <EvidenceLink
          matterId={matterId}
          evidence={evidence}
          className="self-start text-caption text-brand underline"
        >
          {isJudgment
            ? 'Open judgment'
            : evidence.kind === 'legislation_provision'
              ? 'Open legislation'
              : 'Open document'}
        </EvidenceLink>
      ) : null}
    </div>
  )
}
