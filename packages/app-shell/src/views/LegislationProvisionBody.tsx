import { Link } from '@tanstack/react-router'
import { EmptyState } from '@obiter/ui'
import type {
  LegislationProvisionSubsection,
  LegislationStatus,
} from '@obiter/contracts/legislation-reader'
import { provisionResultLocation } from '../legislation-navigation'
import { LegislationNotice } from '../legislation-notice'
import { legislationStatusDisplay } from '../legislation-status'
import { formatDate } from '../format'

export function LegislationProvisionBody({
  provision,
  documentIdentity,
  provisionLabel,
  title,
  heading,
  standalone = false,
  extentNotice,
}: {
  provision: {
    legislationStatus: LegislationStatus
    officialUrl: string
    repealedFrom?: string
    notice?: string
    text?: string
    effectsCheckedAt?: string
    subsections?: LegislationProvisionSubsection[]
  }
  documentIdentity: string
  provisionLabel: string
  title: string
  heading?: string
  standalone?: boolean
  extentNotice?: string | null
}) {
  const repealed = provision.legislationStatus === 'repealed'
  const withheld = provision.legislationStatus === 'amended_not_held'
  const unrecognised =
    !repealed && !withheld && provision.legislationStatus !== 'current'
  const caution = withheld || unrecognised
  const status = legislationStatusDisplay(
    provision.legislationStatus,
    provision.repealedFrom,
  )
  const noticeClass = standalone ? 'text-muted' : 'text-paper-muted'
  const headingClass = standalone ? 'text-warning' : 'text-paper-ink'
  const linkClass = standalone ? 'text-ink' : 'text-paper-ink'
  return repealed ? (
    <div
      className="rounded-lg bg-fill px-6 py-4"
      role="status"
      data-legislation-status="repealed"
    >
      <p className="text-item text-ink">{status.label}</p>
      <LegislationNotice className="mt-1 text-muted">
        {provision.notice}
      </LegislationNotice>
      <a
        className="mt-2 inline-block text-meta text-ink underline"
        href={provision.officialUrl}
        target="_blank"
        rel="noreferrer noopener"
      >
        Read the official record
      </a>
    </div>
  ) : (
    <>
      {extentNotice ? (
        <LegislationNotice
          className={`mb-4 rounded-md bg-warning-soft px-4 py-3 ${standalone ? '' : 'text-paper-ink'}`}
        >
          {extentNotice}
        </LegislationNotice>
      ) : null}
      {caution ? (
        <div
          className="mb-4 rounded-lg bg-warning-soft px-6 py-4"
          data-legislation-status={provision.legislationStatus}
        >
          <p className={`text-item ${headingClass}`}>
            {unrecognised ? status.label : 'Check before relying on this'}
          </p>
          <LegislationNotice className={`mt-1 ${noticeClass}`}>
            {[
              provision.notice,
              provision.effectsCheckedAt
                ? `Changes last checked against legislation.gov.uk on ${formatDate(provision.effectsCheckedAt)}.`
                : 'Not yet checked for outstanding changes.',
            ]
              .filter(Boolean)
              .join(' ')}
          </LegislationNotice>
          <a
            className={`mt-2 inline-block text-meta underline ${linkClass}`}
            href={provision.officialUrl}
            target="_blank"
            rel="noreferrer noopener"
          >
            Read the official version
          </a>
        </div>
      ) : null}
      {provision.text || provision.subsections ? (
        <article
          role="document"
          aria-label={[provisionLabel, heading, title]
            .filter(Boolean)
            .join(' ')}
          data-legislation-status={provision.legislationStatus}
          className={
            standalone
              ? 'rounded-lg bg-paper px-8 py-10 font-serif text-paper-ink shadow-md md:px-12'
              : 'font-serif text-paper-ink'
          }
        >
          {standalone && heading ? (
            <h2 className="mb-4 font-serif text-section text-paper-ink">
              {heading}
            </h2>
          ) : null}
          {provision.text ? (
            <p className="whitespace-pre-wrap text-[16px] leading-[1.85]">
              {provision.text}
            </p>
          ) : null}
          {provision.subsections ? (
            <div className="mt-2 flex flex-col">
              {provision.subsections.map((subsection) => (
                <SubsectionNode
                  key={subsection.labelPath}
                  node={subsection}
                  documentIdentity={documentIdentity}
                  parentLabel={provisionLabel}
                  depth={0}
                />
              ))}
            </div>
          ) : null}
        </article>
      ) : withheld || unrecognised ? null : (
        <EmptyState
          title="No provision text"
          body="No wording is held for this provision."
        />
      )}
    </>
  )
}

function SubsectionNode({
  node,
  documentIdentity,
  parentLabel,
  depth,
}: {
  node: LegislationProvisionSubsection
  documentIdentity: string
  parentLabel: string
  depth: number
}) {
  const label = node.label.startsWith(parentLabel)
    ? node.label.slice(parentLabel.length).trim()
    : node.label
  const withheld = node.legislationStatus === 'amended_not_held'
  const repealed = node.legislationStatus === 'repealed'
  const unrecognised =
    !withheld && !repealed && node.legislationStatus !== 'current'
  const officialPath = node.labelPath.replace(/\/entry-\d+$/, '')
  const versionNote = node.versionNote ? (
    <span className="mr-2 font-sans text-meta text-paper-muted">
      {node.versionNote}.
    </span>
  ) : null
  return (
    <div className={depth > 0 ? 'ml-6 border-l border-line pl-4' : undefined}>
      <p className="grid grid-cols-[3rem_minmax(0,1fr)] gap-2 py-1 text-[16px] leading-[1.85]">
        <Link
          {...provisionResultLocation({
            documentIdentity,
            labelPath: node.labelPath,
          })}
          aria-label={`${node.label} of this provision`}
          title={node.label}
          className="pt-0.5 text-right font-sans text-meta text-paper-muted tabular-nums underline-offset-2 hover:underline"
        >
          {label}
        </Link>
        {repealed ? (
          <span className="text-meta text-paper-muted">
            {versionNote}
            {legislationStatusDisplay('repealed', node.repealedFrom).label}.
          </span>
        ) : withheld ? (
          <span className="whitespace-pre-wrap">
            {versionNote}
            <span className="mr-2 font-sans text-meta text-paper-ink">
              Check before relying on this.
            </span>
            {node.text ? `${node.text} ` : null}
            <a
              className="font-sans text-meta text-paper-ink underline"
              href={`https://www.legislation.gov.uk/${documentIdentity}/${officialPath}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              Official version
            </a>
          </span>
        ) : unrecognised ? (
          <span className="whitespace-pre-wrap">
            {versionNote}
            <span className="mr-2 font-sans text-meta text-paper-ink">
              {
                legislationStatusDisplay(
                  node.legislationStatus,
                  node.repealedFrom,
                ).label
              }
            </span>
            {node.text ? `${node.text} ` : null}
            <a
              className="font-sans text-meta text-paper-ink underline"
              href={`https://www.legislation.gov.uk/${documentIdentity}/${officialPath}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              Official version
            </a>
          </span>
        ) : (
          <span className="whitespace-pre-wrap">
            {versionNote}
            {node.text ?? 'No stored wording for this level.'}
          </span>
        )}
      </p>
      {node.children.map((child) => (
        <SubsectionNode
          key={child.labelPath}
          node={child}
          documentIdentity={documentIdentity}
          parentLabel={node.label}
          depth={depth + 1}
        />
      ))}
    </div>
  )
}
