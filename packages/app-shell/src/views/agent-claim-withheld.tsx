import { Link } from '@tanstack/react-router'
import type { CaseLawQuoteReference } from '../personal-store/case-law'

export function WithheldQuote({
  reference,
}: {
  reference: CaseLawQuoteReference
}) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1">
      <Link
        to="/cases/$caseId"
        params={{ caseId: reference.authorityId }}
        hash={`para-${reference.paragraphNumber}`}
        className="text-accent underline-offset-2 hover:underline"
      >
        {reference.authorityId}, paragraph {reference.paragraphNumber}
      </Link>
      <span role="note" className="text-caption text-muted">
        (quotation could not be loaded again, so it is withheld rather than
        guessed)
      </span>
    </span>
  )
}
