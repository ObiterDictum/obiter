import { cn } from '@obiter/ui'
import type { DocumentChangeSubject } from '@obiter/contracts'
import type { LeftForWord } from './change-decisions'
import { labelledBreaks } from './inline-change-review'
import { itemLead, type ReviewItem } from './review-items'
import { changedWords } from './review-list'
import { reviewerStyle } from './reviewer-identity'

export function changeText(
  item: ReviewItem,
  subject: DocumentChangeSubject | undefined,
) {
  const lead = itemLead(item)
  if (subject) return { words: subject.text ?? '', label: 'No text' }
  const segments = lead.inlinePosition?.segments ?? []
  return {
    words: lead.text || segments.map(({ text }) => text).join(''),
    label: lead.kind === 'property' ? 'Formatting' : 'Paragraph break',
  }
}

export function ChangeText({
  item,
  subject,
}: {
  item: ReviewItem
  subject: DocumentChangeSubject | undefined
}) {
  const lead = itemLead(item)
  const { words, label } = changeText(item, subject)
  if (!words) return <span className="text-body text-muted">{label}</span>
  const deleted =
    lead.kind === 'delete' ||
    (lead.kind === 'move' && lead.direction === 'from')
  const style = reviewerStyle(lead.author)
  return (
    <span
      data-reviewer={style.slot}
      className={cn(
        'text-body break-words whitespace-pre-wrap',
        style.text,
        deleted ? 'line-through' : 'underline',
      )}
    >
      {labelledBreaks(changedWords(words))}
    </span>
  )
}

export function LeftForWordList({ left }: { left: readonly LeftForWord[] }) {
  if (left.length === 0) return null
  return (
    <ul className="flex flex-col" aria-label="Changes to decide in Word">
      {left.map(({ label, author, count }) => (
        <li
          key={`${label}:${author ?? ''}`}
          className="flex flex-col gap-1 border-t border-line bg-warning-soft px-2 py-3"
        >
          <span className="text-item text-ink">
            {author ?? 'Unknown author'}
          </span>
          <span className="text-body text-muted">
            {label}
            {count > 1 ? ` (${String(count)} changes)` : ''}
          </span>
          <span className="text-caption text-muted">
            This can only be decided in Word.
          </span>
        </li>
      ))}
    </ul>
  )
}
