import { Link } from '@tanstack/react-router'
import { buttonClassName } from '@obiter/ui'
import {
  legislationEnactmentLabel,
  legislationExtent,
  legislationKind,
} from '../../legislation-copy'
import { legislationNotices } from '../../legislation-copy'
import { provisionResultLocation } from '../../legislation-navigation'
import { LegislationNotice } from '../../legislation-notice'
import { legislationStatusDisplay } from '../../legislation-status'
import type { LegislationSearchResultHit } from './searchTypes'

export function ActSearchDetails({ hit }: { hit: LegislationSearchResultHit }) {
  const act = hit.act
  const status = legislationStatusDisplay(
    hit.legislationStatus,
    hit.repealedFrom,
  )
  const notices = legislationNotices(
    hit.documentIdentity,
    hit.extent,
    hit.notice,
  )
  if (status.tone === 'warning' && !hit.notice) notices.push(status.label)
  return (
    <div className="flex flex-col gap-3 text-meta text-muted">
      {notices.map((notice, index) => (
        <LegislationNotice key={`${index}-${notice}`}>
          {notice}
        </LegislationNotice>
      ))}
      <ul
        aria-label="Legislation details"
        className="flex flex-wrap gap-x-4 gap-y-1"
      >
        <li>{hit.provisionLabel}</li>
        <li>{legislationExtent(hit.extent).label}</li>
        <li>
          {legislationEnactmentLabel(hit.documentIdentity, act?.enactmentDate)}
        </li>
        {act ? (
          <>
            <li>
              {act.status === 'repealed'
                ? legislationStatusDisplay('repealed', act.repealedFrom).label
                : 'In force'}
            </li>
            <li>
              {act.totalCount}{' '}
              {act.totalCount === 1 ? 'provision' : 'provisions'}
              {act.withheldCount > 0
                ? act.withheldCount === 1
                  ? ' · 1 to check before relying on it'
                  : ` · ${act.withheldCount} to check before relying on them`
                : ''}
            </li>
          </>
        ) : null}
      </ul>
      {act?.outline.length ? (
        <ul
          aria-label="Legislation outline"
          className="flex flex-col gap-1 border-l border-line pl-3"
        >
          {act.outline.map((part) => (
            <li key={part}>{part}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function ActSearchActions({ hit }: { hit: LegislationSearchResultHit }) {
  const action =
    legislationKind(hit.documentIdentity) === 'act'
      ? 'Read the Act'
      : legislationKind(hit.documentIdentity) === 'measure'
        ? 'Read the Measure'
        : 'Read the legislation'
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        {...provisionResultLocation(hit)}
        className={buttonClassName({ variant: 'primary', size: 'sm' })}
      >
        {action}
      </Link>
      <a
        href={hit.officialUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="text-meta text-muted underline underline-offset-2"
      >
        legislation.gov.uk
      </a>
    </div>
  )
}
