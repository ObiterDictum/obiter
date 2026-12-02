import { Link } from '@tanstack/react-router'
import type { PersonalStoreTurn } from '../personal-store/store'

type UnavailableTurn = Extract<PersonalStoreTurn, { status: 'unavailable' }>

export function UnresolvedTurn({ turn }: { turn: UnavailableTurn }) {
  return (
    <article className="flex flex-col gap-3 border-t border-line py-4">
      <p className="ml-auto max-w-[80%] whitespace-pre-wrap break-words rounded-xl bg-fill px-4 py-3 text-body text-ink">
        {turn.prompt}
      </p>
      <p role="status" className="text-meta text-muted">
        This answer quoted case law that could not be loaded again, so the
        quoted text is withheld rather than guessed.
      </p>
      <ul aria-label="Case law references" className="flex flex-col gap-1">
        {turn.references.map((reference) => (
          <li
            key={`${reference.authorityId}#${reference.paragraphNumber}#${reference.quoteSha256}`}
            className="text-meta"
          >
            <Link
              to="/cases/$caseId"
              params={{ caseId: reference.authorityId }}
              hash={`para-${reference.paragraphNumber}`}
              className="text-accent underline-offset-2 hover:underline"
            >
              {reference.authorityId}, paragraph {reference.paragraphNumber}
            </Link>
          </li>
        ))}
      </ul>
    </article>
  )
}
