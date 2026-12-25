import { Fragment } from 'react'

export const GENERAL_EXPLANATION_LABEL =
  'General explanation, not checked against a source'

const LEADING_LABEL = new RegExp(
  `^${GENERAL_EXPLANATION_LABEL.replaceAll(' ', '\\s+')}[\\s.:;,-]*`,
  'iu',
)

function withoutGeneralExplanationLabel(text: string) {
  return text
    .split(/\n\s*\n/u)
    .map((paragraph) => paragraph.replace(LEADING_LABEL, ''))
    .join('\n\n')
}

export function FramingText({
  text,
  showLabel = true,
}: {
  text: string
  showLabel?: boolean
}) {
  if (!showLabel) return <>{withoutGeneralExplanationLabel(text)}</>
  const parts = text.split(GENERAL_EXPLANATION_LABEL)
  return parts.map((part, index) => (
    <Fragment key={index}>
      {index > 0 ? (
        <span className="font-medium text-warning">
          {GENERAL_EXPLANATION_LABEL}
        </span>
      ) : null}
      {part}
    </Fragment>
  ))
}
