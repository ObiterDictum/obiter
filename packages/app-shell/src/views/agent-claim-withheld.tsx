import { Link } from '@tanstack/react-router'
import type { CaseLawQuoteReference } from '../personal-store/case-law'

export function WithheldQuote({
  reference,
  citation,
}: {
  reference: CaseLawQuoteReference
  citation?: string
}) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1">
      <Link
        to="/cases/$caseId"
        params={{ caseId: reference.authorityId }}
        hash={`para-${reference.paragraphNumber}`}
        className="text-ink underline decoration-muted underline-offset-2"
      >
        {citation ?? 'Judgment'}, paragraph {reference.paragraphNumber}
      </Link>
      <span role="note" className="text-caption text-muted">
        (quotation unavailable)
      </span>
    </span>
  )
}
