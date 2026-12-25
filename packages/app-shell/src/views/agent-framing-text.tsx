import { Fragment } from 'react'

export const GENERAL_EXPLANATION_LABEL =
  'General explanation, not checked against a source'

export function FramingText({ text }: { text: string }) {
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
